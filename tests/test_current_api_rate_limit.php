<?php

declare(strict_types=1);

// Set up a self-contained limiter test without bootstrapping database/services.
define('APP_API_RATE_LIMIT_ENABLED', true);
define('APP_API_RATE_WINDOW', 60);
define('APP_API_RATE_TOTAL_MAX', 600);
define('APP_API_RATE_NETWORK_MAX', 120);
require_once dirname(__DIR__) . '/app/api_rate_limit.php';

function assert_rate(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException('FAIL: ' . $message);
    }
    echo 'PASS: ' . $message . "\n";
}

$directory = api_rate_limit_directory();
$ids = [920001, 920002, 920003];
try {
    foreach (['all', 'network'] as $bucket) {
        foreach ($ids as $id) {
            @unlink($directory . '/' . $bucket . '-' . $id . '.json');
        }
    }
    assert_rate(api_rate_limit_consume_bucket($ids[0], 'all', 3, 60, 1000)['allowed'], 'first call allowed');
    assert_rate(api_rate_limit_consume_bucket($ids[0], 'all', 3, 60, 1001)['allowed'], 'second call allowed');
    assert_rate(api_rate_limit_consume_bucket($ids[0], 'all', 3, 60, 1002)['allowed'], 'third call allowed');
    $rejected = api_rate_limit_consume_bucket($ids[0], 'all', 3, 60, 1003);
    assert_rate(!$rejected['allowed'] && $rejected['retry_after'] === 57, 'fourth call rejected with Retry-After');
    assert_rate(api_rate_limit_consume_bucket($ids[0], 'all', 3, 60, 1060)['allowed'], 'window resets after 60 seconds');
    assert_rate(api_rate_limit_consume_bucket($ids[0], 'all', 3, 60, 990)['allowed'], 'clock rollback resets safely');
    assert_rate(api_rate_limit_consume_bucket($ids[1], 'all', 1, 60, 1000)['allowed'], 'user buckets remain independent');
    assert_rate(api_rate_limit_consume_bucket($ids[0], 'network', 1, 60, 1000)['allowed'], 'network bucket independent from total');
    assert_rate(!api_rate_limit_consume_bucket($ids[0], 'network', 1, 60, 1001)['allowed'], 'network bucket rejects over limit');
    assert_rate(api_rate_limit_is_network_action('feed.fetch'), 'feed network action classified');
    assert_rate(api_rate_limit_is_network_action('remote.connection.test'), 'remote network action classified');
    assert_rate(api_rate_limit_is_network_action('mail.message.send'), 'mail network action classified');
    foreach (['feed.reader', 'feed.reader.fulltext', 'widget.allrss.fetch', 'widget.infoboard.fetch', 'mail.widget.fetch', 'mail.widget.folders', 'mail.widget.folder.update', 'mail.widget.message', 'weather.forecast', 'airquality.current', 'earthquake.latest', 'widget.weather.create', 'widget.weather.update', 'widget.airquality.create', 'widget.airquality.update', 'calendar.holiday.refresh', 'calendar.ics.refresh', 'calendar.ics.sync_due', 'remote.direct.content', 'remote.direct.preview', 'remote.direct.editor.read', 'remote.direct.editor.save', 'remote.direct.upload', 'remote.direct.bulkzip'] as $action) {
        assert_rate(api_rate_limit_is_network_action($action), $action . ' network action classified');
    }
    foreach (['calendar.event.list', 'calendar.ics.list', 'calendar.source.list', 'mail.widget.list', 'file.direct.content', 'file.direct.preview', 'file.direct.upload', 'reader.direct.image'] as $action) {
        assert_rate(!api_rate_limit_is_network_action($action), $action . ' local action not in network bucket');
    }
    assert_rate((fileperms($directory . '/all-' . $ids[0] . '.json') & 0077) === 0, 'counter file is owner-only');
    assert_rate(!preg_match('/secret|password|token|action|address|ip/i', (string) file_get_contents($directory . '/all-' . $ids[0] . '.json')), 'counter file stores no request data');
    foreach ([0, -1] as $invalidId) {
        try {
            api_rate_limit_consume_bucket($invalidId, 'all', 3, 60, 1000);
            throw new RuntimeException('Invalid user accepted');
        } catch (InvalidArgumentException) {
            echo "PASS: invalid user rejected\n";
        }
    }
    // Reconcile the documented main dispatcher rates against the production classifier.
    $inventory = fopen(dirname(__DIR__) . '/docs/v1.56.0-d3-action-inventory.tsv', 'r');
    if (!is_resource($inventory)) { throw new RuntimeException('Inventory unavailable'); }
    $fields = fgetcsv($inventory, 0, "\t", '"', '');
    $checked = 0;
    while (($row = fgetcsv($inventory, 0, "\t", '"', '')) !== false) {
        $item = array_combine($fields, $row);
        if ($item['endpoint'] !== 'public/api_v1.php') { continue; }
        $expected = api_rate_limit_is_network_action($item['action']) ? 'total+network' : 'total';
        if ($expected !== $item['rate_class']) {
            throw new RuntimeException('D7 rate inventory drift: ' . $item['action']);
        }
        $checked++;
    }
    fclose($inventory);
    assert_rate($checked > 0, 'D7 main API rate classifications match current code (' . $checked . ' actions)');
    echo "All current API rate-limit unit checks passed.\n";
} finally {
    foreach (['all', 'network'] as $bucket) {
        foreach ($ids as $id) {
            @unlink($directory . '/' . $bucket . '-' . $id . '.json');
        }
    }
}
