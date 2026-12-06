<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/traffic_cache.php';
require_once dirname(__DIR__) . '/traffic_rail_status.php';

/** API metadata only. Never return raw feed bytes, paths or upstream errors. */
function api_traffic_cache_meta(array $entry): array
{
    return ['state'=>$entry['state'],'retry_at'=>$entry['retry_at'],
        'cached_at'=>$entry['cached_at'],'observed_at'=>$entry['observed_at']];
}

function api_traffic_catalog(string $provider, TrafficFeedCache $cache, callable $clock): array
{
    $entry = $cache->get($provider, 'static');
    $meta = api_traffic_cache_meta($entry);
    if ($entry['body'] === null) { return [null,$meta]; }
    try {
        $catalog = TrafficGtfsCatalog::fromZip($provider,new TrafficGtfsZip($entry['body']));
        $info = $catalog->feedInfo();
        $date = (new DateTimeImmutable('@'.traffic_trip_time($clock())))->setTimezone(new DateTimeZone('Asia/Tokyo'))->format('Ymd');
        if (($info['start_date'] !== null && $date < $info['start_date']) || ($info['end_date'] !== null && $date > $info['end_date'])) {
            return [null,$meta + ['catalog_error'=>'outside_validity']];
        }
        return [$catalog,$meta];
    } catch (RuntimeException | InvalidArgumentException) {
        return [null,$meta + ['catalog_error'=>'invalid_catalog']];
    }
}

function api_traffic_provider_public(array $p): array
{
    return ['provider_id'=>$p['id'],'name'=>$p['name'],'mode'=>$p['mode'],'kind'=>traffic_provider_public_kind($p),
        'timezone'=>$p['timezone'],'official_url'=>$p['official_url']];
}

function api_traffic_route_key(array $r): string
{
    return json_encode([$r['provider_id'],$r['agency_id'],$r['route_id']],JSON_THROW_ON_ERROR);
}

function api_traffic_group(array $routes): array
{
    $groups = [];
    foreach ($routes as $r) { $groups[$r['provider_id']][] = $r; }
    return $groups;
}

/** Validate all registry selections before any I/O; hold one catalog at a time. */
function api_traffic_validate_routes(array $routes, TrafficFeedCache $cache, callable $clock): string
{
    if (!traffic_widget_providers_valid($routes)) { return 'invalid'; }
    foreach (api_traffic_group($routes) as $id=>$selected) {
        if (traffic_provider($id)['kind'] === 'link_only') { continue; }
        [$catalog] = api_traffic_catalog($id,$cache,$clock);
        if ($catalog === null) { return 'unavailable'; }
        foreach ($selected as $r) { if (!$catalog->acceptsRoute($r)) { return 'invalid'; } }
        unset($catalog);
    }
    return 'ok';
}

function api_traffic_unknown(array $selection, string $reason): array
{
    return $selection + ['label'=>$selection['route_id'],'status'=>'unknown','data_status'=>$reason,
        'signals'=>[],'max_delay_seconds'=>null,'delayed_trips'=>null,'reported_trips'=>null,
        'cancellation_reports'=>null,'notices'=>[],'notices_truncated'=>false];
}

/** Preserve selection order, bound response notices and never widen unknown selections. */
function api_traffic_status_data(array $routes, TrafficFeedCache $cache, callable $clock, bool $railCandidateTest = false): array
{
    $out = []; $providers = []; $noticeBudget = 256*1024;
    foreach (api_traffic_group($routes) as $id=>$selected) {
        $p = traffic_provider($id);
        $meta = ['provider_id'=>$id,'cache'=>[],'sources'=>[],'catalog_valid'=>false,'evaluated_at'=>null];
        // Only private server configuration enables live publication access.
        // The internal test seam uses a distinct cache namespace and never
        // derives its flag from request data.
        $liveRail = traffic_rail_publication_enabled($id);
        if (($railCandidateTest || $liveRail) && $p !== null && $p['kind'] === 'link_only'
            && traffic_rail_candidate_source($id,'rail_status') !== null) {
            $valid = [];
            foreach ($selected as $r) {
                $out[api_traffic_route_key($r)] = api_traffic_unknown($r,'route_unavailable');
                if (traffic_provider_accepts_route($r)) { $valid[] = $r; }
            }
            if ($valid !== []) {
                $readRail = static fn(string $kind): array => $railCandidateTest
                    ? $cache->getRailCandidate($id,$kind) : $cache->getRailPublication($id,$kind);
                $master = $id === 'jr_west' ? $readRail('rail_master') : null;
                $entry = $readRail('rail_status');
                $masterBody = $master !== null && in_array($master['state'],['hit','refreshed'],true) ? $master['body'] : null;
                $snapshot = traffic_rail_candidate_snapshot($id,$valid,$entry,traffic_trip_time($clock()),$masterBody);
                $meta = $snapshot['providers'][0];
                if ($master !== null) { $meta['cache']['rail_master'] = api_traffic_cache_meta($master); }
                foreach ($snapshot['routes'] as $route) { $out[api_traffic_route_key($route)] = $route; }
                unset($snapshot,$entry,$master);
            }
        } elseif ($p === null || $p['kind'] === 'link_only') {
            foreach ($selected as $r) {
                $out[api_traffic_route_key($r)] = (traffic_status_link_only($r) ?? api_traffic_unknown($r,'not_provided')) + ['notices_truncated'=>false];
            }
        } else {
            [$catalog,$meta['cache']['static']] = api_traffic_catalog($id,$cache,$clock);
            $meta['catalog_valid'] = $catalog !== null;
            $accepted = [];
            foreach ($selected as $r) {
                $key = api_traffic_route_key($r);
                $out[$key] = api_traffic_unknown($r,$catalog === null ? 'catalog_unavailable' : 'route_unavailable');
                if ($catalog !== null && $catalog->acceptsRoute($r)) { $accepted[$key] = true; }
            }
            if ($accepted !== []) {
                $trip = $cache->get($id,'trip_updates',$catalog);
                $alert = $cache->get($id,'alerts',$catalog);
                $meta['cache']['trip_updates'] = api_traffic_cache_meta($trip);
                $meta['cache']['alerts'] = api_traffic_cache_meta($alert);
                $failed = static fn(array $e): bool => $e['body'] === null && in_array($e['state'],['refresh_failed','backoff','cache_error'],true);
                $snapshot = traffic_status_snapshot($catalog,$trip['body'],$alert['body'],traffic_trip_time($clock()),$failed($trip),$failed($alert));
                $meta['sources'] = $snapshot['sources'];
                $meta['catalog_valid'] = $snapshot['catalog_valid'];
                $meta['evaluated_at'] = $snapshot['evaluated_at'];
                foreach ($snapshot['routes'] as $route) {
                    $key = api_traffic_route_key($route);
                    if (!isset($accepted[$key])) { continue; }
                    $notices = [];
                    foreach ($route['notices'] as $notice) {
                        $size = strlen(json_encode($notice,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT));
                        if (count($notices) >= 8 || $size > $noticeBudget) { break; }
                        $noticeBudget -= $size;
                        $notices[] = $notice;
                    }
                    $route['notices_truncated'] = count($notices) < count($route['notices']);
                    $route['notices'] = $notices;
                    $out[$key] = $route;
                }
                unset($snapshot,$trip,$alert);
            }
            unset($catalog);
        }
        if ($p !== null) {
            foreach ($selected as $r) { $out[api_traffic_route_key($r)]['official_url'] = $p['official_url']; }
        }
        $providers[] = $meta;
    }
    return ['evaluated_at'=>traffic_trip_time($clock()),'providers'=>$providers,
        'routes'=>array_map(static fn($r)=>$out[api_traffic_route_key($r)],$routes)];
}

/** Shared dispatcher. Test seams are internal PHP arguments, never request values. */
function api_traffic_dispatch(string $action, int $owner, array $input, ?TrafficFeedCache $cache = null, ?callable $clock = null, bool $railCandidateTest = false): array
{
    if ($owner <= 0) { return api_error('unauthenticated','Authentication is required.',401); }
    $clock ??= 'time';
    $cache ??= new TrafficFeedCache();
    try {
        if ($action === 'traffic.providers') {
            return api_success(['providers'=>array_values(array_map('api_traffic_provider_public',traffic_providers()))]);
        }
        if ($action === 'traffic.routes') {
            $p = traffic_provider($input['provider_id'] ?? null);
            $page = app_validate_positive_int($input['page'] ?? 1);
            if ($p === null || $page === null || $page > 41) { return api_validation_error('Invalid Traffic provider or page.'); }
            $meta = null;
            if ($p['kind'] === 'link_only') {
                $rows = [];
                foreach ($p['fixed_routes'] as $id=>$label) { $rows[] = ['provider_id'=>$p['id'],'agency_id'=>$p['fixed_agency_id'],'route_id'=>$id,'agency_name'=>$p['name'],'label'=>$label]; }
            } else {
                [$catalog,$meta] = api_traffic_catalog($p['id'],$cache,$clock);
                if ($catalog === null) { return api_error('traffic_catalog_unavailable','Traffic route catalog is unavailable.',503); }
                $rows = $catalog->routes();
            }
            $result = []; $total = 0;
            foreach ($rows as $row) { if ($total >= ($page-1)*100 && count($result)<100) { $result[] = $row; } $total++; }
            return api_success(['provider'=>api_traffic_provider_public($p),'routes'=>$result,'page'=>$page,'total'=>$total,'has_more'=>$total>$page*100,'cache'=>$meta]);
        }
        if (!in_array($action,['widget.traffic.create','widget.traffic.update','widget.traffic.delete','widget.traffic.get','traffic.status'],true)) {
            return api_error('unknown_action','Unknown API action.',400);
        }
        $create = $action === 'widget.traffic.create';
        $id = $create ? null : api_positive_int($input,'widget_id');
        if (!$create && $id === null) { return api_validation_error('widget_id must be a positive integer.'); }
        $row = $create ? null : information_widget_owned_record($owner,$id,'traffic');
        if (!$create && $row === null) { return api_error('not_found','Traffic Widget was not found.',404); }
        if ($action === 'widget.traffic.delete') {
            return traffic_widget_delete($owner,$id) ? api_success(['widget_id'=>$id]) : api_error('not_found','Traffic Widget was not found.',404);
        }
        if ($action === 'widget.traffic.get' || $action === 'traffic.status') {
            $config = traffic_widget_normalize_config(dashboard_widget_decode_config($row['widget_config'] ?? null));
            if ($config === null) { return api_error('traffic_config_invalid','Traffic Widget settings are invalid.',409); }
            if ($action === 'widget.traffic.get') {
                return api_success(['widget_id'=>$id,'config'=>$config,'widget_location'=>(int)$row['widget_location'],
                    'widget_width'=>(int)$row['widget_width'],'widget_height'=>(int)$row['widget_height'],'widget_style'=>$row['widget_style']]);
            }
            if (dashboard_widget_validate_boolean($input['force'] ?? false) === null) { return api_validation_error('Invalid refresh request.'); }
            // Force never bypasses the shared cache or retry gate. Stored selection only.
            $includeVoice = dashboard_widget_validate_boolean($input['include_voice'] ?? false);
            if ($includeVoice === null) { return api_validation_error('Invalid voice request.'); }
            $data = api_traffic_status_data($config['routes'],$cache,$clock,$railCandidateTest);
            if ($includeVoice) {
                require_once dirname(__DIR__).'/traffic_voice.php';
                $data['voice'] = traffic_voice_snapshot($data);
            }
            return api_success(['widget_id'=>$id]+$data);
        }
        $style = app_normalize_content_style($input['widget_style'] ?? null);
        $width = dashboard_widget_validate_width($input['widget_width'] ?? null);
        $height = dashboard_widget_validate_height($input['widget_height'] ?? null);
        $location = $create ? dashboard_widget_validate_location($input['widget_location'] ?? null) : 0;
        $config = traffic_widget_normalize_config(dashboard_widget_decode_config($input['traffic_config'] ?? null));
        if ($style === null || $width === null || $height === null || $location === null || $config === null) { return api_validation_error('Traffic Widget settings are invalid.'); }
        // An unchanged, previously validated selection needs no new upstream catalog read.
        // Registry validation is still required; new/changed routes use the full validation path.
        $previous = $create ? null : traffic_widget_normalize_config(dashboard_widget_decode_config($row['widget_config'] ?? null));
        $sameRoutes = $previous !== null && $previous['routes'] === $config['routes'];
        $valid = $sameRoutes
            ? (traffic_widget_providers_valid($config['routes']) ? 'ok' : 'invalid')
            : api_traffic_validate_routes($config['routes'],$cache,$clock);
        if ($valid === 'invalid') { return api_validation_error('Traffic route selection is invalid.'); }
        if ($valid !== 'ok') { return api_error('traffic_catalog_unavailable','Traffic route catalog is unavailable.',503); }
        if ($create) {
            $id = traffic_widget_create($owner,$location,$style,$width,$config,$height);
            return api_success(['widget_id'=>$id,'config'=>$config],201);
        }
        if (!traffic_widget_update($owner,$id,$style,$width,$config,$height)) { return api_error('not_found','Traffic Widget was not found.',404); }
        return api_success(['widget_id'=>$id,'config'=>$config]);
    } catch (RuntimeException | InvalidArgumentException | JsonException) {
        return api_error('traffic_unavailable','Traffic information is unavailable.',503);
    }
}
