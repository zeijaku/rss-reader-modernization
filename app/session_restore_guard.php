<?php

declare(strict_types=1);

/**
 * Coordinate only Remember restores across PHP workers sharing the private session directory.
 * A receipt can suppress an exact duplicate; it can never authorize a request, recreate
 * a session or supply credentials. The validator and all registry/2FA checks stay unchanged.
 */
final class SessionRestoreGuard
{
    private const WINDOW = 5;
    private const LIMIT = 32;

    /** @param resource $file */
    private function __construct(private $file, private string $key, private array $receipts)
    {
    }

    private static function fingerprint(string $value): string
    {
        // Bind to the incoming cookie, not session_id(), which PHP may already have rotated.
        $sid = $_COOKIE[SESSION_COOKIE_NAME] ?? '';
        return hash_hmac('sha256', "remember-restore-v1\0" . SESSION_COOKIE_NAME . "\0"
            . $value . "\0" . (is_string($sid) ? $sid : ''), (string) INI_HASH_KEY);
    }

    /** Called before releasing the old session lock when possible. Never called on a healthy session. */
    public static function begin(): ?self
    {
        if (!function_exists('persistent_login_cookie_value') || !function_exists('remember_token_parse')
            || !defined('INI_HASH_KEY') || strlen((string) INI_HASH_KEY) < 32) {
            return null;
        }
        $value = persistent_login_cookie_value();
        $parsed = $value !== null ? remember_token_parse($value) : null;
        if ($parsed === null) {
            return null;
        }
        $key = self::fingerprint($value);
        // Bounded, private files. Never use any raw request value as a filename.
        $directory = app_session_storage_path();
        $path = $directory . '/.restore-' . substr($key, 0, 2);
        if (is_link($directory) || is_link($path) || (file_exists($path) && !is_file($path))) {
            return null;
        }
        $previous = umask(0077);
        try {
            $file = @fopen($path, 'c+b');
        } finally {
            umask($previous);
        }
        if ($file === false) {
            return null; // Preserve the original strict validation on an unavailable store.
        }
        $info = fstat($file);
        if (!$info || ($info['mode'] & 0170000) !== 0100000 || $info['nlink'] !== 1
            || (PHP_OS_FAMILY !== 'Windows' && ($info['mode'] & 0077) !== 0)) {
            fclose($file);
            return null;
        }
        $until = hrtime(true) + 1000000000;
        while (!@flock($file, LOCK_EX | LOCK_NB, $busy)) {
            if (!$busy) {
                fclose($file);
                return null;
            }
            if (hrtime(true) >= $until) {
                fclose($file);
                app_session_defer_restore();
            }
            usleep(10000);
        }

        $now = microtime(true);
        $rows = json_decode((string) fread($file, 8192), true);
        $live = [];
        foreach (is_array($rows) ? $rows : [] as $tag => $record) {
            if (is_string($tag) && preg_match('/\A[a-f0-9]{64}\z/D', $tag)
                && is_array($record) && is_numeric($record[0] ?? null) && is_bool($record[1] ?? null)
                && $record[0] > $now && $record[0] <= $now + self::WINDOW) {
                $live[$tag] = [(float) $record[0], $record[1]];
            }
        }
        $guard = new self($file, $key, $live);
        if (isset($live[$key])) {
            // Neither a duplicate nor a retry extends the deadline. Log the collision just once.
            $report = !$live[$key][1];
            if ($report) {
                $guard->receipts[$key][1] = true;
                $guard->save();
            }
            $guard->close();
            if ($report) {
                self::noteDuplicate($parsed['selector']);
            }
            app_session_defer_restore();
        }
        return $guard;
    }

    public function finish(bool $restored): void
    {
        try {
            $value = persistent_login_cookie_value();
            if ($restored && $value !== null && !hash_equals($this->key, self::fingerprint($value))) {
                $this->receipts[$this->key] = [microtime(true) + self::WINDOW, false];
                $this->save();
            }
        } finally {
            $this->close();
        }
    }

    private function save(): void
    {
        $bytes = json_encode(array_slice($this->receipts, -self::LIMIT, null, true));
        if (!is_string($bytes) || !@rewind($this->file) || !@ftruncate($this->file, 0)
            || @fwrite($this->file, $bytes) !== strlen($bytes) || !@fflush($this->file)) {
            // Only deduplication is lost. Do not change the result of the completed login.
            try {
                @error_log('Remember restore coordination write failed.');
            } catch (Throwable) {
                // Optional coordination must never break the primary session.
            }
        }
    }

    private function close(): void
    {
        if (is_resource($this->file)) {
            fclose($this->file);
        }
    }

    private static function noteDuplicate(string $selector): void
    {
        if (!function_exists('auth_audit_session_note')) {
            return;
        }
        try {
            // An exact receipt was required first. Resolve its current owner without storing
            // a user ID in the receipt or treating the sender as authenticated.
            $stmt = conn_db()->prepare('SELECT remember_token_user_id FROM ' . db_table_identifier('remember_token')
                . ' WHERE remember_token_selector = :selector LIMIT 1');
            $stmt->execute([':selector' => $selector]);
            auth_audit_session_note((int) $stmt->fetchColumn(), 'restore_deferred');
        } catch (Throwable) {
            // Optional diagnostics must never turn a duplicate into a login attempt.
        }
    }
}
