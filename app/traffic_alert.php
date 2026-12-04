<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_trip_update.php';

function traffic_alert_period(TrafficProtoReader $r): array
{
    $p = [null, null];
    $seen = [];
    while (($f = $r->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n === 1 || $n === 2) {
            traffic_rt_field($seen,$n,$w,0);
            $p[$n-1] = traffic_trip_time($v);
        }
    }
    if ($p[0] === null && $p[1] === null || $p[0] !== null && $p[1] !== null && $p[0] >= $p[1]) {
        throw new RuntimeException('Invalid GTFS-RT alert period.');
    }
    return $p;
}

/** Periods are ORed; end is exclusive. Missing timestamp is not active evidence. */
function traffic_alert_active(array $periods, ?int $at): ?bool
{
    if ($at === null) { return null; }
    if ($periods === []) { return true; }
    foreach ($periods as [$start,$end]) {
        if (($start === null || $at >= $start) && ($end === null || $at < $end)) { return true; }
    }
    return false;
}

/** Select one plain-text translation, preferring Japanese, then English, then untagged. */
function traffic_alert_text(TrafficProtoReader $r, int $limit): array
{
    $texts = [];
    while (($f = $r->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n !== 1) { continue; }
        if ($w !== 2 || count($texts) >= 16) { throw new RuntimeException('Invalid alert translations.'); }
        $seen = [];
        $text = null;
        $lang = '';
        while (($t = $v->next()) !== null) {
            [$a,$b,$c] = $t;
            if ($a === 1 || $a === 2) {
                traffic_rt_field($seen,$a,$b,2);
                if ($a === 1) { $text = $c->text($limit); }
                else { $lang = strtolower($c->text(35)); }
            }
        }
        if ($text === null || trim($text) === '' || ($lang !== '' && preg_match('/\A[a-z]{2,8}(?:-[a-z0-9]{1,8})*\z/D',$lang) !== 1) || isset($texts[$lang])) {
            throw new RuntimeException('Invalid alert translation.');
        }
        $texts[$lang] = $text;
    }
    if ($texts === []) { throw new RuntimeException('Missing alert translation.'); }
    ksort($texts,SORT_STRING);
    foreach (['ja','en',''] as $preferred) {
        if (isset($texts[$preferred])) { return ['text'=>$texts[$preferred],'language'=>$preferred]; }
        if ($preferred !== '') {
            foreach ($texts as $lang=>$text) {
                if (str_starts_with($lang,$preferred.'-')) { return ['text'=>$text,'language'=>$lang]; }
            }
        }
    }
    $lang = array_key_first($texts);
    return ['text'=>$texts[$lang],'language'=>$lang];
}

/** All selector constraints must match. Unsupported constraints are never widened. */
function traffic_alert_selector(TrafficProtoReader $r): array
{
    $s = ['agency_id'=>null,'route_id'=>null,'trip'=>null,'unsupported'=>false];
    $seen = [];
    while (($f = $r->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n === 1 || $n === 2 || $n === 5) {
            traffic_rt_field($seen,$n,$w,2);
            $id = traffic_trip_id($v);
            if ($n === 5) { $s['unsupported'] = true; }
            else { $s[$n === 1 ? 'agency_id' : 'route_id'] = $id; }
        } elseif ($n === 3 || $n === 6) {
            traffic_rt_field($seen,$n,$w,0);
            TrafficProtoReader::uint($v);
            $s['unsupported'] = true;
        } elseif ($n === 4) {
            traffic_rt_field($seen,$n,$w,2);
            $d = ['trip_id'=>null,'route_id'=>null,'start_date'=>null];
            $ds = [];
            while (($t = $v->next()) !== null) {
                [$a,$b,$c] = $t;
                if ($a === 1 || $a === 5 || $a === 3) {
                    traffic_rt_field($ds,$a,$b,2);
                    if ($a === 3) {
                        $date = $c->text(8);
                        if (!traffic_trip_date($date)) { throw new RuntimeException('Invalid alert service date.'); }
                        $d['start_date'] = $date;
                    } else { $d[$a === 1 ? 'trip_id' : 'route_id'] = traffic_trip_id($c); }
                } else { $s['unsupported'] = true; }
            }
            if ($d['trip_id'] === null) { $s['unsupported'] = true; }
            $s['trip'] = $d;
        } else { $s['unsupported'] = true; }
    }
    if ($seen === [] && !$s['unsupported']) { throw new RuntimeException('Empty alert selector.'); }
    return $s;
}

function traffic_alert_payload(TrafficProtoReader $r): array
{
    $a = ['active_periods'=>[], 'communication_periods'=>[], 'impact_periods'=>[], 'selectors'=>[],
        'cause'=>1,'effect'=>8,'header'=>null,'description'=>null];
    $seen = [];
    while (($f = $r->next()) !== null) {
        [$n,$w,$v] = $f;
        if ($n >= 1 && $n <= 3) {
            $k = ['active_periods','communication_periods','impact_periods'][$n-1];
            if ($w !== 2 || count($a[$k]) >= 32) { throw new RuntimeException('Invalid alert period count.'); }
            $a[$k][] = traffic_alert_period($v);
        } elseif ($n === 5) {
            if ($w !== 2 || count($a['selectors']) >= 512) { throw new RuntimeException('Invalid alert selector count.'); }
            $a['selectors'][] = traffic_alert_selector($v);
        } elseif ($n === 6 || $n === 7) {
            traffic_rt_field($seen,$n,$w,0);
            $a[$n === 6 ? 'cause' : 'effect'] = TrafficProtoReader::uint($v);
        } elseif ($n === 10 || $n === 11) {
            traffic_rt_field($seen,$n,$w,2);
            $a[$n === 10 ? 'header' : 'description'] = traffic_alert_text($v,$n === 10 ? 1024 : 8192);
        }
        // URL, image and TTS extensions are deliberately not used or fetched.
    }
    if ($a['selectors'] === [] || $a['header'] === null || $a['description'] === null) {
        throw new RuntimeException('Missing alert fields.');
    }
    foreach (['active_periods','communication_periods','impact_periods'] as $k) {
        $unique = [];
        foreach ($a[$k] as $p) { $unique[json_encode($p,JSON_THROW_ON_ERROR)] = $p; }
        ksort($unique,SORT_STRING);
        $a[$k] = array_values($unique);
    }
    return $a;
}

/** Yield exact route matches. Trip scope is never treated as route-wide. */
function traffic_alert_matches(array $s, TrafficGtfsCatalog $catalog, array $agencyRoutes): Generator
{
    $routeId = $s['route_id'];
    $d = $s['trip'];
    if ($d !== null) {
        $trip = $catalog->trip($d['trip_id']);
        if ($trip === null || ($routeId !== null && $routeId !== $trip['route_id'])
            || ($d['route_id'] !== null && $d['route_id'] !== $trip['route_id'])
            || ($d['start_date'] !== null && $catalog->tripRuns($d['trip_id'],$d['start_date']) !== true)) { return; }
        $routeId = $trip['route_id'];
    }
    if ($routeId !== null) {
        $route = $catalog->route($routeId);
        if ($route !== null && ($s['agency_id'] === null || $s['agency_id'] === $route['agency_id'])) {
            yield [$route,$d === null ? 'route' : 'trip',$d === null ? null : json_encode([$trip['trip_id'],$d['start_date']],JSON_THROW_ON_ERROR)];
        }
    } elseif ($s['agency_id'] !== null && $d === null) {
        foreach ($agencyRoutes[':'.$s['agency_id']] ?? [] as $id) { yield [$catalog->route($id),'agency',null]; }
    }
}

/** Route evidence only, not a live status; D10 gates freshness and final status. */
function traffic_alert_aggregate(string $bytes, TrafficGtfsCatalog $catalog, ?int $asOf = null): array
{
    if ($asOf !== null) { traffic_trip_time($asOf); }
    $agencyRoutes = [];
    foreach ($catalog->routes() as $r) { $agencyRoutes[':'.$r['agency_id']][] = $r['route_id']; }
    $routes = [];
    $stats = ['active_alerts'=>0,'inactive_alerts'=>0,'unknown_time_alerts'=>0,'unmatched_selectors'=>0,
        'unsupported_selectors'=>0,'matched_alerts'=>0,'unique_route_notices'=>0,'duplicate_route_notices'=>0];
    $work = 0;
    $outputBytes = 0;
    $header = traffic_rt_visit($bytes,'alerts',static function ($id,$payload,$h) use ($catalog,$agencyRoutes,$asOf,&$routes,&$stats,&$work,&$outputBytes): void {
        $a = traffic_alert_payload($payload);
        $at = $h['timestamp'] === null ? null : max(traffic_trip_time($h['timestamp']),$asOf ?? $h['timestamp']);
        $display = traffic_alert_active($a['communication_periods'] ?: ($a['active_periods'] ?: $a['impact_periods']),$at);
        // Legacy active_period controls visibility, not proof of actual impact.
        $impact = $a['impact_periods'] !== [] ? traffic_alert_active($a['impact_periods'],$at) : null;
        $stats[$display === null ? 'unknown_time_alerts' : ($display ? 'active_alerts' : 'inactive_alerts')]++;
        if ($display !== true) { return; }
        $selectors = $a['selectors'];
        unset($a['selectors']);
        $a['impact_active'] = $impact;
        $a['classification'] = match ($a['effect']) {
            1=>'no_service',2=>'reduced_service',3=>'significant_delays',4=>'detour',5=>'additional_service',
            6=>'modified_service',7=>'other_notice',9=>'stop_moved',10=>'informational',11=>'accessibility',default=>'unknown',
        };
        $json = json_encode($a,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
        $hash = hash('sha256',$json);
        $matched = false;
        $entityMatches = [];
        foreach ($selectors as $s) {
            if (++$work > 100000) { throw new RuntimeException('Alert match budget exceeded.'); }
            if ($s['unsupported']) { $stats['unsupported_selectors']++; continue; }
            $found = false;
            foreach (traffic_alert_matches($s,$catalog,$agencyRoutes) as [$route,$scope,$tripKey]) {
                if (++$work > 100000) { throw new RuntimeException('Alert match budget exceeded.'); }
                $found = $matched = true;
                $rk = ':'.$route['route_id'];
                $nk = $hash.':'.$scope;
                if (!isset($routes[$rk])) { $routes[$rk] = $route + ['notices'=>[]]; }
                if (!isset($routes[$rk]['notices'][$nk])) {
                    $outputBytes += strlen($json) + 1024;
                    if (++$stats['unique_route_notices'] > 4096 || $outputBytes > 8*1024*1024) { throw new RuntimeException('Alert output budget exceeded.'); }
                    $routes[$rk]['notices'][$nk] = $a + ['scope'=>$scope,'source_count'=>0,'affected_trips'=>0,'trip_keys'=>[]];
                }
                $notice = &$routes[$rk]['notices'][$nk];
                if (!isset($entityMatches[$rk.':'.$nk])) {
                    if ($notice['source_count'] > 0) { $stats['duplicate_route_notices']++; }
                    $notice['source_count']++;
                    $entityMatches[$rk.':'.$nk] = true;
                }
                if ($tripKey !== null && !isset($notice['trip_keys'][$tripKey])) {
                    $notice['trip_keys'][$tripKey] = true;
                    $notice['affected_trips']++;
                }
                unset($notice);
            }
            if (!$found) { $stats['unmatched_selectors']++; }
        }
        $stats['matched_alerts'] += (int) $matched;
    });
    foreach ($routes as &$route) {
        foreach ($route['notices'] as &$notice) { unset($notice['trip_keys']); }
        unset($notice);
        $route['notices'] = array_values($route['notices']);
    }
    unset($route);
    return ['header'=>$header,'stats'=>$stats,'routes'=>array_values($routes)];
}
