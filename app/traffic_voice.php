<?php

declare(strict_types=1);

require_once __DIR__.'/traffic_rail_status.php';

// Internal projection of the owner-scoped status response. No I/O or speech engine.
function traffic_voice_text(mixed $value, int $limit): string
{
    if (!is_string($value) || !preg_match('//u', $value)) { return ''; }
    $text = trim(preg_replace('/[\p{C}\s]+/u', ' ', $value) ?? '');
    preg_match('/\A.{0,'.$limit.'}/us', $text, $match);
    $short = $match[0] ?? '';
    return $short === $text ? $short : $short.'…';
}

function traffic_voice_source(array $provider, string $kind, int $now, int $limit): array
{
    $source = $provider['sources'][$kind] ?? [];
    $state = $source['state'] ?? 'no_data';
    $stamp = $source['observed_at'] ?? null;
    $validUntil = null;
    if ($state === 'fresh') {
        if (!is_int($stamp) || $stamp < 1 || $stamp > $now) { $state = 'invalid_data'; }
        elseif ($now - $stamp > $limit) { $state = 'stale'; }
        else { $validUntil = $stamp + $limit + 1; }
    }
    return ['state'=>$state,'observed_at'=>is_int($stamp) && $stamp > 0 ? $stamp : null,
        'valid_until'=>$validUntil,'cache_state'=>$provider['cache'][$kind]['state'] ?? null];
}

/** valid_until is exclusive, an upper bound for rechecking, never a guarantee of service. */
function traffic_voice_snapshot(array $snapshot): array
{
    $now = traffic_trip_time($snapshot['evaluated_at']);
    $providers = [];
    foreach ($snapshot['providers'] as $p) { $providers[$p['provider_id']] = $p; }
    $rows = []; $sentences = []; $deadline = null;
    foreach (array_slice($snapshot['routes'], 0, TRAFFIC_WIDGET_MAX_ROUTES) as $r) {
        $id = $r['provider_id']; $p = $providers[$id] ?? [];
        $registry = traffic_provider($id);
        $name = traffic_voice_text($registry['name'] ?? $id, 80);
        $agency = traffic_voice_text($r['agency_name'] ?? $name, 80);
        $label = traffic_voice_text($r['label'] ?? $r['route_id'], 96);
        $rail = in_array($id,['jr_west','hiroden_tram'],true) && isset($p['sources']['rail_status'])
            && $r['data_status'] !== 'not_provided';
        $sources = $rail ? ['rail_status'=>traffic_voice_source($p,'rail_status',$now,TRAFFIC_RAIL_FRESH_SECONDS)] : [
            'trip_updates'=>traffic_voice_source($p,'trip_updates',$now,TRAFFIC_TRIP_FRESH_SECONDS),
            'alerts'=>traffic_voice_source($p,'alerts',$now,TRAFFIC_ALERT_FRESH_SECONDS),
        ];
        $expired = false; $until = null; $observed = null;
        foreach ($sources as $kind=>$s) {
            if (($p['sources'][$kind]['state'] ?? null) === 'fresh' && $s['state'] !== 'fresh') { $expired = true; }
            if ($s['valid_until'] !== null) {
                $until = min($until ?? PHP_INT_MAX, $s['valid_until']);
                $observed = min($observed ?? PHP_INT_MAX, $s['observed_at']);
            }
        }
        $dataStatus = $r['data_status'];
        if ($expired && in_array($dataStatus,['fresh','partial'],true)) { $dataStatus = 'stale'; }
        $usable = !$expired && $until !== null && in_array($dataStatus,['fresh','partial'],true);
        $status = $usable ? $r['status'] : 'unknown';
        $completeFresh = $rail ? $sources['rail_status']['state'] === 'fresh'
            : ($sources['trip_updates']['state'] === 'fresh' && $sources['alerts']['state'] === 'fresh');
        if ($status === 'no_abnormal_reports' && ($dataStatus !== 'fresh' || !$completeFresh)) { $status = 'unknown'; }
        $delay = $r['max_delay_seconds'] ?? null;
        $minutes = $usable && !$rail && $sources['trip_updates']['state'] === 'fresh' && is_int($delay) && $delay > 0 && $delay <= 2147483647 ? intdiv($delay+59,60) : null;
        $noticeList = $usable && !$rail && $sources['alerts']['state'] === 'fresh' ? ($r['notices'] ?? []) : [];
        $noticeCount = count($noticeList);
        $notices = [];
        foreach (array_slice($noticeList,0,2) as $notice) {
            $notices[] = ['classification'=>$notice['classification'],'scope'=>$notice['scope'],'impact_active'=>$notice['impact_active'],
                'header'=>traffic_voice_text($notice['header']['text'] ?? '',80),
                'description'=>traffic_voice_text($notice['description']['text'] ?? '',240)];
        }
        $truncated = $usable && !$rail && $sources['alerts']['state'] === 'fresh' && ($noticeCount > count($notices) || ($r['notices_truncated'] ?? false));
        $message = match ($status) {
            'suspended'=>'運転見合わせの情報があります。', 'partial_cancellation'=>'一部運休の情報があります。',
            'reduced_service'=>'減便の情報があります。', 'cancellation_reported'=>'個別便の運休報告があります。',
            'delayed'=>'遅延が報告されています。', 'modified_service'=>'運行変更の情報があります。',
            'change_reported'=>'停車省略などの報告があります。', 'notice'=>'お知らせがあります。',
            'no_abnormal_reports'=>'取得範囲内に異常報告はありません。平常運行の保証ではありません。',
            default=>'運行状態は確認できません。',
        };
        if ($minutes !== null) { $message .= '最大遅延は'.$minutes.'分です。'; }
        if ($noticeCount > 0) { $message .= '取得したお知らせは'.$noticeCount.'件です。詳細をご確認ください。'; }
        if ($truncated) { $message .= '一部のお知らせは省略されています。'; }
        $message .= match ($dataStatus) {
            'partial'=>'一部の情報のみです。', 'stale','expired'=>'情報の鮮度が切れています。',
            'error','catalog_unavailable'=>'情報の取得または検証に失敗しました。',
            'catalog_out_of_date'=>'路線情報の期限が切れています。', 'route_unavailable'=>'登録路線を照合できません。',
            'not_provided'=>'自動運行情報の提供対象外です。公式情報をご確認ください。',
            'no_data'=>'運行情報がありません。', default=>'',
        };
        $refreshFailed = false;
        foreach ($rail ? ['rail_master','rail_status'] : ['static','trip_updates','alerts'] as $kind) {
            if (in_array($p['cache'][$kind]['state'] ?? null,['refresh_failed','backoff','cache_error'],true)) { $refreshFailed = true; }
        }
        if ($refreshFailed) { $message .= '情報の更新に失敗したか、再取得が制限されています。'; }
        $sentence = ($agency !== $name ? $name.'、'.$agency : $name).'、'.$label.'。'.$message;
        $rows[] = ['provider_id'=>$id,'agency_id'=>$r['agency_id'],'route_id'=>$r['route_id'],
            'provider_name'=>$name,'agency_name'=>$agency,'route_name'=>$label,'status'=>$status,'data_status'=>$dataStatus,
            'max_delay_minutes'=>$minutes,'observed_at'=>$usable ? $observed : null,'valid_until'=>$usable ? $until : null,
            'sources'=>$sources,'refresh_failed_or_limited'=>$refreshFailed,'notice_count'=>$noticeCount,
            'notices'=>$notices,'notices_truncated'=>$truncated,'text'=>$sentence];
        $sentences[] = $sentence;
        if ($usable) { $deadline = min($deadline ?? PHP_INT_MAX,$until); }
    }
    $time = (new DateTimeImmutable('@'.$now))->setTimezone(new DateTimeZone('Asia/Tokyo'))->format('n月j日 H時i分');
    return ['schema'=>1,'locale'=>'ja-JP','timezone'=>'Asia/Tokyo','evaluated_at'=>$now,'valid_until'=>$deadline,
        'routes'=>$rows,'summary'=>$time.'時点の交通情報です。'.count($rows).'路線。'.implode('',$sentences).'最新の情報をご確認ください。'];
}
