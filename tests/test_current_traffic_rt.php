<?php

declare(strict_types=1);

require dirname(__DIR__) . '/app/traffic_rt.php';

function rt_check(bool $ok, string $label): void
{
    if (!$ok) {
        throw new RuntimeException('FAIL: ' . $label);
    }
    echo "PASS: $label\n";
}

function rt_reject(callable $action, string $label): void
{
    try {
        $action();
    } catch (RuntimeException | InvalidArgumentException) {
        echo "PASS: $label\n";
        return;
    }
    throw new RuntimeException('FAIL: ' . $label);
}

function rt_var(int $n): string
{
    $out = '';
    do {
        $b = $n & 127;
        $n >>= 7;
        $out .= chr($b | ($n > 0 ? 128 : 0));
    } while ($n > 0);
    return $out;
}
function rt_bytes(int $field, string $bytes): string { return rt_var(($field << 3) | 2) . rt_var(strlen($bytes)) . $bytes; }
function rt_int(int $field, int $value): string { return rt_var($field << 3) . rt_var($value); }

$header = rt_bytes(1, '1.0') . rt_int(2, 0) . rt_int(3, 1796374102);
$payload = "\x08" . str_repeat("\xff", 9) . "\x01" . "\x15abcd\x19abcdefgh" . rt_bytes(99, 'unknown');
$entity = rt_bytes(1, '001') . rt_bytes(3, $payload);
$feed = rt_bytes(2, $entity) . rt_bytes(1, $header);
$count = 0;
$result = traffic_rt_visit($feed, 'trip_updates', static function ($id, $reader, $h) use (&$count): void {
    $count++;
    rt_check($id === '001' && $h['timestamp'] === 1796374102, 'opaque entity ID and header order');
    rt_check(TrafficProtoReader::int32($reader->next()[2]) === -1, 'negative ten-byte int32');
    rt_check($reader->next() === [2, 5, 'abcd'] && $reader->next() === [3, 1, 'abcdefgh'], 'fixed32/fixed64');
    rt_check($reader->next()[2]->text(8) === 'unknown' && $reader->next() === null, 'unknown length-delimited field');
});
rt_check($count === 1 && $result['entity_count'] === 1 && $result['version'] === '1.0', 'feed envelope');
$noop = static fn(...$args) => null;
rt_check(traffic_rt_visit(rt_bytes(1, rt_bytes(1, '2.0') . rt_int(3, 1)), 'alerts', $noop)['entity_count'] === 0, 'empty full dataset is valid');
rt_check(traffic_rt_visit(rt_bytes(1, rt_bytes(1, '1.0')), 'alerts', $noop)['timestamp'] === null, 'legacy missing timestamp preserved');
foreach ([
    '', rt_bytes(2, $entity), rt_bytes(1, $header) . rt_bytes(1, $header),
    rt_bytes(1, rt_bytes(1, '3.0')), rt_bytes(1, rt_bytes(1, '2.0')),
    rt_bytes(1, rt_bytes(1, '1.0') . rt_int(2, 1)), rt_bytes(1, $header) . rt_bytes(2, $entity) . rt_bytes(2, $entity),
    rt_bytes(1, $header) . rt_bytes(2, rt_bytes(1, 'x') . rt_int(2, 1) . rt_bytes(3, '')),
    rt_bytes(1, $header) . rt_bytes(2, rt_bytes(1, "\xff") . rt_bytes(3, '')),
    rt_bytes(1, $header) . rt_bytes(2, rt_bytes(1, 'x') . rt_bytes(5, '')),
    rt_bytes(1, $header) . "\x12\x7f", "\x00", "\x0b", str_repeat("\xff", 10),
    rt_bytes(1, $header) . rt_bytes(2, rt_int(1, 1) . rt_bytes(3, '')),
] as $i => $bad) {
    rt_reject(fn() => traffic_rt_visit($bad, 'trip_updates', $noop), 'invalid feed ' . $i);
}
rt_reject(fn() => traffic_rt_visit(str_repeat('x', 2*1024*1024+1), 'alerts', $noop), 'alert size limit');
rt_reject(fn() => TrafficProtoReader::uint(-1), 'unsigned overflow');
rt_reject(fn() => TrafficProtoReader::int32(4294967296), 'int32 overflow');
$nested = '';
for ($i = 0; $i < 17; $i++) { $nested = rt_bytes(1, $nested); }
rt_reject(static function () use ($nested): void {
    $r = TrafficProtoReader::root($nested);
    while (($f = $r->next()) !== null) { $r = $f[2]; }
}, 'depth limit');
rt_reject(static function (): void {
    $r = TrafficProtoReader::root(str_repeat("\x08\x00", 1000001));
    while ($r->next() !== null) {}
}, 'field budget');
rt_reject(fn() => traffic_rt_visit(rt_bytes(1, $header) . str_repeat(rt_bytes(2, ''), 20001), 'trip_updates', $noop), 'entity count bound');
echo "PASS: bounded GTFS-RT wire and feed reader\n";
