<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_rt.php';
require_once __DIR__ . '/traffic_gtfs_catalog.php';
require_once __DIR__ . '/validation.php';

/** Opaque static identifiers, not URLs. Optional fields are absent, not empty. */
function traffic_trip_id(TrafficProtoReader $reader): string
{
    $id = $reader->text(96);
    if (traffic_widget_validate_id($id) === null) {
        throw new RuntimeException('Invalid GTFS-RT trip identifier.');
    }
    return $id;
}

function traffic_trip_date(string $date): bool
{
    return preg_match('/\A[0-9]{8}\z/D', $date) === 1
        && checkdate((int) substr($date,4,2), (int) substr($date,6,2), (int) substr($date,0,4));
}

/** Only operational Unix seconds, bounded so date and horizon calculations are safe. */
function traffic_trip_time(int $value): int
{
    if ($value < 1 || $value > 253402128000) {
        throw new RuntimeException('Invalid GTFS-RT time.');
    }
    return $value;
}

function traffic_trip_descriptor(TrafficProtoReader $reader): array
{
    $d = ['trip_id'=>null, 'route_id'=>null, 'start_date'=>null, 'start_time'=>null, 'relationship'=>0, 'modified'=>false];
    $seen = [];
    while (($f = $reader->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n === 1 || $n === 5) {
            traffic_rt_field($seen,$n,$w,2);
            $d[$n === 1 ? 'trip_id' : 'route_id'] = traffic_trip_id($v);
        } elseif ($n === 2 || $n === 3) {
            traffic_rt_field($seen,$n,$w,2);
            $s = $v->text(8);
            if ($n === 3 ? !traffic_trip_date($s) : preg_match('/\A[0-9]{1,3}:[0-5][0-9]:[0-5][0-9]\z/D',$s) !== 1) {
                throw new RuntimeException('Invalid GTFS-RT start date/time.');
            }
            $d[$n === 3 ? 'start_date' : 'start_time'] = $s;
        } elseif ($n === 4 || $n === 6) {
            traffic_rt_field($seen,$n,$w,0);
            $x = TrafficProtoReader::uint($v);
            if ($n === 4) {
                $d['relationship'] = $x;
            } elseif ($x > 1) {
                throw new RuntimeException('Invalid GTFS-RT direction.');
            }
        } elseif ($n === 7) {
            traffic_rt_field($seen,$n,$w,2);
            $d['modified'] = true;
        }
    }
    return $d;
}

function traffic_trip_event(TrafficProtoReader $reader): array
{
    $seen = [];
    $event = ['delay'=>null,'time'=>null];
    while (($f = $reader->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n >= 1 && $n <= 3) {
            traffic_rt_field($seen,$n,$w,0);
            if ($n === 1) {
                $event['delay'] = TrafficProtoReader::int32($v);
            } elseif ($n === 2) {
                $event['time'] = traffic_trip_time($v);
            } elseif (TrafficProtoReader::int32($v) < 0) {
                throw new RuntimeException('Invalid GTFS-RT uncertainty.');
            }
        }
    }
    if ($event['delay'] === null && $event['time'] === null) {
        throw new RuntimeException('Empty GTFS-RT stop event.');
    }
    return $event;
}

function traffic_trip_stop(TrafficProtoReader $reader): array
{
    $seen = [];
    $stop = ['sequence'=>null,'stop_id'=>null,'relationship'=>0,'events'=>[]];
    while (($f = $reader->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n === 1 || $n === 5) {
            traffic_rt_field($seen,$n,$w,0);
            $x = TrafficProtoReader::uint($v);
            if ($x > 4294967295) {
                throw new RuntimeException('Invalid GTFS-RT stop number.');
            }
            $stop[$n === 1 ? 'sequence' : 'relationship'] = $x;
        } elseif ($n === 2 || $n === 3) {
            traffic_rt_field($seen,$n,$w,2);
            $stop['events'][] = traffic_trip_event($v);
        } elseif ($n === 4) {
            traffic_rt_field($seen,$n,$w,2);
            $stop['stop_id'] = traffic_trip_id($v);
        }
    }
    if (($stop['sequence'] === null && $stop['stop_id'] === null)
        || ($stop['relationship'] === 0 && $stop['events'] === [])
        || ($stop['relationship'] === 2 && $stop['events'] !== [])) {
        throw new RuntimeException('Invalid GTFS-RT stop update.');
    }
    return $stop;
}

/** Summarize one trip without retaining stop arrays. No propagation or time guessing. */
function traffic_trip_payload(TrafficProtoReader $reader, ?int $cutoff, ?int $horizon): array
{
    $seen = [];
    $out = ['descriptor'=>null,'timestamp'=>null,'trip_delay'=>null,'stops'=>0,'past_events'=>0,
        'future_events'=>0,'unknown_time_events'=>0,'outside_horizon_events'=>0,
        'future_missing_delay_events'=>0, 'max_delay_seconds'=>null,'min_delay_seconds'=>null,'skipped_stop_reports'=>0,'no_data_stops'=>0,
        'unsupported_stops'=>0];
    $previous = null;
    while (($f = $reader->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n === 1) {
            traffic_rt_field($seen,$n,$w,2);
            $out['descriptor'] = traffic_trip_descriptor($v);
        } elseif ($n === 4 || $n === 5) {
            traffic_rt_field($seen,$n,$w,0);
            $out[$n === 4 ? 'timestamp' : 'trip_delay'] = $n === 4 ? traffic_trip_time($v) : TrafficProtoReader::int32($v);
        } elseif ($n === 2) {
            if ($w !== 2 || ++$out['stops'] > 4096) {
                throw new RuntimeException('Invalid or excessive GTFS-RT stop updates.');
            }
            $stop = traffic_trip_stop($v);
            if ($stop['sequence'] !== null) {
                if ($previous !== null && $stop['sequence'] <= $previous) {
                    throw new RuntimeException('Unordered or duplicate GTFS-RT stop sequence.');
                }
                $previous = $stop['sequence'];
            }
            if ($stop['relationship'] !== 0) {
                $key = match ($stop['relationship']) {1=>'skipped_stop_reports',2=>'no_data_stops',default=>'unsupported_stops'};
                $out[$key]++;
                continue;
            }
            foreach ($stop['events'] as $event) {
                $time = $event['time'];
                if ($time === null || $cutoff === null || $horizon === null) {
                    $out['unknown_time_events']++;
                } elseif ($time > $horizon) {
                    $out['outside_horizon_events']++;
                } elseif ($time < $cutoff) {
                    $out['past_events']++;
                } else {
                    $out['future_events']++;
                    if ($event['delay'] !== null) {
                        $d = $event['delay'];
                        $out['max_delay_seconds'] = max($out['max_delay_seconds'] ?? $d,$d);
                        $out['min_delay_seconds'] = min($out['min_delay_seconds'] ?? $d,$d);
                    } else {
                        $out['future_missing_delay_events']++;
                    }
                }
            }
        }
    }
    if ($out['descriptor'] === null) {
        throw new RuntimeException('Missing GTFS-RT trip descriptor.');
    }
    return $out;
}

/**
 * Evidence only, not a current service status. Feed time, not server time, is the
 * default comparison point; D10 will gate freshness. Missing start_date is not
 * guessed when previous/current service days are both possible.
 */
function traffic_trip_aggregate(string $bytes, TrafficGtfsCatalog $catalog, ?int $asOf = null, ?int $maxTripAge = null): array
{
    if ($asOf !== null) {
        traffic_trip_time($asOf);
    }
    if ($maxTripAge !== null && ($maxTripAge < 1 || $maxTripAge > 1800)) {
        throw new InvalidArgumentException('Invalid trip freshness limit.');
    }
    $routes = [];
    $trips = [];
    $stats = ['matched_trips'=>0,'unmatched_trips'=>0,'route_mismatches'=>0,'unsupported_trips'=>0,
        'inactive_or_unknown_service'=>0,'ambiguous_service_date'=>0,'missing_feed_timestamp'=>0,
        'past_events'=>0,'future_events'=>0,'unknown_time_events'=>0,'outside_horizon_events'=>0];
    if ($maxTripAge !== null) { $stats['stale_trip_updates'] = 0; }
    $header = traffic_rt_visit($bytes,'trip_updates',static function ($entityId,$payload,$header) use ($catalog,$asOf,$maxTripAge,&$routes,&$trips,&$stats): void {
        $stamp = $header['timestamp'] === null ? null : traffic_trip_time($header['timestamp']);
        $cutoff = $stamp === null ? null : max($stamp,$asOf ?? $stamp);
        // Never extend a feed's prediction window as the evaluation clock advances.
        $horizon = $stamp === null ? null : $stamp + 86400;
        $u = traffic_trip_payload($payload,$cutoff,$horizon);
        $d = $u['descriptor'];
        foreach (['past_events','future_events','unknown_time_events','outside_horizon_events'] as $key) {
            $stats[$key] += $u[$key];
        }
        if ($d['modified'] || !in_array($d['relationship'],[0,3],true)) {
            $stats['unsupported_trips']++;
            return;
        }
        $trip = $catalog->trip($d['trip_id']);
        if ($trip === null) {
            $stats['unmatched_trips']++;
            return;
        }
        if ($d['route_id'] !== null && $d['route_id'] !== $trip['route_id']) {
            $stats['route_mismatches']++;
            return;
        }
        // Reject repeated static IDs rather than overcount unresolved instances.
        $tripKey = ':' . $trip['trip_id'];
        if (isset($trips[$tripKey])) {
            throw new RuntimeException('Duplicate GTFS-RT trip instance.');
        }
        $trips[$tripKey] = true;
        if ($stamp === null) {
            $stats['missing_feed_timestamp']++;
            return;
        }
        if ($maxTripAge !== null && $u['timestamp'] !== null
            && ($u['timestamp'] > $cutoff || $cutoff - $u['timestamp'] > $maxTripAge)) {
            $stats['stale_trip_updates']++;
            return;
        }
        $local = (new DateTimeImmutable('@' . $stamp))->setTimezone(new DateTimeZone('Asia/Tokyo'));
        $dates = [$local->format('Ymd'),$local->modify('-1 day')->format('Ymd')];
        $active = array_values(array_filter($dates,static fn($date)=>$catalog->tripRuns($trip['trip_id'],$date) === true));
        if ($d['start_date'] !== null) {
            $active = in_array($d['start_date'],$active,true) ? [$d['start_date']] : [];
        }
        if ($active === []) {
            $stats['inactive_or_unknown_service']++;
            return;
        }
        $ambiguous = count($active) !== 1;
        if ($ambiguous) {
            $stats['ambiguous_service_date']++;
        }
        $stats['matched_trips']++;
        $key = ':' . $trip['route_id'];
        if (!isset($routes[$key])) {
            $route = $catalog->route($trip['route_id']);
            $routes[$key] = $route + ['reported_trips'=>0,'future_delay_trips'=>0,'delayed_trips'=>0,
                'max_delay_seconds'=>null,'min_delay_seconds'=>null,'cancellation_reports'=>0,
                'dated_cancellation_reports'=>0,'skipped_stop_reports'=>0,'no_data_stops'=>0,
                'unsupported_stops'=>0,'ambiguous_service_date_trips'=>0];
            if ($maxTripAge !== null) { $routes[$key]['uncertain_events'] = 0; }
        }
        $r = &$routes[$key];
        $r['reported_trips']++;
        $r['ambiguous_service_date_trips'] += (int) $ambiguous;
        if ($d['relationship'] === 3) {
            $r['cancellation_reports']++;
            // A service date is not proof of currently active cancellation.
            $r['dated_cancellation_reports'] += (int) ($d['start_date'] !== null);
            return;
        }
        if ($maxTripAge !== null) {
            $r['uncertain_events'] += $u['unknown_time_events'] + $u['future_missing_delay_events'];
        }
        foreach (['skipped_stop_reports','no_data_stops','unsupported_stops'] as $name) {
            $r[$name] += $u[$name];
        }
        if ($u['max_delay_seconds'] !== null) {
            $r['future_delay_trips']++;
            $r['delayed_trips'] += (int) ($u['max_delay_seconds'] > 0);
            $r['max_delay_seconds'] = max($r['max_delay_seconds'] ?? $u['max_delay_seconds'],$u['max_delay_seconds']);
            $r['min_delay_seconds'] = min($r['min_delay_seconds'] ?? $u['min_delay_seconds'],$u['min_delay_seconds']);
        }
    });
    return ['header'=>$header,'stats'=>$stats,'routes'=>array_values($routes)];
}
