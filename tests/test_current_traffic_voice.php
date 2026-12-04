<?php

declare(strict_types=1);

require_once dirname(__DIR__).'/app/traffic_status.php';
require_once dirname(__DIR__).'/app/traffic_voice.php';

function voice_check(bool $ok, string $label): void {
    if (!$ok) { throw new RuntimeException('FAIL: '.$label); }
    echo 'PASS: '.$label."\n";
}
$now = 1796374102;
$fresh = ['state'=>'fresh','observed_at'=>$now,'parse_complete'=>true];
$provider = ['provider_id'=>'hiroden','sources'=>['trip_updates'=>$fresh,'alerts'=>$fresh],'cache'=>[]];
$route = ['provider_id'=>'hiroden','agency_id'=>'001','route_id'=>'001','agency_name'=>'広島電鉄','label'=>'試験路線',
    'status'=>'delayed','data_status'=>'partial','max_delay_seconds'=>61,'notices'=>[]];
$rail = ['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure','label'=>'呉線','status'=>'unknown','data_status'=>'not_provided','notices'=>[]];
$snapshot = ['evaluated_at'=>$now,'providers'=>[$provider],'routes'=>[$route,$rail]];
$v = traffic_voice_snapshot($snapshot);
voice_check($v['schema']===1 && $v['locale']==='ja-JP' && $v['timezone']==='Asia/Tokyo','voice schema and locale');
voice_check($v['routes'][0]['max_delay_minutes']===2 && str_contains($v['summary'],'最大遅延は2分'),'positive delay rounded up');
voice_check($v['routes'][0]['provider_name']==='広島電鉄バス' && $v['routes'][0]['agency_name']==='広島電鉄','provider and agency names distinct');
voice_check($v['routes'][1]['status']==='unknown' && str_contains($v['routes'][1]['text'],'公式情報'),'link-only never normal');
voice_check($v['valid_until']===$now+91 && str_contains($v['summary'],'12月4日 17時48分'),'exclusive freshness deadline and JST');
$old = $snapshot; $old['evaluated_at'] += 91;
$v = traffic_voice_snapshot($old);
voice_check($v['routes'][0]['status']==='unknown' && $v['routes'][0]['max_delay_minutes']===null && $v['valid_until']===null,'later provider processing cannot extend old evidence');
$old['evaluated_at'] = $now+90;
voice_check(traffic_voice_snapshot($old)['routes'][0]['max_delay_minutes']===2,'90 seconds inclusive');
$s = $snapshot; $s['providers'][0]['sources']['trip_updates']['state']='stale'; $s['routes'][0]['status']='notice'; $s['routes'][0]['max_delay_seconds']=null;
$n = ['classification'=>'no_service','scope'=>'trip','impact_active'=>null,'header'=>['text'=>'<script>test</script>'],'description'=>['text'=>str_repeat('あ',300)]];
$s['routes'][0]['notices']=array_fill(0,8,$n); $s['routes'][0]['notices_truncated']=true;
$v=traffic_voice_snapshot($s);
voice_check($v['routes'][0]['status']==='notice' && $v['valid_until']===$now+601,'fresh alerts without fresh trip data');
voice_check(count($v['routes'][0]['notices'])===2 && $v['routes'][0]['notice_count']===8 && $v['routes'][0]['notices_truncated'],'bounded notices and truncation');
voice_check(!str_contains($v['summary'],'<script>') && $v['routes'][0]['notices'][0]['header']==='<script>test</script>' && str_ends_with($v['routes'][0]['notices'][0]['description'],'…'),'external notice plain text separate from narration');
voice_check($v['routes'][0]['notices'][0]['scope']==='trip' && $v['routes'][0]['notices'][0]['impact_active']===null,'no suspension inferred from text');
$s['providers'][0]['cache']['trip_updates']['state']='refresh_failed';
voice_check(traffic_voice_snapshot($s)['routes'][0]['refresh_failed_or_limited'],'refresh failure separate from fresh alerts');
$s['evaluated_at']=$now+601;
voice_check(traffic_voice_snapshot($s)['routes'][0]['notices']===[],'expired alert text omitted');
$s=$snapshot; $s['routes'][0]['status']='no_abnormal_reports'; $s['routes'][0]['data_status']='fresh'; $s['routes'][0]['max_delay_seconds']=0;
voice_check(str_contains(traffic_voice_snapshot($s)['summary'],'平常運行の保証ではありません'),'normality disclaimer');
$s['providers'][0]['sources']['alerts']['state']='fetch_failed';
voice_check(traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','no abnormal reports requires both fresh sources');
$s=$snapshot; $s['routes'][0]['data_status']='catalog_unavailable';
voice_check(str_contains(traffic_voice_snapshot($s)['routes'][0]['text'],'取得または検証に失敗'),'catalog failure spoken');
$s=$snapshot; $s['routes']=array_fill(0,10,$route+['unused'=>'ignored']);
foreach ($s['routes'] as &$r) { $r['label']=str_repeat('路',500); $r['agency_name']=str_repeat('事',500); $r['notices']=array_fill(0,8,$n); } unset($r);
$v=traffic_voice_snapshot($s); $json=json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT);
voice_check(count($v['routes'])===10 && strlen($json)<65536,'ten-route bounded voice JSON');
echo 'PASS: Traffic voice snapshot, bounded plain text and freshness contract'."\n";
