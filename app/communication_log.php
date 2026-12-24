<?php

declare(strict_types=1);

/**
 * D1 metadata-only API observations. No request bodies, URLs, identity, headers,
 * exception messages or arbitrary action/error strings are written.
 * Independent from the security audit log; telemetry must not affect responses.
 */
final class AppCommunicationLog
{
    private static ?array $request = null;
    private static int $start = 0;

    /** Route names are fixed labels, never copied from a request URI. */
    public static function httpRoute(string $script): ?string
    {
        return match (basename($script)) {
            'index.php' => 'http.dashboard',
            'settings.php' => 'http.settings',
            'stock.php' => 'http.stock',
            'rss-management.php' => 'http.rss_management',
            'file-library.php' => 'http.file_library',
            'remote-files.php' => 'http.remote_files',
            'remote-editor.php' => 'http.remote_editor',
            'calendar_color_api.php' => 'http.calendar_color',
            'calendar_recurrence_api.php' => 'http.calendar_recurrence',
            'calendar_source_api.php' => 'http.calendar_source',
            'file_content.php' => 'http.file_content',
            'file_preview_api.php' => 'http.file_preview',
            'file_upload_api.php' => 'http.file_upload',
            'remote_file_content.php' => 'http.remote_content',
            'remote_file_bulk_zip.php' => 'http.remote_zip',
            'remote_file_editor_api.php' => 'http.remote_editor_api',
            'remote_file_preview_api.php' => 'http.remote_preview',
            'remote_file_upload_api.php' => 'http.remote_upload',
            'mail_oauth_google.php' => 'http.mail_oauth',
            'reader_image.php' => 'http.reader_image',
            'logout.php' => 'http.logout',
            default => null,
        };
    }

    public static function startHttpRoute(): void
    {
        if (PHP_SAPI === 'cli' || self::$request !== null) {
            return;
        }
        $script = $_SERVER['SCRIPT_NAME'] ?? null;
        $route = is_string($script) ? self::httpRoute($script) : null;
        if ($route === null) {
            return;
        }
        self::start();
        if (self::$request !== null) {
            self::$request['action'] = $route;
        }
    }

    public static function start(): void
    {
        if (self::$request !== null) {
            return;
        }
        try {
            self::$start = hrtime(true);
            self::$request = [
                'schema' => 1,
                'request_id' => bin2hex(random_bytes(12)),
                'action' => 'unclassified',
                'outcome' => 'unclassified',
                'error' => 'none',
                'cache' => 'unknown',
                'upstream_status' => 0,
            ];
            register_shutdown_function([self::class, 'finish']);
            if (!headers_sent()) {
                header('X-Request-ID: ' . self::$request['request_id']);
            }
        } catch (Throwable) {
            self::$request = null;
        }
    }

    public static function action(string $action): void
    {
        if (self::$request === null) {
            return;
        }
        // Exact high-volume read categories; all other actions map to fixed families.
        if (in_array($action, [
            'feed.fetch', 'feed.reader', 'feed.reader.fulltext',
            'widget.search.fetch', 'widget.allrss.fetch', 'widget.infoboard.fetch',
            'weather.forecast', 'sunmoon.current', 'airquality.current',
            'earthquake.latest', 'x.timeline.fetch', 'blindspot.fetch',
            'widget.openai.send', 'widget.openai.article',
        ], true)) {
            self::$request['action'] = $action;
            return;
        }
        foreach (['account.', 'mail.', 'remote.', 'widget.', 'feed.', 'calendar.',
            'stock.', 'content.', 'notification.', 'rss.', 'opml.', 'task.', 'link.',
            'camera.', 'settings.', 'tabs.', 'x.'] as $prefix) {
            if (str_starts_with($action, $prefix)) {
                self::$request['action'] = rtrim($prefix, '.') . '.other';
                return;
            }
        }
        self::$request['action'] = 'other';
    }

    public static function response(int $status, array $body): void
    {
        if (self::$request === null) {
            return;
        }
        $code = is_array($body['error'] ?? null) ? ($body['error']['code'] ?? null) : null;
        self::$request['outcome'] = $status >= 200 && $status < 300 && ($body['ok'] ?? false) === true
            ? 'success' : 'failure';
        self::$request['error'] = self::$request['outcome'] === 'success' ? 'none' : (
            in_array($code, ['unauthenticated', 'csrf_invalid', 'invalid_request', 'unknown_action',
                'validation_error', 'method_not_allowed', 'request_too_large', 'not_found',
                'rate_limited', 'feature_forbidden', 'internal_error', 'response_encoding', 'upstream_blocked', 'rss_connection_failed',
                'rss_temporarily_unavailable', 'rss_http_error', 'invalid_feed',
                'rss_server_unavailable'], true) ? $code : 'other');
    }

    public static function active(): bool
    {
        return self::$request !== null;
    }

    private static function addMetric(string $name, int $value): void
    {
        self::$request[$name] = min(86400000, (self::$request[$name] ?? 0) + max(0, $value));
    }

    public static function feed(array $result, int $elapsedMs = 0): void
    {
        if (self::$request === null) {
            return;
        }
        $cache = $result['cache_status'] ?? null;
        $cache = in_array($cache, ['hit', 'miss', 'revalidated', 'stale', 'disabled', 'bypass'], true)
            ? $cache : 'unknown';
        $status = is_array($result['fetch'] ?? null) ? ($result['fetch']['status'] ?? 0) : 0;
        $status = is_int($status) && $status >= 100 && $status <= 599 ? $status : 0;
        $first = (self::$request['feed_samples'] ?? 0) === 0;
        self::$request['cache'] = $first || self::$request['cache'] === $cache ? $cache : 'mixed';
        self::$request['upstream_status'] = $first ? $status : 0;
        self::addMetric('feed_samples', 1);
        self::addMetric('feed_failed', ($result['ok'] ?? false) === true ? 0 : 1);
        self::addMetric('feed_cache_hit', $cache === 'hit' ? 1 : 0);
        self::addMetric('feed_cache_stale', $cache === 'stale' ? 1 : 0);
        self::addMetric('feed_cache_miss', $cache === 'miss' ? 1 : 0);
        self::addMetric('feed_cache_bypass', $cache === 'bypass' ? 1 : 0);
        self::addMetric('feed_parse_failed', ($result['error_type'] ?? null) === 'parse' ? 1 : 0);
        self::addMetric('feed_ms_total', $elapsedMs);
        self::$request['feed_ms_max'] = max(self::$request['feed_ms_max'] ?? 0, min(86400000, max(0, $elapsedMs)));
        if (self::$request['action'] === 'feed.fetch' && !headers_sent()) {
            header('X-RSS-Cache-Status: ' . self::$request['cache']);
        }
    }

    /** Real RSS transport elapsed time, excluding subsequent cache/parse work. */
    public static function transport(int $elapsedMs, int $status): void
    {
        if (self::$request === null) {
            return;
        }
        self::addMetric('transport_count', 1);
        self::addMetric('transport_ms_total', $elapsedMs);
        self::$request['transport_ms_max'] = max(self::$request['transport_ms_max'] ?? 0, min(86400000, max(0, $elapsedMs)));
        self::addMetric('transport_429', $status === 429 ? 1 : 0);
        self::addMetric('transport_5xx', $status >= 500 && $status <= 599 ? 1 : 0);
    }

    public static function cacheLock(int $elapsedMs, bool $acquired): void
    {
        if (self::$request === null) { return; }
        self::addMetric('cache_lock_count', 1);
        self::addMetric('cache_lock_ms_total', $elapsedMs);
        self::addMetric('cache_lock_unavailable', $acquired ? 0 : 1);
        self::$request['cache_lock_ms_max'] = max(self::$request['cache_lock_ms_max'] ?? 0,
            min(86400000, max(0, $elapsedMs)));
    }

    /** Count suppressed upstream attempts, including successful stale responses. */
    public static function feedRetryWait(bool $afterUnavailableLock): void
    {
        if (self::$request === null) { return; }
        self::addMetric('feed_retry_wait', 1);
        self::addMetric('feed_lock_retry_wait', $afterUnavailableLock ? 1 : 0);
    }

    public static function reference(string $reference): void
    {
        if (self::$request !== null && preg_match('/\A[a-f0-9]{12}\z/D', $reference) === 1) {
            self::$request['error_ref'] = $reference;
        }
    }

    public static function finish(): void
    {
        if (self::$request === null) {
            return;
        }
        $event = self::$request;
        self::$request = null; // exactly one terminal event, including shutdown fallback
        try {
            // Opt-in until deployment is authorized. Read normal private configuration.
            $enabled = function_exists('app_env_bool')
                ? app_env_bool('APP_COMM_LOG_ENABLED', false)
                : filter_var(getenv('APP_COMM_LOG_ENABLED'), FILTER_VALIDATE_BOOL);
            if (!$enabled) {
                return;
            }
            $last = error_get_last();
            $fatal = is_array($last) && in_array($last['type'], [E_ERROR, E_PARSE, E_CORE_ERROR,
                E_COMPILE_ERROR, E_USER_ERROR, E_RECOVERABLE_ERROR], true);
            $status = http_response_code();
            $event['status'] = $fatal ? 500 : (is_int($status) && $status >= 100 && $status <= 599 ? $status : 0);
            if ($fatal) {
                $event['outcome'] = 'failure';
                $event['error'] = 'fatal';
            } elseif ($event['outcome'] === 'unclassified' && str_starts_with($event['action'], 'http.')) {
                // Status-only result: never infer that a JSON body or a render succeeded.
                $event['outcome'] = $event['status'] >= 200 && $event['status'] < 400
                    ? 'http_success' : ($event['status'] >= 400 ? 'http_failure' : 'unclassified');
                $event['error'] = $event['outcome'] === 'http_failure' ? 'unclassified' : 'none';
            } elseif ($event['outcome'] === 'unclassified' && $event['status'] >= 400) {
                $event['outcome'] = 'failure';
                $event['error'] = 'unclassified';
            }
            if (str_starts_with($event['action'], 'http.') && $event['outcome'] === 'failure') {
                $event['outcome'] = 'http_failure';
            }
            $event['elapsed_ms'] = max(0, (int) round((hrtime(true) - self::$start) / 1000000));
            $event['time'] = gmdate('Y-m-d\TH:i:s\Z');
            $line = json_encode($event, JSON_THROW_ON_ERROR) . "\n";
            $max = function_exists('app_env') ? (int) app_env('APP_COMM_LOG_MAX_BYTES', '10485760') : 10485760;
            $days = function_exists('app_env') ? (int) app_env('APP_COMM_LOG_RETENTION_DAYS', '7') : 7;
            self::append(dirname(__DIR__) . '/var/log/communication', $line,
                max(1024, min(10485760, $max)), max(1, min(7, $days)));
        } catch (Throwable) {
            // Do not recursively log a logging failure or modify the response.
        }
    }

    /** Internal writer. All callers must supply already sanitized, bounded JSONL. */
    public static function append(string $directory, string $line, int $maxBytes, int $days): bool
    {
        if (strlen($line) > 1024 || strlen($line) > $maxBytes || $maxBytes < 1 || $days < 1
            || !str_ends_with($line, "\n") || substr_count($line, "\n") !== 1) {
            return false;
        }
        $lock = null;
        $handle = null;
        $oldUmask = umask(0077);
        try {
            $parent = dirname($directory);
            if (is_link(dirname($parent)) || is_link($parent) || is_link($directory) || !is_dir($parent)) {
                return false;
            }
            if (!is_dir($directory) && !@mkdir($directory, 0700) && !is_dir($directory)) {
                return false;
            }
            clearstatcache(true, $directory);
            $dirStat = @lstat($directory);
            if ($dirStat === false || ($dirStat['mode'] & 0170000) !== 0040000
                || (($dirStat['mode'] & 0777) !== 0700 && !@chmod($directory, 0700))) {
                return false;
            }
            $lock = self::openRegular($directory . '/writer.lock');
            if ($lock === null || !self::acquireWriterLock($lock)) {
                return false; // bounded contention budget; telemetry remains best effort
            }
            $paths = [];
            for ($i = 0; $i < 7; $i++) {
                $paths[] = $directory . '/requests-' . $i . '.log';
            }
            foreach ($paths as $path) {
                clearstatcache(true, $path);
                if (is_link($path)) {
                    return false;
                }
                $stat = @lstat($path);
                if ($stat !== false) {
                    if (!self::regular($stat)) {
                        return false;
                    }
                    if (gmdate('Y-m-d', $stat['mtime']) < gmdate('Y-m-d', time() - ($days - 1) * 86400)
                        || $stat['size'] > $maxBytes) {
                        if (!@unlink($path)) {
                            return false;
                        }
                    }
                }
            }
            $handle = self::openRegular($paths[0]);
            if ($handle === null) {
                return false;
            }
            $stat = fstat($handle);
            if ($stat === false) {
                return false;
            }
            if ($stat['size'] + strlen($line) > $maxBytes
                || ($stat['size'] > 0 && gmdate('Y-m-d', $stat['mtime']) !== gmdate('Y-m-d'))) {
                fclose($handle);
                $handle = null;
                if (file_exists($paths[6]) && !@unlink($paths[6])) {
                    return false;
                }
                for ($i = 5; $i >= 0; $i--) {
                    if (file_exists($paths[$i]) && !@rename($paths[$i], $paths[$i + 1])) {
                        return false;
                    }
                }
                $handle = self::openRegular($paths[0]);
                if ($handle === null) {
                    return false;
                }
            }
            if (fseek($handle, 0, SEEK_END) !== 0 || ($offset = ftell($handle)) === false) {
                return false;
            }
            if (@fwrite($handle, $line) !== strlen($line) || !@fflush($handle)) {
                @ftruncate($handle, $offset);
                return false;
            }
            return true;
        } catch (Throwable) {
            return false;
        } finally {
            if (is_resource($handle)) {
                fclose($handle);
            }
            if (is_resource($lock)) {
                @flock($lock, LOCK_UN);
                fclose($lock);
            }
            umask($oldUmask);
        }
    }

    /** Only telemetry may wait here; never wait indefinitely on a writer. */
    private static function acquireWriterLock($handle): bool
    {
        $deadline = hrtime(true) + 5000000; // 5 ms monotonic contention budget
        for ($attempt = 0; $attempt < 21; $attempt++) {
            $wouldBlock = 0;
            if (@flock($handle, LOCK_EX | LOCK_NB, $wouldBlock)) {
                return true;
            }
            if ($wouldBlock !== 1 || hrtime(true) >= $deadline) {
                return false;
            }
            $remaining = intdiv($deadline - hrtime(true), 1000);
            if ($remaining <= 0) {
                return false;
            }
            usleep(min(200, $remaining));
            if (hrtime(true) >= $deadline) {
                return false;
            }
        }
        return false;
    }

    private static function regular(array $stat): bool
    {
        return ($stat['mode'] & 0170000) === 0100000 && $stat['nlink'] === 1;
    }

    private static function openRegular(string $path)
    {
        clearstatcache(true, $path);
        $before = @lstat($path);
        if ($before !== false && !self::regular($before)) {
            return null;
        }
        $handle = @fopen($path, 'c+b');
        if ($handle === false) {
            return null;
        }
        clearstatcache(true, $path);
        $after = @lstat($path);
        $opened = fstat($handle);
        if ($after === false || $opened === false || !self::regular($after) || !self::regular($opened)
            || $after['ino'] !== $opened['ino'] || $after['dev'] !== $opened['dev']
            || (($opened['mode'] & 0777) !== 0600 && !@chmod($path, 0600))) {
            fclose($handle);
            return null;
        }
        return $handle;
    }
}
