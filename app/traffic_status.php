<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_alert.php';

const TRAFFIC_TRIP_FRESH_SECONDS = 90;
const TRAFFIC_ALERT_FRESH_SECONDS = 600;
const TRAFFIC_STALE_MAX_SECONDS = 1800;

/** Internal inputs only; no fetching, cache, request data, or HTML rendering. */
function traffic_status_source(?string $bytes, bool $failed, string $kind, TrafficGtfsCatalog $catalog, int $now): array
{
    $meta = ['state'=>'no_data','observed_at'=>null,'age_seconds'=>null,'parse_complete'=>false];
    if ($failed || $bytes === null) {
        if ($failed) { $meta['state'] = 'fetch_failed'; }
        return [$meta,[]];
    }
    try {
        $result = $kind === 'trip_updates'
            ? traffic_trip_aggregate($bytes,$catalog,$now,TRAFFIC_TRIP_FRESH_SECONDS)
            : traffic_alert_aggregate($bytes,$catalog,$now);
        $stamp = $result['header']['timestamp'];
        if ($stamp === null) {
            $meta['state'] = 'missing_timestamp';
            return [$meta,[]];
        }
        traffic_trip_time($stamp);
        $meta['observed_at'] = $stamp;
        $age = $now - $stamp;
        $meta['age_seconds'] = $age;
        $limit = $kind === 'trip_updates' ? TRAFFIC_TRIP_FRESH_SECONDS : TRAFFIC_ALERT_FRESH_SECONDS;
        $meta['state'] = match (true) {
            $age < 0 => 'future_timestamp',
            $age <= $limit => 'fresh',
            $age <= TRAFFIC_STALE_MAX_SECONDS => 'stale',
            default => 'expired',
        };
        if ($meta['state'] !== 'fresh') { return [$meta,[]]; }
        $excluded = $kind === 'trip_updates'
            ? ['unmatched_trips','route_mismatches','unsupported_trips','inactive_or_unknown_service','missing_feed_timestamp','stale_trip_updates']
            : ['unmatched_selectors','unsupported_selectors','unknown_time_alerts'];
        $meta['parse_complete'] = true;
        foreach ($excluded as $key) {
            if (($result['stats'][$key] ?? 0) !== 0) { $meta['parse_complete'] = false; }
        }
        $routes = [];
        foreach ($result['routes'] as $route) { $routes[':'.$route['route_id']] = $route; }
        return [$meta,$routes];
    } catch (RuntimeException | InvalidArgumentException) {
        $meta['state'] = 'invalid_data';
        return [$meta,[]];
    }
}

/** Only explicit structured evidence can raise a status; text never drives it. */
function traffic_status_route(array $route, ?array $trip, ?array $alert, array $sources): array
{
    $notices = $alert['notices'] ?? [];
    $signals = [];
    $delay = $trip['max_delay_seconds'] ?? null;
    if (($trip['cancellation_reports'] ?? 0) > 0) { $signals['cancellation_reported'] = true; }
    if ($delay !== null && $delay > 0) { $signals['delayed'] = true; }
    if (($trip['skipped_stop_reports'] ?? 0) > 0) { $signals['change_reported'] = true; }
    foreach ($notices as $n) {
        $signals['notice'] = true;
        // A visibility period alone does not prove actual impact. Preserve the
        // reported effect in notices even when impact is unknown or future.
        if ($n['impact_active'] !== true) { continue; }
        $signal = match ($n['classification']) {
            'no_service' => $n['scope'] === 'trip' ? 'partial_cancellation' : 'suspended',
            'reduced_service' => 'reduced_service',
            'significant_delays' => 'delayed',
            'detour','additional_service','modified_service','stop_moved','accessibility' => 'modified_service',
            default => 'notice',
        };
        $signals[$signal] = true;
    }
    $bothFresh = $sources['trip_updates']['state'] === 'fresh' && $sources['alerts']['state'] === 'fresh';
    $complete = $bothFresh && $sources['trip_updates']['parse_complete'] && $sources['alerts']['parse_complete']
        && ($trip['future_delay_trips'] ?? 0) > 0
        && $trip['future_delay_trips'] === $trip['reported_trips']
        && $trip['no_data_stops'] === 0 && $trip['unsupported_stops'] === 0
        && $trip['uncertain_events'] === 0;
    $status = 'unknown';
    foreach (['suspended','partial_cancellation','reduced_service','cancellation_reported','delayed','modified_service','change_reported','notice'] as $candidate) {
        if (isset($signals[$candidate])) { $status = $candidate; break; }
    }
    if ($status === 'unknown' && $complete) { $status = 'no_abnormal_reports'; }
    $states = array_column($sources,'state');
    $dataStatus = match (true) {
        $complete => 'fresh',
        $status !== 'unknown' || $trip !== null || $alert !== null => 'partial',
        in_array('stale',$states,true) => 'stale',
        in_array('expired',$states,true) => 'expired',
        count(array_intersect($states,['fetch_failed','invalid_data','future_timestamp','missing_timestamp'])) > 0 => 'error',
        default => 'no_data',
    };
    return $route + ['status'=>$status,'data_status'=>$dataStatus,'signals'=>array_keys($signals),
        'max_delay_seconds'=>$delay,'delayed_trips'=>$trip['delayed_trips'] ?? null,
        'reported_trips'=>$trip['reported_trips'] ?? null,'cancellation_reports'=>$trip['cancellation_reports'] ?? null,
        'notices'=>$notices];
}

/** Evaluate a single provider at one explicit time. Do not persist derived status. */
function traffic_status_snapshot(TrafficGtfsCatalog $catalog, ?string $tripBytes, ?string $alertBytes, int $now,
    bool $tripFailed = false, bool $alertFailed = false): array
{
    traffic_trip_time($now);
    [$tm,$trips] = traffic_status_source($tripBytes,$tripFailed,'trip_updates',$catalog,$now);
    [$am,$alerts] = traffic_status_source($alertBytes,$alertFailed,'alerts',$catalog,$now);
    $sources = ['trip_updates'=>$tm,'alerts'=>$am];
    $info = $catalog->feedInfo();
    $date = (new DateTimeImmutable('@'.$now))->setTimezone(new DateTimeZone('Asia/Tokyo'))->format('Ymd');
    $valid = ($info['start_date'] === null || $date >= $info['start_date'])
        && ($info['end_date'] === null || $date <= $info['end_date']);
    $routes = [];
    foreach ($catalog->routes() as $route) {
        $key = ':'.$route['route_id'];
        if (!$valid) {
            $routes[] = $route + ['status'=>'unknown','data_status'=>'catalog_out_of_date','signals'=>[],
                'max_delay_seconds'=>null,'delayed_trips'=>null,'reported_trips'=>null,'cancellation_reports'=>null,'notices'=>[]];
        } else {
            $routes[] = traffic_status_route($route,$trips[$key] ?? null,$alerts[$key] ?? null,$sources);
        }
    }
    return ['provider_id'=>$info['provider_id'],'evaluated_at'=>$now,'catalog_valid'=>$valid,'sources'=>$sources,'routes'=>$routes];
}

/** Fixed official-link providers have no machine-readable status evidence. */
function traffic_status_link_only(array $selection): ?array
{
    $provider = traffic_provider($selection['provider_id'] ?? null);
    if ($provider === null || $provider['kind'] !== 'link_only' || !traffic_provider_accepts_route($selection)) { return null; }
    return ['provider_id'=>$provider['id'],'agency_id'=>$provider['fixed_agency_id'],'route_id'=>$selection['route_id'],
        'label'=>$provider['fixed_routes'][$selection['route_id']],'official_url'=>$provider['official_url'],
        'status'=>'unknown','data_status'=>'not_provided','signals'=>[],'max_delay_seconds'=>null,
        'delayed_trips'=>null,'reported_trips'=>null,'cancellation_reports'=>null,'notices'=>[]];
}
