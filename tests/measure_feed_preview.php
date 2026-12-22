<?php

declare(strict_types=1);

require_once __DIR__ . '/feed_preview_fixture.php';

conn_db()->exec('CREATE TABLE test_rss_rule (rule_owner INTEGER, rule_flag INTEGER, rule_enabled INTEGER)');
$cache = new FeedCache(APP_FEED_CACHE_DIR, 60, APP_HTTP_MAX_BYTES);
$sources = [];
try {
    foreach (range(1, 8) as $id) {
        $url = 'https://example.test/rss/' . $id;
        $source = FeedSource::fromValidatedValues($id, 2, $url);
        $sources[] = $source;
        $xml = '<rss version="2.0"><channel><title>Feed ' . $id . '</title><link>' . $url . '</link><description>Fixture</description>';
        foreach (range(1, 20) as $n) {
            $xml .= '<item><title>Cached ' . $id . '-' . $n . '</title><link>' . $url . '/' . $n . '</link><description>'
                . str_repeat('Article ', 64) . '</description></item>';
        }
        preview_check($cache->writeSuccessfulFetch($source, [
            'ok' => true, 'status' => 200, 'url' => $url, 'body' => $xml . '</channel></rss>',
        ]), 'Failed to seed fixture');
    }
    $samples = [];
    for ($i = 0; $i < 42; $i++) {
        $setting = in_array($i % 4, [1, 2], true);
        $rows = [];
        $start = hrtime(true);
        $preview = DashboardFeedPreview::start(2);
        foreach ($sources as $index => $source) {
            $rows[] = $preview?->rows($index + 1, $source->url, 3) ?? '';
        }
        $ms = (hrtime(true) - $start) / 1e6;
        if ($i >= 2) {
            $samples[] = ['enabled' => $setting, 'ms' => $ms, 'rows' => $rows];
        }
    }
    echo json_encode($samples, JSON_THROW_ON_ERROR);
} finally {
    foreach ($sources as $source) {
        $cache->delete($source);
    }
    @rmdir(APP_FEED_CACHE_DIR);
}
