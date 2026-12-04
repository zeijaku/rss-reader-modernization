<?php

declare(strict_types=1);

require dirname(__DIR__) . '/app/traffic_gtfs.php';

function gtfs_check(bool $ok, string $message): void
{
    if (!$ok) {
        throw new RuntimeException('FAIL: ' . $message);
    }
    echo "PASS: $message\n";
}

function gtfs_reject(callable $action, string $message): void
{
    try {
        $action();
    } catch (RuntimeException | InvalidArgumentException) {
        echo "PASS: $message\n";
        return;
    }
    throw new RuntimeException('FAIL: ' . $message);
}

// Deterministic ZIP32 fixture, no external processes or private feed files.
function gtfs_zip_fixture(array $files, int $method = 8, int $flags = 0, int $external = 0): string
{
    $body = '';
    $central = '';
    foreach ($files as [$name, $text]) {
        $packed = $method === 8 ? gzdeflate($text) : $text;
        $crc = crc32($text);
        $size = strlen($text);
        $compressed = strlen($packed);
        $offset = strlen($body);
        $n = strlen($name);
        $body .= pack('VvvvvvVVVvv', 0x04034b50, 20, $flags, $method, 0, 33, $crc, $compressed, $size, $n, 0) . $name . $packed;
        $central .= pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, $flags, $method, 0, 33,
            $crc, $compressed, $size, $n, 0, 0, 0, 0, $external, $offset) . $name;
    }
    return $body . $central . pack('VvvvvVVv', 0x06054b50, 0, 0, count($files), count($files), strlen($central), strlen($body), 0);
}
$csv = "\xef\xbb\xbfroute_id,route_short_name,route_long_name\r\n001,54,\"広島,線\"\r\n002,,\"改行\nと\"\"引用\"\"\"";
$files = [['routes.txt', $csv], ['shapes.txt', 'not parsed']];
foreach ([0, 8] as $method) {
    $zip = new TrafficGtfsZip(gtfs_zip_fixture($files, $method));
    $rows = [];
    $n = traffic_gtfs_csv_rows($zip, 'routes.txt', ['route_id', 'route_short_name'], static function ($row) use (&$rows) { $rows[] = $row; });
    gtfs_check($n === 2 && $rows[0]['route_id'] === '001' && $rows[0]['route_long_name'] === '広島,線'
        && $rows[1]['route_short_name'] === '' && $rows[1]['route_long_name'] === "改行\nと\"引用\"", 'STORE/Deflate, BOM, UTF-8, quoted CSV, opaque IDs: ' . $method);
    gtfs_check($zip->has('routes.txt') && !$zip->has('missing.txt'), 'entry existence');
}
$raw = gtfs_zip_fixture($files);
gtfs_reject(fn() => new TrafficGtfsZip(substr($raw, 0, -1)), 'truncated archive');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture([['../routes.txt', $csv]])), 'path traversal');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture([['/routes.txt', $csv]])), 'absolute path');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture([['routes.txt', $csv], ['ROUTES.TXT', $csv]])), 'duplicate names');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture($files, 8, 1)), 'encrypted archive');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture($files, 8, 8)), 'unsupported data descriptor');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture($files, 8, 0, 0xa0000000)), 'symlink entry');
gtfs_reject(fn() => new TrafficGtfsZip(gtfs_zip_fixture($files, 99)), 'unsupported compression');
$central = strpos($raw, "PK\x01\x02");
gtfs_reject(fn() => new TrafficGtfsZip(substr_replace($raw, pack('V', 33 * 1024 * 1024), $central + 24, 4)), 'oversized declared expansion');
gtfs_reject(fn() => new TrafficGtfsZip(substr_replace($raw, pack('V', 0), 14, 4)), 'local/central CRC mismatch');
$stored = gtfs_zip_fixture([['routes.txt', $csv]], 0);
$corrupt = substr_replace($stored, 'X', 40, 1);
gtfs_reject(fn() => (new TrafficGtfsZip($corrupt))->read('routes.txt'), 'corrupt CRC');
$bomb = gtfs_zip_fixture([['routes.txt', str_repeat('a', 4096)]]);
$central = strpos($bomb, "PK\x01\x02");
$bomb = substr_replace(substr_replace($bomb, pack('V', 1), 22, 4), pack('V', 1), $central + 24, 4);
gtfs_reject(fn() => (new TrafficGtfsZip($bomb))->read('routes.txt'), 'actual expansion exceeds declared size');
$zip = new TrafficGtfsZip($raw);
gtfs_reject(fn() => $zip->read('agency.txt'), 'missing entry');
gtfs_reject(fn() => traffic_gtfs_csv_rows($zip, 'shapes.txt', [], fn($r) => null), 'nonselected CSV');
gtfs_reject(fn() => traffic_gtfs_csv_rows($zip, 'routes.txt', ['agency_id'], fn($r) => null), 'missing required header');
foreach ([
    "a,a\n1,2", "a,b\n1", "a,b\n1,2,3", "a\n\"unclosed", "a\nx\"y", "a\n\"x\"y",
    "a\n\xff", "a\nx\0y", "a\n" . str_repeat('a', 65537), implode(',', array_fill(0, 129, 'a')),
    '',
] as $i => $bad) {
    $z = new TrafficGtfsZip(gtfs_zip_fixture([['routes.txt', $bad]]));
    gtfs_reject(fn() => traffic_gtfs_csv_rows($z, 'routes.txt', [], fn($r) => null), 'invalid CSV fixture ' . $i);
}
echo "PASS: bounded GTFS ZIP and CSV reader\n";
