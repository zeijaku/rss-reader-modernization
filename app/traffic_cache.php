<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_status.php';
require_once __DIR__ . '/traffic_rail_source.php';
require_once __DIR__ . '/feed/feed_cache_lock.php';
require_once __DIR__ . '/feed/feed_retry.php';

/** Internal-only cache. Never pass request-derived directories, clocks or fetchers. */
final class TrafficFeedCache
{
    private const POLICY = [
        'static' => [86400, 172800, 32 * 1024 * 1024],
        'trip_updates' => [60, 1800, 8 * 1024 * 1024],
        'alerts' => [180, 1800, 2 * 1024 * 1024],
    ];
    private string $dir;
    private Closure $clock;
    private Closure $fetch;
    private bool $injectedFetch;

    public function __construct(?string $directory = null, ?callable $clock = null, ?callable $fetch = null)
    {
        $this->dir = rtrim($directory ?? dirname(__DIR__) . '/var/cache/traffic', '/');
        $this->clock = Closure::fromCallable($clock ?? 'time');
        $this->injectedFetch = $fetch !== null;
        $this->fetch = Closure::fromCallable($fetch ?? static function ($provider, $kind): array {
            require_once __DIR__ . '/traffic_fetch.php';
            if (in_array($kind,['rail_master','rail_status'],true) && traffic_rail_publication_enabled($provider)) {
                return traffic_fetch_rail_candidate($provider,$kind,'app_resolve_host_ips','app_curl_single_hop');
            }
            return traffic_fetch_feed($provider, $kind);
        });
    }

    private function now(): int { return traffic_trip_time(($this->clock)()); }

    private function directory(): bool
    {
        if (!str_starts_with($this->dir, '/') || str_contains($this->dir, "\0") || preg_match('~(?:^|/)\.{1,2}(?:/|$)~', $this->dir)) { return false; }
        $public = dirname(__DIR__) . '/public';
        if ($this->dir === $public || str_starts_with($this->dir, $public.'/')) { return false; }
        $part = '';
        foreach (explode('/', ltrim($this->dir, '/')) as $name) {
            if ($name === '') { return false; }
            $part .= '/' . $name;
            clearstatcache(true, $part);
            if (is_link($part) || (!is_dir($part) && !@mkdir($part, 0700) && !is_dir($part))) { return false; }
        }
        return realpath($this->dir) === $this->dir && @chmod($this->dir, 0700) && is_writable($this->dir);
    }

    /** Only regular private files under our dedicated directory. */
    private function openRead(string $path)
    {
        clearstatcache(true, $path);
        if (is_link($path) || !is_file($path)) { return null; }
        $h = @fopen($path, 'rb');
        if ($h === false) { return null; }
        $s = fstat($h);
        if ($s === false || $s['nlink'] !== 1 || ($s['mode'] & 0170000) !== 0100000 || ($s['mode'] & 0077) !== 0) {
            fclose($h); return null;
        }
        return $h;
    }

    private function read(string $path, string $provider, string $kind, int $now, array $policy): ?array
    {
        $h = $this->openRead($path);
        if ($h === null) { return null; }
        try {
            $line = fgets($h, 1025);
            if (!is_string($line) || !str_ends_with($line, "\n")) { return null; }
            $m = json_decode($line, true, 8);
            if (!is_array($m) || ($m['schema'] ?? null) !== 1 || ($m['provider'] ?? null) !== $provider || ($m['kind'] ?? null) !== $kind
                || !is_int($m['cached_at'] ?? null) || $m['cached_at'] < 1 || $m['cached_at'] > $now
                || !is_int($m['size'] ?? null) || $m['size'] < 1 || $m['size'] > $policy[2]
                || !is_string($m['sha256'] ?? null) || preg_match('/\A[0-9a-f]{64}\z/D', $m['sha256']) !== 1
                || !array_key_exists('observed_at', $m)) { return null; }
            $observed = $m['observed_at'];
            if (in_array($kind,['static','rail_master','rail_status'],true) ? $observed !== null : (!is_int($observed) || $observed < 1 || $observed > $m['cached_at'])) { return null; }
            $age = $now - ($observed ?? $m['cached_at']);
            if ($age > $policy[1]) { return null; }
            $stat = fstat($h);
            if ($stat === false || $stat['size'] !== strlen($line) + $m['size']) { return null; }
            $body = stream_get_contents($h, $m['size'] + 1);
            if (!is_string($body) || strlen($body) !== $m['size'] || !hash_equals($m['sha256'], hash('sha256', $body))) { return null; }
            return ['body'=>$body,'cached_at'=>$m['cached_at'],'observed_at'=>$observed];
        } finally { fclose($h); }
    }

    /** Same-filesystem rename; never unlink a valid target to make room. */
    private function atomic(string $path, string $prefix, string $body = ''): bool
    {
        if (is_link($path)) { return false; }
        $tmp = @tempnam($this->dir, '.traffic-');
        if (!is_string($tmp)) { return false; }
        try {
            if (dirname($tmp) !== $this->dir || !@chmod($tmp, 0600)) { return false; }
            $h = @fopen($tmp, 'wb');
            if ($h === false) { return false; }
            try {
                foreach ([$prefix, $body] as $data) {
                    $len = strlen($data);
                    for ($offset = 0; $offset < $len;) {
                        $n = @fwrite($h, substr($data, $offset, 65536));
                        if ($n === false || $n === 0) { return false; }
                        $offset += $n;
                    }
                }
                if (!fflush($h)) { return false; }
            } finally { fclose($h); }
            return !is_link($path) && @rename($tmp, $path);
        } finally { if (is_file($tmp)) { @unlink($tmp); } }
    }

    private function lock(string $path): ?FeedCacheLock
    {
        clearstatcache(true, $path);
        if (is_link($path) || (file_exists($path) && !is_file($path))) { return null; }
        $h = @fopen($path, 'c+b');
        if ($h === false) { return null; }
        $s = fstat($h);
        if ($s === false || $s['nlink'] !== 1 || ($s['mode'] & 0170000) !== 0100000 || !@chmod($path, 0600) || !@flock($h, LOCK_EX | LOCK_NB)) { fclose($h); return null; }
        return new FeedCacheLock($h);
    }

    /** Missing state is allowed; corrupt state blocks refresh (fail closed). */
    private function state(string $path, int $now): ?array
    {
        clearstatcache(true, $path);
        if (!file_exists($path) && !is_link($path)) { return ['retry_at'=>0]; }
        $h = $this->openRead($path);
        if ($h === null) { return null; }
        try { $raw = stream_get_contents($h, 257); } finally { fclose($h); }
        if (!is_string($raw) || strlen($raw) > 256) { return null; }
        $s = json_decode($raw, true, 4);
        return is_array($s) && ($s['schema'] ?? null) === 1 && is_int($s['retry_at'] ?? null)
            && $s['retry_at'] >= 0 && $s['retry_at'] <= $now + 86400 ? $s : null;
    }

    private function saveState(string $path, int $at, ?string $failure = null): bool
    {
        $state = ['schema'=>1,'retry_at'=>$at];
        if ($failure !== null) { $state['failure_kind'] = $failure; }
        return $this->atomic($path, json_encode($state, JSON_THROW_ON_ERROR));
    }

    /** Old state files and in-progress reservations have no failure reason. */
    private function backoff(string $provider, ?array $entry, array $state): array
    {
        $result = $this->result('backoff',$entry,$state['retry_at']);
        if ($provider === 'hiroden_tram' && in_array($state['failure_kind'] ?? null,['fetch','parse'],true)) {
            $result['failure_kind'] = $state['failure_kind'];
        }
        return $result;
    }

    private function validate(string $body, string $provider, string $kind, ?TrafficGtfsCatalog $catalog, int $now): ?int
    {
        if ($body === '' || strlen($body) > self::POLICY[$kind][2]) { throw new RuntimeException('Invalid cache body size.'); }
        if ($kind === 'static') {
            $c = TrafficGtfsCatalog::fromZip($provider, new TrafficGtfsZip($body));
            $info = $c->feedInfo();
            $date = (new DateTimeImmutable('@'.$now))->setTimezone(new DateTimeZone('Asia/Tokyo'))->format('Ymd');
            if (($info['start_date'] !== null && $date < $info['start_date']) || ($info['end_date'] !== null && $date > $info['end_date'])) { throw new RuntimeException('Static feed outside validity.'); }
            return null;
        }
        $a = $kind === 'trip_updates' ? traffic_trip_aggregate($body, $catalog, $now, TRAFFIC_TRIP_FRESH_SECONDS) : traffic_alert_aggregate($body, $catalog, $now);
        $stamp = $a['header']['timestamp'];
        $limit = $kind === 'trip_updates' ? TRAFFIC_TRIP_FRESH_SECONDS : TRAFFIC_ALERT_FRESH_SECONDS;
        if (!is_int($stamp) || $stamp < 1 || $stamp > $now || $now - $stamp > $limit) { throw new RuntimeException('Unfresh realtime feed.'); }
        return $stamp;
    }

    private function result(string $state, ?array $entry = null, int $retry = 0): array
    {
        return ['state'=>$state,'retry_at'=>$retry,'body'=>$entry['body'] ?? null,'cached_at'=>$entry['cached_at'] ?? null,'observed_at'=>$entry['observed_at'] ?? null];
    }

    /** Provider+feed only, no user keys or force bypass. Body is internal, not API output. */
    public function get(mixed $provider, mixed $kind, ?TrafficGtfsCatalog $catalog = null): array
    {
        if (traffic_provider_feed_url($provider, $kind) === null || !isset(self::POLICY[$kind])
            || ($kind !== 'static' && ($catalog === null || $catalog->feedInfo()['provider_id'] !== $provider))) { return $this->result('unsupported'); }
        return $this->getRegistered($provider,$kind,$catalog,self::POLICY[$kind],300,null);
    }

    /**
     * Offline/mocked candidate cache only. An explicit injected fetcher is
     * required; runtime get() still rejects all candidate rail feed kinds.
     * Separate candidate namespace prevents future production cache reuse.
     */
    public function getRailCandidate(mixed $provider, mixed $kind): array
    {
        $source = traffic_rail_candidate_source($provider,$kind);
        if (!$this->injectedFetch || $source === null) { return $this->result('unsupported'); }
        return $this->getRegistered($provider,$kind,null,
            [$source['refresh_seconds'],$source['retain_seconds'],$source['max_bytes']],
            $source['retry_min_seconds'],$source['format']);
    }

    /** Authorized production publications only. Test fixture cache remains separate. */
    public function getRailPublication(mixed $provider, mixed $kind): array
    {
        $source = traffic_rail_candidate_source($provider,$kind);
        if ($source === null || !traffic_rail_publication_enabled($provider)) { return $this->result('unsupported'); }
        return $this->getRegistered($provider,$kind,null,
            [$source['refresh_seconds'],$source['retain_seconds'],$source['max_bytes']],
            $source['retry_min_seconds'],$source['format'],'publication-');
    }

    private function getRegistered(string $provider, string $kind, ?TrafficGtfsCatalog $catalog, array $policy, int $retryMin, ?string $railFormat, string $railPrefix = 'candidate-'): array
    {
        if (!$this->directory()) { return $this->result('cache_error'); }
        $base = $this->dir.'/'.($railFormat !== null ? $railPrefix : '').$provider.'-'.$kind;
        $path = $base.'.bin'; $statePath = $base.'.state';
        $now = $this->now();
        $entry = $this->read($path, $provider, $kind, $now, $policy);
        $state = $this->state($statePath, $now);
        if ($state === null) { return $this->result('cache_error', $entry); }
        if ($state['retry_at'] > $now) { return $this->backoff($provider,$entry,$state); }
        if ($entry !== null && $now - $entry['cached_at'] < $policy[0]) { return $this->result('hit', $entry); }
        $lock = $this->lock($base.'.lock');
        if ($lock === null) { return $this->result('busy', $entry); }
        try {
            unset($entry);
            $now = $this->now();
            $entry = $this->read($path, $provider, $kind, $now, $policy);
            $state = $this->state($statePath, $now);
            if ($state === null) { return $this->result('cache_error', $entry); }
            if ($state['retry_at'] > $now) { return $this->backoff($provider,$entry,$state); }
            if ($entry !== null && $now - $entry['cached_at'] < $policy[0]) { return $this->result('hit', $entry); }
            $previousStamp = $entry['observed_at'] ?? null;
            unset($entry); // Do not retain a second large ZIP/body during fetch and validation.
            if (!$this->saveState($statePath, $now + $retryMin)) { return $this->result('cache_error', $this->read($path,$provider,$kind,$now,$policy)); }
            $response = [];
            $tram = $provider === 'hiroden_tram' && $railFormat === 'html';
            $failure = $tram ? 'fetch' : null;
            try {
                $response = ($this->fetch)($provider, $kind);
                $now = $this->now();
                if (($response['ok'] ?? false) !== true || !is_string($response['body'] ?? null)) {
                    if ($tram && in_array($response['error_code'] ?? null,['invalid_body','invalid_content_type'],true)) {
                        $failure = 'parse';
                    }
                    throw new RuntimeException('Feed unavailable.');
                }
                $body = $response['body'];
                if ($railFormat !== null) {
                    if (strlen($body) > $policy[2]) { throw new RuntimeException('Invalid cache body size.'); }
                    $failure = $tram ? 'parse' : null;
                    traffic_rail_validate_candidate_body($railFormat,$body,$now);
                    $failure = null;
                    // Retrieval time is NOT source observation time.
                    $observed = null;
                } else {
                    $observed = $this->validate($body, $provider, $kind, $catalog, $now);
                }
                if ($previousStamp !== null && $observed < $previousStamp) { throw new RuntimeException('Feed timestamp regressed.'); }
                $meta = ['schema'=>1,'provider'=>$provider,'kind'=>$kind,'cached_at'=>$now,'observed_at'=>$observed,'size'=>strlen($body),'sha256'=>hash('sha256',$body)];
                if (!$this->atomic($path, json_encode($meta, JSON_THROW_ON_ERROR)."\n", $body)) { throw new RuntimeException('Cache write failed.'); }
                if (!$this->saveState($statePath, 0)) { return $this->result('cache_error', ['body'=>$body,'cached_at'=>$now,'observed_at'=>$observed]); }
                return $this->result('refreshed', ['body'=>$body,'cached_at'=>$now,'observed_at'=>$observed]);
            } catch (RuntimeException | InvalidArgumentException) {
                $now = $this->now();
                $delay = in_array($response['status'] ?? null, [429,503], true) ? feed_retry_after_seconds($response['retry_after'] ?? null,$now,86400) : null;
                $retry = $now + max($retryMin,$delay ?? 0);
                unset($body,$response);
                $saved = $this->saveState($statePath,$retry,$failure);
                $result = $this->result($saved ? 'refresh_failed' : 'cache_error',$this->read($path,$provider,$kind,$now,$policy),$retry);
                if ($saved && $failure !== null) { $result['failure_kind'] = $failure; }
                return $result;
            }
        } finally { $lock->release(); }
    }
}
