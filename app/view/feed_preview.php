<?php

declare(strict_types=1);

/** Only for feed rows from search_dashboard_widgets(owner, tab). Never fetch or sync here. */
final class DashboardFeedPreview
{
    private int $remaining = 4;
    private const MAX_BYTES = 98304;

    private function __construct(
        private readonly int $owner,
        private readonly FeedCache $cache,
        private readonly int $deadline,
        private readonly Closure $clock
    ) {
    }

    public static function start(int $owner, ?Closure $clock = null): ?self
    {
        try {
            if ($owner <= 0 || !defined('APP_FEED_CACHE_ENABLED') || !APP_FEED_CACHE_ENABLED
                || !function_exists('app_env_bool') || !app_env_bool('APP_FEED_PREVIEW_ENABLED', false)) {
                return null;
            }
            $clock ??= static fn (): int => hrtime(true);
            $deadline = $clock() + 15000000;
            // Never display unfiltered titles when rules are active or cannot be checked.
            require_once dirname(__DIR__) . '/rss_rule.php';
            $stmt = conn_db()->prepare('SELECT COUNT(*) FROM ' . rss_rule_table_identifier()
                . ' WHERE rule_owner=:owner AND rule_flag=0 AND rule_enabled=1');
            if (!$stmt->execute([':owner' => $owner]) || (string) $stmt->fetchColumn() !== '0') {
                return null;
            }
            return new self($owner, new FeedCache((string) APP_FEED_CACHE_DIR,
                (int) APP_FEED_CACHE_TTL_SECONDS, (int) APP_HTTP_MAX_BYTES), $deadline, $clock);
        } catch (Throwable) {
            return null;
        }
    }

    public function rows(int $id, string $url, int $limit): string
    {
        if ($this->remaining-- <= 0 || ($this->clock)() >= $this->deadline) {
            return '';
        }
        try {
            $validated = app_validate_feed_url($url);
            if ($validated === null) {
                return '';
            }
            $source = FeedSource::fromValidatedValues($id, $this->owner, $validated);
            return self::readRows($this->cache, $source, new FeedParser(), (int) APP_HTTP_MAX_BYTES, $limit);
        } catch (Throwable) {
            return '';
        }
    }

    public static function readRows(FeedCache $cache, FeedSource $source, FeedParser $parser, int $maxBody, int $limit): string
    {
        // FeedCache::read may delete corrupt entries. A preview must never modify shared files.
        $path = $cache->cachePath($source);
        if (!is_file($path) || is_link($path)) {
            return '';
        }
        $json = @file_get_contents($path, false, null, 0, self::MAX_BYTES + 1);
        if (!is_string($json) || strlen($json) > self::MAX_BYTES) {
            return '';
        }
        $data = json_decode($json, true, 32);
        $entry = is_array($data) ? FeedCacheEntry::fromPayload($data, $source->url, $maxBody) : null;
        if ($entry === null || ($cache->ageSeconds($entry) ?? PHP_INT_MAX) > 300) {
            return '';
        }
        $feed = $parser->parse_start($entry->body, $source->url);
        $rows = '';
        foreach (array_slice($feed['item'] ?? [], 0, max(0, min(3, $limit))) as $item) {
            $title = trim((string) ($item['title'] ?? ''));
            if ($title !== '' && preg_match('/^.{1,100}/us', $title, $match) === 1) {
                $rows .= '<tr data-feed-preview><td colspan="3" class="text-break">'
                    . htmlspecialchars($match[0], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</td></tr>';
            }
        }
        return $rows === '' ? '' : '<tr data-feed-preview><td colspan="3"><small>前回の見出し（更新中）</small></td></tr>' . $rows;
    }
}
