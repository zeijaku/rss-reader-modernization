<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_gtfs.php';
require_once __DIR__ . '/traffic.php';

/** Static catalog only. All identifiers are opaque and scoped to one feed. */
final class TrafficGtfsCatalog
{
    private const MAX_AGENCIES = 128;
    private const MAX_ROUTES = 4096;
    private const MAX_TRIPS = 30000;
    private const MAX_SERVICES = 4096;
    private const MAX_EXCEPTIONS = 100000;
    private const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

    private array $agencies = [];
    private array $routes = [];
    private array $trips = [];
    private array $services = [];
    private ?string $start = null;
    private ?string $end = null;
    private string $version = '';

    private function __construct(private string $providerId) {}

    private static function key(mixed $id): string
    {
        if (traffic_widget_validate_id($id) === null) {
            throw new RuntimeException('Invalid GTFS catalog ID.');
        }
        // PHP casts numeric array keys to integers. Prefix all opaque IDs.
        return ':' . $id;
    }

    private static function label(string $value, bool $optional = false): string
    {
        if (strlen($value) > 512 || app_validate_text($value, 160, $optional) === null
            || preg_match('/[\x00-\x1f\x7f]/', $value) !== 0) {
            throw new RuntimeException('Invalid GTFS catalog label.');
        }
        return trim($value);
    }

    private static function date(string $value): string
    {
        if (preg_match('/\A[0-9]{8}\z/D', $value) !== 1
            || !checkdate((int) substr($value, 4, 2), (int) substr($value, 6, 2), (int) substr($value, 0, 4))) {
            throw new RuntimeException('Invalid GTFS service date.');
        }
        return $value;
    }

    private static function add(array &$map, string $key, array|string $value, int $limit): void
    {
        if (isset($map[$key]) || count($map) >= $limit) {
            throw new RuntimeException('Duplicate or excessive GTFS catalog entries.');
        }
        $map[$key] = $value;
    }

    private function ensureService(string $key): void
    {
        if (!isset($this->services[$key])) {
            self::add($this->services, $key, ['weekly' => null, 'dates' => []], self::MAX_SERVICES);
        }
    }

    public static function fromZip(string $providerId, TrafficGtfsZip $zip): self
    {
        $provider = traffic_provider($providerId);
        if ($provider === null || $provider['kind'] !== 'gtfs') {
            throw new InvalidArgumentException('Unknown GTFS provider.');
        }
        $c = new self($providerId);
        traffic_gtfs_csv_rows($zip, 'agency.txt', ['agency_id', 'agency_name', 'agency_timezone'], static function (array $row) use ($c, $provider): void {
            if ($row['agency_timezone'] !== $provider['timezone']) {
                throw new RuntimeException('Unexpected GTFS agency timezone.');
            }
            self::add($c->agencies, self::key($row['agency_id']), self::label($row['agency_name']), self::MAX_AGENCIES);
        });
        if ($c->agencies === []) {
            throw new RuntimeException('Empty GTFS agencies.');
        }
        traffic_gtfs_csv_rows($zip, 'routes.txt', ['route_id', 'agency_id', 'route_short_name', 'route_long_name'], static function (array $row) use ($c): void {
            $agency = self::key($row['agency_id']);
            if (!isset($c->agencies[$agency])) {
                throw new RuntimeException('Unknown GTFS route agency.');
            }
            $short = self::label($row['route_short_name'], true);
            $long = self::label($row['route_long_name'], true);
            if ($short === '' && $long === '') {
                throw new RuntimeException('Missing GTFS route name.');
            }
            self::add($c->routes, self::key($row['route_id']), [$agency, $short, $long], self::MAX_ROUTES);
        });
        if ($zip->has('feed_info.txt')) {
            $rows = 0;
            traffic_gtfs_csv_rows($zip, 'feed_info.txt', [], static function (array $row) use ($c, &$rows): void {
                if (++$rows !== 1) {
                    throw new RuntimeException('Duplicate GTFS feed info.');
                }
                $c->start = ($row['feed_start_date'] ?? '') === '' ? null : self::date($row['feed_start_date']);
                $c->end = ($row['feed_end_date'] ?? '') === '' ? null : self::date($row['feed_end_date']);
                $c->version = self::label($row['feed_version'] ?? '', true);
                if ($c->start !== null && $c->end !== null && $c->start > $c->end) {
                    throw new RuntimeException('Invalid GTFS feed date range.');
                }
            });
            if ($rows !== 1) {
                throw new RuntimeException('Empty GTFS feed info.');
            }
        }
        if (!$zip->has('calendar.txt') && !$zip->has('calendar_dates.txt')) {
            throw new RuntimeException('Missing GTFS service calendar.');
        }
        if ($zip->has('calendar.txt')) {
            traffic_gtfs_csv_rows($zip, 'calendar.txt', array_merge(['service_id', 'start_date', 'end_date'], self::WEEK), static function (array $row) use ($c): void {
                $key = self::key($row['service_id']);
                $c->ensureService($key);
                $start = self::date($row['start_date']);
                $end = self::date($row['end_date']);
                if ($start > $end || $c->services[$key]['weekly'] !== null) {
                    throw new RuntimeException('Invalid or duplicate GTFS calendar.');
                }
                $mask = 0;
                foreach (self::WEEK as $i => $day) {
                    if (!in_array($row[$day], ['0', '1'], true)) {
                        throw new RuntimeException('Invalid GTFS calendar weekday.');
                    }
                    $mask |= ((int) $row[$day]) << $i;
                }
                $c->services[$key]['weekly'] = [$start, $end, $mask];
            });
        }
        if ($zip->has('calendar_dates.txt')) {
            $exceptions = 0;
            traffic_gtfs_csv_rows($zip, 'calendar_dates.txt', ['service_id', 'date', 'exception_type'], static function (array $row) use ($c, &$exceptions): void {
                $key = self::key($row['service_id']);
                $date = self::date($row['date']);
                $c->ensureService($key);
                if (++$exceptions > self::MAX_EXCEPTIONS || isset($c->services[$key]['dates'][$date])
                    || !in_array($row['exception_type'], ['1', '2'], true)) {
                    throw new RuntimeException('Invalid or duplicate GTFS calendar exception.');
                }
                $c->services[$key]['dates'][$date] = $row['exception_type'] === '1';
            });
        }
        traffic_gtfs_csv_rows($zip, 'trips.txt', ['route_id', 'service_id', 'trip_id'], static function (array $row) use ($c): void {
            $route = self::key($row['route_id']);
            $service = self::key($row['service_id']);
            if (!isset($c->routes[$route], $c->services[$service])) {
                throw new RuntimeException('Unknown GTFS trip route or service.');
            }
            self::add($c->trips, self::key($row['trip_id']), [$route, $service], self::MAX_TRIPS);
        });
        if ($c->routes === [] || $c->trips === []) {
            throw new RuntimeException('Empty GTFS route or trip catalog.');
        }
        return $c;
    }

    public function feedInfo(): array
    {
        return ['provider_id' => $this->providerId, 'start_date' => $this->start, 'end_date' => $this->end, 'version' => $this->version];
    }

    public function route(mixed $routeId): ?array
    {
        if (traffic_widget_validate_id($routeId) === null) {
            return null;
        }
        $row = $this->routes[self::key($routeId)] ?? null;
        if ($row === null) {
            return null;
        }
        [$agency, $short, $long] = $row;
        return [
            'provider_id' => $this->providerId, 'agency_id' => substr($agency, 1), 'route_id' => $routeId,
            'agency_name' => $this->agencies[$agency], 'route_short_name' => $short, 'route_long_name' => $long,
            'label' => $short === '' ? $long : ($long === '' ? $short : $short . ' ' . $long),
        ];
    }

    /** Yield selectable routes without copying the complete catalog. */
    public function routes(): Generator
    {
        foreach ($this->routes as $key => $_) {
            yield $this->route(substr($key, 1));
        }
    }

    public function acceptsRoute(array $selection): bool
    {
        $route = $this->route($selection['route_id'] ?? null);
        return $route !== null && ($selection['provider_id'] ?? null) === $this->providerId
            && ($selection['agency_id'] ?? null) === $route['agency_id'];
    }

    public function trip(mixed $tripId): ?array
    {
        if (traffic_widget_validate_id($tripId) === null) {
            return null;
        }
        $row = $this->trips[self::key($tripId)] ?? null;
        return $row === null ? null : ['trip_id' => $tripId, 'route_id' => substr($row[0], 1), 'service_id' => substr($row[1], 1)];
    }

    /** true/false = scheduled/not scheduled; null = unknown or outside feed validity. */
    public function serviceRuns(mixed $serviceId, string $serviceDate): ?bool
    {
        self::date($serviceDate);
        if (traffic_widget_validate_id($serviceId) === null
            || ($this->start !== null && $serviceDate < $this->start)
            || ($this->end !== null && $serviceDate > $this->end)) {
            return null;
        }
        $service = $this->services[self::key($serviceId)] ?? null;
        if ($service === null) {
            return null;
        }
        if (isset($service['dates'][$serviceDate])) {
            return $service['dates'][$serviceDate];
        }
        $weekly = $service['weekly'];
        if ($weekly === null || $serviceDate < $weekly[0] || $serviceDate > $weekly[1]) {
            return false;
        }
        $day = DateTimeImmutable::createFromFormat('!Ymd', $serviceDate, new DateTimeZone('Asia/Tokyo'));
        return ($weekly[2] & (1 << ((int) $day->format('N') - 1))) !== 0;
    }

    public function tripRuns(mixed $tripId, string $serviceDate): ?bool
    {
        $trip = $this->trip($tripId);
        return $trip === null ? null : $this->serviceRuns($trip['service_id'], $serviceDate);
    }

    /** Optional trip iterator for aggregation; no stop_times retained in D5. */
    public function trips(): Generator
    {
        foreach ($this->trips as $key => $_) {
            yield $this->trip(substr($key, 1));
        }
    }
}
