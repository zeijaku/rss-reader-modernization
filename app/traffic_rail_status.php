<?php

declare(strict_types=1);

require_once __DIR__.'/traffic_status.php';
require_once __DIR__.'/traffic_rail_source.php';
require_once __DIR__.'/traffic_rail_classification.php';

const TRAFFIC_RAIL_FRESH_SECONDS = 900;
const TRAFFIC_RAIL_RETAIN_SECONDS = 3600;

/**
 * Internal projection contract for verified source adapters, not a raw parser
 * or public input. No live adapter is registered yet. An adapter must prove
 * source freshness, exact route scope and classification before supplying
 * evidence. Unverified candidate results must never populate evidence.
 */
function traffic_rail_status_snapshot(string $provider, array $selections, array $cacheEntry,
    int $now, ?int $observedAt = null, array $evidence = []): array
{
    traffic_trip_time($now);
    $registry = traffic_provider($provider);
    if ($registry === null || traffic_rail_candidate_source($provider,'rail_status') === null
        || count($selections) > TRAFFIC_WIDGET_MAX_ROUTES) {
        throw new InvalidArgumentException('Invalid rail snapshot scope.');
    }
    $cacheState = $cacheEntry['state'] ?? 'unsupported';
    $cached = $cacheEntry['cached_at'] ?? null;
    $cached = is_int($cached) && $cached > 0 && $cached <= $now ? $cached : null;
    $failure = in_array($cacheState,['refresh_failed','backoff','cache_error'],true);
    $stamp = $observedAt;
    $age = is_int($stamp) && $stamp > 0 ? $now-$stamp : null;
    $state = match (true) {
        $failure => 'fetch_failed',
        $cacheState === 'unsupported' => 'no_data',
        !in_array($cacheState,['hit','refreshed'],true) || $cached === null => 'no_data',
        $age === null => 'missing_timestamp',
        $age < 0 || $stamp > $cached => 'future_timestamp',
        $age <= TRAFFIC_RAIL_FRESH_SECONDS => 'fresh',
        $age <= TRAFFIC_RAIL_RETAIN_SECONDS => 'stale',
        default => 'expired',
    };
    $source = ['state'=>$state,'observed_at'=>$age !== null ? $stamp : null,
        'age_seconds'=>$age,'parse_complete'=>false];
    if ($provider === 'hiroden_tram' && $failure
        && in_array($cacheEntry['failure_kind'] ?? null,['fetch','parse'],true)) {
        $source['failure_kind'] = $cacheEntry['failure_kind'];
    }
    $rows = [];
    $priority = ['suspended','partial_cancellation','reduced_service','cancellation_reported',
        'delayed','modified_service','change_reported','notice'];
    $seen = [];
    foreach ($selections as $selection) {
        $id = $selection['route_id'] ?? null;
        if (($selection['provider_id'] ?? null) !== $provider
            || ($selection['agency_id'] ?? null) !== $registry['fixed_agency_id']
            || !is_string($id) || !array_key_exists($id,$registry['fixed_routes']) || isset($seen[$id])) {
            throw new InvalidArgumentException('Invalid rail route selection.');
        }
        $seen[$id] = true;
        $status = 'unknown'; $signals = []; $complete = false;
        if ($state === 'fresh') {
            $routeEvidence = $evidence[$id] ?? null;
            if (is_array($routeEvidence) && ($routeEvidence['scope_verified'] ?? null) === true) {
                $claims = $routeEvidence['signals'] ?? null;
                if (is_array($claims) && array_is_list($claims) && count($claims) <= count($priority)) {
                    $valid = true;
                    foreach ($claims as $claim) {
                        if (!is_string($claim) || !in_array($claim,$priority,true)) { $valid = false; break; }
                    }
                    if ($valid) {
                        foreach ($priority as $signal) {
                            if (in_array($signal,$claims,true)) { $signals[] = $signal; }
                        }
                        $complete = ($routeEvidence['coverage_complete'] ?? null) === true;
                        $status = $signals[0] ?? 'unknown';
                        if ($status === 'unknown' && $complete && ($routeEvidence['explicit_no_abnormal_reports'] ?? null) === true) {
                            $status = 'no_abnormal_reports';
                        }
                    }
                }
            }
        }
        $dataStatus = match (true) {
            $state === 'fresh' && $status !== 'unknown' && $complete => 'fresh',
            $state === 'fresh' && $status !== 'unknown' => 'partial',
            $state === 'fresh' => 'no_data',
            $state === 'stale' => 'stale',
            $state === 'expired' => 'expired',
            $state === 'no_data' => 'no_data',
            default => 'error',
        };
        $rows[] = ['provider_id'=>$provider,'agency_id'=>$registry['fixed_agency_id'],'route_id'=>$id,
            'label'=>$registry['fixed_routes'][$id],'official_url'=>$registry['official_url'],
            'status'=>$status,'data_status'=>$dataStatus,'signals'=>$signals,
            'max_delay_seconds'=>null,'delayed_trips'=>null,'reported_trips'=>null,
            'cancellation_reports'=>null,'notices'=>[],'notices_truncated'=>false];
    }
    return ['evaluated_at'=>$now,'providers'=>[['provider_id'=>$provider,'catalog_valid'=>true,
        'evaluated_at'=>$now,'sources'=>['rail_status'=>$source],
        'cache'=>['rail_status'=>['state'=>$cacheState,'cached_at'=>$cached,
            'observed_at'=>null,'retry_at'=>is_int($cacheEntry['retry_at'] ?? null)?$cacheEntry['retry_at']:0]]]],
        'routes'=>$rows];
}

/** Candidate-only publication projection. Do not promote published reports to current state. */
function traffic_rail_candidate_snapshot(string $provider, array $selections, array $cacheEntry,
    int $now, ?string $masterBody = null): array
{
    $body = $cacheEntry['body'] ?? null;
    $cached = $cacheEntry['cached_at'] ?? null;
    $reports = [];
    if (is_string($body) && in_array($cacheEntry['state'] ?? '', ['hit','refreshed'],true)
        && is_int($cached) && $cached > 0 && $cached <= $now && $now-$cached <= TRAFFIC_RAIL_FRESH_SECONDS) {
        try {
            if ($provider === 'jr_west' && $masterBody !== null) {
                $reports = traffic_rail_jr_report_classification($masterBody,$body)['routes'];
            } elseif ($provider === 'hiroden_tram') {
                $reports = traffic_rail_hiroden_report_classification($body)['routes'];
            }
        } catch (RuntimeException | InvalidArgumentException) {
            $cacheEntry['state'] = 'cache_error';
            if ($provider === 'hiroden_tram') { $cacheEntry['failure_kind'] = 'parse'; }
        }
    }
    $snapshot = traffic_rail_status_snapshot($provider,$selections,$cacheEntry,$now);
    foreach ($snapshot['routes'] as &$route) {
        $report = $reports[$route['route_id']] ?? [];
        $label = $report['reported_status'] ?? 'unknown';
        $stamp = $report['bulletin_updated_at'] ?? null;
        if ($provider === 'jr_west' && ($report['publication_state'] ?? null) === 'not_listed'
            && ($report['mapping_verified'] ?? false) === true) {
            $label = 'not_listed';
        }
        if ($provider === 'hiroden_tram' && ($report['publication_state'] ?? null) === 'not_listed'
            && ($report['publication_scope'] ?? null) === 'all_trams') {
            $label = 'not_listed';
        }
        if (($provider === 'jr_west' && ($report['mapping_verified'] ?? false) === true
                && in_array($label,['partial_cancellation','cancellation_reported','delayed','suspended','not_listed','recovery_reported'],true))
            || ($provider === 'hiroden_tram' && ($report['scope_verified'] ?? false) === true
                && in_array($label,['delayed','not_listed'],true)
                && is_int($stamp) && $stamp > 0 && $stamp <= $cached)) {
            $route['rail_report'] = ['status'=>$label,'retrieved_at'=>$cached,
                'bulletin_updated_at'=>$stamp,'current_verified'=>false];
            if ($provider === 'hiroden_tram') {
                $route['rail_report']['scope'] = $report['publication_scope'];
                if ($label === 'not_listed' && ($report['publication_basis'] ?? null) === 'bus_only') {
                    $route['rail_report']['basis'] = 'bus_only';
                }
            }
        }
    }
    unset($route);
    return $snapshot;
}
