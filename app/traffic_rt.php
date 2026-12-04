<?php

declare(strict_types=1);

/** Bounded protobuf wire reader. Child readers share the original string and field budget. */
final class TrafficProtoReader
{
    private int $pos;

    private function __construct(private string $bytes, private int $start, private int $end,
        private int $depth, private stdClass $budget)
    {
        $this->pos = $start;
    }

    public static function root(string $bytes): self
    {
        if (PHP_INT_SIZE < 8 || strlen($bytes) > 8 * 1024 * 1024) {
            throw new RuntimeException('Unsupported protobuf size or platform.');
        }
        return new self($bytes, 0, strlen($bytes), 0, (object) ['fields' => 0]);
    }

    /** uint64 bits in a signed PHP integer; callers enforce the field's signedness. */
    private function varint(): int
    {
        $value = 0;
        for ($i = 0; $i < 10; $i++) {
            if ($this->pos >= $this->end) {
                throw new RuntimeException('Truncated protobuf varint.');
            }
            $byte = ord($this->bytes[$this->pos++]);
            if ($i === 9 && $byte > 1) {
                throw new RuntimeException('Protobuf varint overflow.');
            }
            $value |= ($byte & 127) << ($i * 7);
            if (($byte & 128) === 0) {
                return $value;
            }
        }
        throw new RuntimeException('Invalid protobuf varint.');
    }

    /** @return array{int,int,int|string|self}|null */
    public function next(): ?array
    {
        if ($this->pos === $this->end) {
            return null;
        }
        if (++$this->budget->fields > 1000000) {
            throw new RuntimeException('Protobuf field budget exceeded.');
        }
        $tag = $this->varint();
        $number = $tag >> 3;
        $wire = $tag & 7;
        if ($number < 1 || $number > 536870911) {
            throw new RuntimeException('Invalid protobuf field number.');
        }
        if ($wire === 0) {
            return [$number, $wire, $this->varint()];
        }
        $size = match ($wire) {
            1 => 8, 2 => $this->varint(), 5 => 4,
            default => throw new RuntimeException('Unsupported protobuf wire type.'),
        };
        if ($size < 0 || $size > $this->end - $this->pos) {
            throw new RuntimeException('Invalid protobuf field length.');
        }
        $start = $this->pos;
        $this->pos += $size;
        if ($wire === 2) {
            if ($this->depth >= 16) {
                throw new RuntimeException('Protobuf nesting limit exceeded.');
            }
            return [$number, $wire, new self($this->bytes, $start, $this->pos, $this->depth + 1, $this->budget)];
        }
        return [$number, $wire, substr($this->bytes, $start, $size)];
    }

    public function text(int $maxBytes): string
    {
        if ($this->end - $this->start > $maxBytes) {
            throw new RuntimeException('Protobuf text too large.');
        }
        $value = substr($this->bytes, $this->start, $this->end - $this->start);
        if (preg_match('//u', $value) !== 1 || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value) !== 0) {
            throw new RuntimeException('Invalid protobuf text.');
        }
        return $value;
    }

    public static function uint(int $value): int
    {
        if ($value < 0) {
            throw new RuntimeException('Unsupported unsigned protobuf integer.');
        }
        return $value;
    }

    public static function int32(int $value): int
    {
        if ($value < -2147483648 || $value > 4294967295) {
            throw new RuntimeException('Protobuf int32 overflow.');
        }
        return $value > 2147483647 ? $value - 4294967296 : $value;
    }
}

/** Reject duplicate or wrong-wire known singular fields instead of ambiguous last-wins. */
function traffic_rt_field(array &$seen, int $number, int $wire, int $expected): void
{
    if ($wire !== $expected || isset($seen[$number])) {
        throw new RuntimeException('Invalid or duplicate GTFS-RT field.');
    }
    $seen[$number] = true;
}

function traffic_rt_header(TrafficProtoReader $reader): array
{
    $seen = [];
    $version = null;
    $incrementality = 0;
    $timestamp = null;
    while (($field = $reader->next()) !== null) {
        [$number, $wire, $value] = $field;
        if ($number === 1) {
            traffic_rt_field($seen, $number, $wire, 2);
            $version = $value->text(8);
        } elseif ($number === 2 || $number === 3) {
            traffic_rt_field($seen, $number, $wire, 0);
            if ($number === 2) {
                $incrementality = TrafficProtoReader::uint($value);
            } else {
                $timestamp = TrafficProtoReader::uint($value);
            }
        }
    }
    if (!in_array($version, ['1.0', '2.0'], true) || $incrementality !== 0
        || $timestamp === 0 || ($version === '2.0' && $timestamp === null)) {
        throw new RuntimeException('Unsupported GTFS-RT header.');
    }
    return ['version' => $version, 'incrementality' => 'FULL_DATASET', 'timestamp' => $timestamp];
}

/**
 * Validate feed and entity envelopes, visiting one payload at a time. The payload
 * reader is for the selected kind only; D8/D9 validate its semantic fields.
 * Caller must discard any partial results if this function throws.
 */
function traffic_rt_visit(string $bytes, string $kind, callable $visit): array
{
    $expected = match ($kind) {
        'trip_updates' => 3, 'alerts' => 5,
        default => throw new InvalidArgumentException('Unsupported GTFS-RT kind.'),
    };
    if ($bytes === '' || strlen($bytes) > ($kind === 'alerts' ? 2 : 8) * 1024 * 1024) {
        throw new RuntimeException('Invalid GTFS-RT feed size.');
    }
    $reader = TrafficProtoReader::root($bytes);
    $header = null;
    $entities = [];
    while (($field = $reader->next()) !== null) {
        [$number, $wire, $value] = $field;
        if ($number === 1) {
            if ($wire !== 2 || $header !== null) {
                throw new RuntimeException('Invalid GTFS-RT header field.');
            }
            $header = traffic_rt_header($value);
        } elseif ($number === 2) {
            if ($wire !== 2 || count($entities) >= 20000) {
                throw new RuntimeException('Invalid or excessive GTFS-RT entities.');
            }
            $entities[] = $value;
        }
    }
    if ($header === null) {
        throw new RuntimeException('Missing GTFS-RT header.');
    }
    $ids = [];
    foreach ($entities as $entity) {
        $seen = [];
        $id = null;
        $payload = null;
        while (($field = $entity->next()) !== null) {
            [$number, $wire, $value] = $field;
            if ($number === 1) {
                traffic_rt_field($seen, $number, $wire, 2);
                $id = $value->text(256);
            } elseif ($number === 2) {
                traffic_rt_field($seen, $number, $wire, 0);
                if ($value !== 0) {
                    throw new RuntimeException('Unsupported GTFS-RT deleted entity.');
                }
            } elseif ($number === $expected) {
                traffic_rt_field($seen, $number, $wire, 2);
                $payload = $value;
            }
        }
        if ($id === null || $id === '' || trim($id) !== $id || preg_match('/[\x00-\x1f\x7f]/', $id) !== 0
            || isset($ids[':' . $id]) || $payload === null) {
            throw new RuntimeException('Invalid, duplicate or unsupported GTFS-RT entity.');
        }
        $ids[':' . $id] = true;
        $visit($id, $payload, $header);
    }
    return $header + ['entity_count' => count($entities)];
}
