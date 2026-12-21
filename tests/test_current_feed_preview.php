<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/app/feed/feed_fetch_service.php';
require_once dirname(__DIR__) . '/app/view/feed_preview.php';

const APP_FEED_CACHE_ENABLED = true;
const APP_FEED_CACHE_TTL_SECONDS = 60;
const APP_HTTP_MAX_BYTES = 65536;
const DB_TABLE_PREFIX = 'test_';
define('APP_FEED_CACHE_DIR', sys_get_temp_dir() . '/preview-' . bin2hex(random_bytes(12)));

function conn_db(): PDO
{
    static $db;
    return $db ??= new PDO('sqlite::memory:');
}

function app_env_bool(string $key, bool $default): bool
{
    global $setting;
    if ($setting === 'invalid') {
        throw new RuntimeException('Bad config');
    }
    return $key === 'APP_FEED_PREVIEW_ENABLED' ? ($setting ?? $default) : false;
}

function app_validate_feed_url(string $url): ?string
{
    return $url === 'https://example.test/rss' ? $url : null;
}

function preview_check(bool $ok, string $message): void
{
    if (!$ok) {
        throw new RuntimeException($message);
    }
}

$db = conn_db();
$db->exec('CREATE TABLE test_rss_rule (rule_owner INTEGER, rule_flag INTEGER, rule_enabled INTEGER)');
$db->exec('INSERT INTO test_rss_rule VALUES (1,0,1),(2,1,1),(2,0,0)');
preview_check(DashboardFeedPreview::start(2) === null, 'Off by default');
$setting = 'invalid';
preview_check(DashboardFeedPreview::start(2) === null, 'Bad setting fails closed');
$setting = true;
preview_check(DashboardFeedPreview::start(1) === null, 'Enabled rule blocks preview');
$source = FeedSource::fromValidatedValues(3, 2, 'https://example.test/rss');
$cache = new FeedCache(APP_FEED_CACHE_DIR, 60, APP_HTTP_MAX_BYTES);
$xml = '<rss version="2.0"><channel><title>Test</title><link>https://example.test/</link><description>Test</description>';
foreach (range(1, 5) as $i) {
    $xml .= '<item><title>Headline ' . $i . '</title><link>https://example.test/' . $i . '</link></item>';
}
try {
    preview_check($cache->writeSuccessfulFetch($source, [
        'ok' => true, 'status' => 200, 'body' => $xml . '</channel></rss>', 'url' => $source->url,
    ]), 'Seed cache');
    $html = DashboardFeedPreview::readRows($cache, $source, new FeedParser(), APP_HTTP_MAX_BYTES, 10);
    preview_check(substr_count($html, 'Headline') === 3 && !str_contains($html, 'https://'), 'Only three plain headlines');
    $now = 0;
    $clock = static function () use (&$now): int { return $now; };
    $expired = DashboardFeedPreview::start(2, $clock);
    $now = 15000000;
    preview_check($expired?->rows(3, $source->url, 1) === '', 'Stop after time budget');
    $preview = DashboardFeedPreview::start(2, $clock);
    preview_check($preview !== null, 'Ignore disabled, deleted and other-owner rules');
    $first = $preview->rows(3, $source->url, 1);
    preview_check(substr_count($first, 'Headline') === 1, 'Respect card limit');
    foreach (range(1, 3) as $i) {
        preview_check($preview->rows(3, 'invalid', 1) === '', 'Skip invalid URL');
    }
    preview_check($preview->rows(3, $source->url, 1) === '', 'Cap candidate cards');
    $db->exec('DROP TABLE test_rss_rule');
    preview_check(DashboardFeedPreview::start(2) === null, 'Failed rule lookup blocks preview');
} finally {
    $cache->delete($source);
    @rmdir(APP_FEED_CACHE_DIR);
}
echo "PASS: opt-in RSS preview, owner rules, real XML and card limits\n";
