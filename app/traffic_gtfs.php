<?php

declare(strict_types=1);

/** Bounded, in-memory ZIP32 reader for flat GTFS feeds. Never extracts paths. */
final class TrafficGtfsZip
{
    private const MAX_ZIP = 32 * 1024 * 1024;
    private const MAX_ENTRY = 32 * 1024 * 1024;
    private const MAX_TOTAL = 128 * 1024 * 1024;
    private const MAX_ENTRIES = 128;
    private array $entries = [];

    public function __construct(private string $bytes)
    {
        $length = strlen($bytes);
        if (PHP_INT_SIZE < 8 || $length < 22 || $length > self::MAX_ZIP) {
            throw new RuntimeException('Invalid GTFS ZIP size or platform.');
        }
        $end = strrpos($bytes, "PK\x05\x06");
        if ($end === false || $end + 22 > $length || $end < $length - 65557) {
            throw new RuntimeException('Invalid GTFS ZIP end record.');
        }
        $e = unpack('vdisk/vcentralDisk/vdiskCount/vcount/Vsize/Voffset/vcomment', $bytes, $end + 4);
        if ($e['disk'] !== 0 || $e['centralDisk'] !== 0 || $e['diskCount'] !== $e['count']
            || $e['count'] < 1 || $e['count'] > self::MAX_ENTRIES || $end + 22 + $e['comment'] !== $length
            || $e['offset'] + $e['size'] !== $end) {
            throw new RuntimeException('Unsupported GTFS ZIP layout.');
        }
        $pos = $e['offset'];
        $total = 0;
        $ranges = [];
        for ($i = 0; $i < $e['count']; $i++) {
            if ($pos + 46 > $end || substr($bytes, $pos, 4) !== "PK\x01\x02") {
                throw new RuntimeException('Invalid GTFS ZIP central entry.');
            }
            $c = unpack('vmade/vneeded/vflags/vmethod/vtime/vdate/Vcrc/Vcompressed/Vsize/vname/vextra/vcomment/vdisk/vinternal/Vexternal/Voffset', $bytes, $pos + 4);
            $next = $pos + 46 + $c['name'] + $c['extra'] + $c['comment'];
            if ($next > $end || $c['name'] < 1 || $c['name'] > 128 || $c['disk'] !== 0
                || ($c['flags'] & ~0x0806) !== 0 || !in_array($c['method'], [0, 8], true)
                || $c['needed'] > 20 || $c['size'] > self::MAX_ENTRY || $c['compressed'] > self::MAX_ZIP
                || ($c['method'] === 0 && $c['size'] !== $c['compressed'])
                || ($c['external'] & 0x10) !== 0
                || !in_array(($c['external'] >> 16) & 0xf000, [0, 0x8000], true)) {
                throw new RuntimeException('Unsupported GTFS ZIP entry.');
            }
            $name = substr($bytes, $pos + 46, $c['name']);
            if (preg_match('/\A[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\z/D', $name) !== 1 || isset($this->entries[strtolower($name)])) {
                throw new RuntimeException('Invalid or duplicate GTFS ZIP name.');
            }
            $total += $c['size'];
            $local = $c['offset'];
            if ($total > self::MAX_TOTAL || $local + 30 > $e['offset'] || substr($bytes, $local, 4) !== "PK\x03\x04") {
                throw new RuntimeException('Invalid GTFS ZIP local entry.');
            }
            $l = unpack('vneeded/vflags/vmethod/vtime/vdate/Vcrc/Vcompressed/Vsize/vname/vextra', $bytes, $local + 4);
            foreach (['needed', 'flags', 'method', 'crc', 'compressed', 'size', 'name'] as $field) {
                if ($l[$field] !== $c[$field]) {
                    throw new RuntimeException('Inconsistent GTFS ZIP headers.');
                }
            }
            $start = $local + 30 + $l['name'] + $l['extra'];
            $finish = $start + $c['compressed'];
            if ($finish > $e['offset'] || substr($bytes, $local + 30, $l['name']) !== $name) {
                throw new RuntimeException('Invalid GTFS ZIP data range.');
            }
            $ranges[] = [$local, $finish];
            $this->entries[strtolower($name)] = $c + ['start' => $start, 'filename' => $name];
            $pos = $next;
        }
        sort($ranges);
        $previous = 0;
        foreach ($ranges as [$start, $finish]) {
            if ($start !== $previous) {
                throw new RuntimeException('Overlapping or non-contiguous GTFS ZIP entries.');
            }
            $previous = $finish;
        }
        if ($pos !== $end || $previous !== $e['offset']) {
            throw new RuntimeException('Invalid GTFS ZIP directory size.');
        }
    }

    public function has(string $name): bool
    {
        return ($this->entries[$name]['filename'] ?? null) === $name;
    }

    public function read(string $name): string
    {
        if (!$this->has($name)) {
            throw new RuntimeException('Required GTFS file missing.');
        }
        $entry = $this->entries[$name];
        $data = substr($this->bytes, $entry['start'], $entry['compressed']);
        if ($entry['method'] === 8) {
            if (!function_exists('gzinflate')) {
                throw new RuntimeException('GTFS requires zlib for deflate.');
            }
            $data = @gzinflate($data, $entry['size'] + 1);
        }
        if (!is_string($data) || strlen($data) !== $entry['size'] || crc32($data) !== $entry['crc']) {
            throw new RuntimeException('Corrupt GTFS ZIP data.');
        }
        return $data;
    }
}

/** Strict bounded logical records, including quoted commas and newlines. */
function traffic_gtfs_csv_records(string $data): Generator
{
    $length = strlen($data);
    $start = str_starts_with($data, "\xef\xbb\xbf") ? 3 : 0;
    $state = 0; // field start, unquoted, quoted, after closing quote
    $columns = 1;
    for ($i = $start; $i < $length; $i++) {
        if ($i - $start >= 65536) {
            throw new RuntimeException('GTFS CSV record too large.');
        }
        $ch = $data[$i];
        if ($state === 2) {
            if ($ch === '"') {
                $state = 3;
            }
            continue;
        }
        if ($state === 3 && $ch === '"') {
            $state = 2;
            continue;
        }
        if ($ch === "\r" || $ch === "\n") {
            yield substr($data, $start, $i - $start);
            if ($ch === "\r" && ($data[$i + 1] ?? '') === "\n") {
                $i++;
            }
            $start = $i + 1;
            $state = 0;
            $columns = 1;
        } elseif ($ch === ',') {
            if (++$columns > 128) {
                throw new RuntimeException('Too many GTFS CSV columns.');
            }
            $state = 0;
        } elseif ($state === 0 && $ch === '"') {
            $state = 2;
        } elseif ($state === 3 || $ch === '"') {
            throw new RuntimeException('Invalid GTFS CSV quoting.');
        } else {
            $state = 1;
        }
    }
    if ($state === 2) {
        throw new RuntimeException('Unclosed GTFS CSV quote.');
    }
    if ($start < $length) {
        yield substr($data, $start);
    }
}

/** Visit one CSV row at a time; callers must discard partial results on failure. */
function traffic_gtfs_csv_rows(TrafficGtfsZip $zip, string $name, array $required, callable $visit): int
{
    if (!in_array($name, ['agency.txt', 'routes.txt', 'trips.txt', 'feed_info.txt', 'calendar.txt', 'calendar_dates.txt', 'stop_times.txt', 'stops.txt'], true)) {
        throw new InvalidArgumentException('Unsupported GTFS CSV file.');
    }
    $header = null;
    $count = 0;
    foreach (traffic_gtfs_csv_records($zip->read($name)) as $record) {
        $row = str_getcsv($record, ',', '"', '');
        if ($header === null) {
            foreach ($row as $column) {
                if (!is_string($column) || preg_match('/\A[A-Za-z_][A-Za-z0-9_]{0,127}\z/D', $column) !== 1) {
                    throw new RuntimeException('Invalid GTFS CSV column.');
                }
            }
            if (count(array_unique($row, SORT_STRING)) !== count($row) || array_diff($required, $row) !== []) {
                throw new RuntimeException('Duplicate or missing GTFS CSV column.');
            }
            $header = $row;
            continue;
        }
        if (++$count > 500000 || count($row) !== count($header)) {
            throw new RuntimeException('Invalid GTFS CSV row size or count.');
        }
        foreach ($row as $value) {
            if (!is_string($value) || preg_match('//u', $value) !== 1 || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value) !== 0) {
                throw new RuntimeException('Invalid GTFS CSV text.');
            }
        }
        $visit(array_combine($header, $row));
    }
    if ($header === null) {
        throw new RuntimeException('Missing GTFS CSV header.');
    }
    return $count;
}
