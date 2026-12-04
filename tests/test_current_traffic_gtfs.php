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


require dirname(__DIR__) . '/app/validation.php';
require dirname(__DIR__) . '/app/traffic_gtfs_catalog.php';

$catalogFiles = [
    ['agency.txt', "agency_id,agency_name,agency_timezone\n001,広電,Asia/Tokyo\n002,府中町,Asia/Tokyo\n"],
    ['routes.txt', "route_id,agency_id,route_short_name,route_long_name\n001,001,54,市内線\n1,002,,別路線\n"],
    ['trips.txt', "route_id,service_id,trip_id\n001,weekday,001\n1,exception,1\n"],
    ['feed_info.txt', "feed_start_date,feed_end_date,feed_version\n20261201,20261231,20261201\n"],
    ['calendar.txt', "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweekday,1,1,1,1,1,0,0,20261201,20261231\n"],
    ['calendar_dates.txt', "service_id,date,exception_type\nweekday,20261204,2\nweekday,20261205,1\nexception,20261204,1\n"],
    ['stop_times.txt', 'deliberately not a valid stop time CSV'],
];
$catalog = TrafficGtfsCatalog::fromZip('hiroden', new TrafficGtfsZip(gtfs_zip_fixture($catalogFiles)));
gtfs_check($catalog->feedInfo()['version'] === '20261201', 'feed version');
gtfs_check(count(iterator_to_array($catalog->routes())) === 2 && count(iterator_to_array($catalog->trips())) === 2, 'route/trip catalog counts without stop times');
gtfs_check($catalog->route('001')['label'] === '54 市内線' && $catalog->route('1')['label'] === '別路線', 'distinct numeric ID and empty short name fallback');
gtfs_check($catalog->trip('001')['route_id'] === '001' && $catalog->trip('1')['route_id'] === '1' && $catalog->trip(1) === null, 'opaque trip ID matching');
gtfs_check($catalog->acceptsRoute(['provider_id'=>'hiroden','agency_id'=>'001','route_id'=>'001'])
    && !$catalog->acceptsRoute(['provider_id'=>'hiroden','agency_id'=>'002','route_id'=>'001'])
    && !$catalog->acceptsRoute(['provider_id'=>'hirobus','agency_id'=>'001','route_id'=>'001']), 'provider/agency/route scope');
gtfs_check($catalog->tripRuns('001','20261203') === true && $catalog->tripRuns('001','20261206') === false, 'weekday schedule');
gtfs_check($catalog->tripRuns('001','20261204') === false && $catalog->tripRuns('001','20261205') === true, 'remove/add date overrides');
gtfs_check($catalog->tripRuns('1','20261204') === true && $catalog->tripRuns('1','20261205') === false, 'exception-only service');
gtfs_check($catalog->tripRuns('001','20270101') === null && $catalog->tripRuns('unknown','20261204') === null, 'outside validity and unknown trip');
gtfs_reject(fn() => $catalog->tripRuns('001','20260230'), 'invalid service date');
gtfs_reject(fn() => TrafficGtfsCatalog::fromZip('jr_west', new TrafficGtfsZip(gtfs_zip_fixture($catalogFiles))), 'link-only cannot parse GTFS');
foreach ([
    [0, "001,広電,Asia/Tokyo\n"],
    [1, "002,999,54,unknown\n"],
    [1, "001,001,54,duplicate\n"],
    [2, "999,weekday,unknown\n"],
    [2, "001,unknown,unknown\n"],
    [2, "001,weekday,001\n"],
    [4, "weekday,1,1,1,1,1,0,0,20261201,20261231\n"],
    [5, "weekday,20261204,1\n"],
    [5, "weekday,20261206,3\n"],
] as $i => [$file, $line]) {
    $invalid = $catalogFiles;
    $invalid[$file][1] .= $line;
    gtfs_reject(fn() => TrafficGtfsCatalog::fromZip('hiroden', new TrafficGtfsZip(gtfs_zip_fixture($invalid))), 'invalid catalog fixture ' . $i);
}
$exceptionOnly = array_values(array_filter($catalogFiles, static fn($f) => $f[0] !== 'calendar.txt'));
$exceptionOnly[2][1] = "route_id,service_id,trip_id\n1,exception,1\n";
$only = TrafficGtfsCatalog::fromZip('hiroden', new TrafficGtfsZip(gtfs_zip_fixture($exceptionOnly)));
gtfs_check($only->tripRuns('1','20261204') === true, 'calendar_dates-only feed');
echo "PASS: GTFS static catalog and service dates\n";
