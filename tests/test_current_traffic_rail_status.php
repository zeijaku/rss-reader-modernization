<?php

declare(strict_types=1);

require dirname(__DIR__).'/app/traffic_rail_status.php';
require dirname(__DIR__).'/app/traffic_voice.php';

function rail_status_check(bool $ok,string $name): void {
    if (!$ok) { throw new RuntimeException('FAIL: '.$name); }
    echo "PASS: $name\n";
}
$now=1796374102;
$selection=[['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure'],
    ['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'geibi']];
$entry=['state'=>'hit','cached_at'=>$now,'body'=>'{"lines":{"a":{"status":"遅延"}}}'];
$master='{"lines":{"a":{"name":"呉線"}}}';
$s=traffic_rail_candidate_snapshot('jr_west',$selection,$entry,$now,$master);
rail_status_check($s['routes'][0]['status']==='unknown' && $s['providers'][0]['sources']['rail_status']['state']==='missing_timestamp'
    && !str_contains(json_encode($s,JSON_THROW_ON_ERROR),'body'),'candidate text is not verified evidence; no raw body');
$voice=traffic_voice_snapshot($s);
rail_status_check($voice['routes'][0]['status']==='unknown' && $voice['valid_until']===null,'unverified rail cannot be spoken as current');
$e=['kure'=>['scope_verified'=>true,'signals'=>['delayed','suspended'],'coverage_complete'=>false]];
$s=traffic_rail_status_snapshot('jr_west',$selection,$entry,$now,$now,$e);
rail_status_check($s['routes'][0]['status']==='suspended' && $s['routes'][0]['signals']===['suspended','delayed']
    && $s['routes'][0]['data_status']==='partial' && $s['routes'][1]['status']==='unknown','synthetic verified evidence priority and route isolation');
$v=traffic_voice_snapshot($s);
rail_status_check($v['routes'][0]['status']==='suspended' && $v['valid_until']===$now+901
    && str_contains($v['summary'],'運転見合わせ') && $v['routes'][0]['max_delay_minutes']===null,'rail voice structured evidence and deadline');
$s['evaluated_at']=$now+901;
rail_status_check(traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','rail voice expiry independent of cache');
foreach ([900=>'fresh',901=>'stale',3600=>'stale',3601=>'expired',-1=>'future_timestamp'] as $age=>$expected) {
    $s=traffic_rail_status_snapshot('jr_west',$selection,$entry,$now,$now-$age,$e);
    rail_status_check($s['providers'][0]['sources']['rail_status']['state']===$expected
        && ($s['routes'][0]['status']==='suspended')===($expected==='fresh'),'freshness boundary '.$age);
}
foreach (['refresh_failed','backoff','cache_error'] as $state) {
    $s=traffic_rail_status_snapshot('jr_west',$selection,array_replace($entry,['state'=>$state]),$now,$now,$e);
    $v=traffic_voice_snapshot($s);
    rail_status_check($s['routes'][0]['status']==='unknown' && $v['routes'][0]['refresh_failed_or_limited'],'failure suppresses historical status: '.$state);
}
$normal=['kure'=>['scope_verified'=>true,'signals'=>[],'coverage_complete'=>true]];
$s=traffic_rail_status_snapshot('jr_west',$selection,$entry,$now,$now,$normal);
rail_status_check($s['routes'][0]['status']==='unknown','empty verified signals alone not normal');
$normal['kure']['explicit_no_abnormal_reports']=true;
$s=traffic_rail_status_snapshot('jr_west',$selection,$entry,$now,$now,$normal);
rail_status_check($s['routes'][0]['status']==='no_abnormal_reports' && str_contains(traffic_voice_snapshot($s)['summary'],'平常運行の保証ではありません'),'explicit complete no-abnormal evidence only');
$normal['kure']['scope_verified']=false;
rail_status_check(traffic_rail_status_snapshot('jr_west',$selection,$entry,$now,$now,$normal)['routes'][0]['status']==='unknown','ambiguous scope never normal');
$tram=[['provider_id'=>'hiroden_tram','agency_id'=>'hiroden_tram','route_id'=>'city']];
$h=['state'=>'refreshed','cached_at'=>$now,'body'=>'<table><tr><th>遅延電車運行案内</th></tr><tr><th>路線番号</th><td>2</td></tr></table>'];
$s=traffic_rail_candidate_snapshot('hiroden_tram',$tram,$h,$now);
rail_status_check($s['routes'][0]['status']==='unknown' && traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','tram bulletin does not prove scope or current status');
$bad=$selection; $bad[0]['agency_id']='other';
try { traffic_rail_status_snapshot('jr_west',$bad,$entry,$now); throw new LogicException('bad route accepted'); }
catch (InvalidArgumentException) { rail_status_check(true,'cross-agency selection denied'); }
echo "PASS: rail status and voice projection (synthetic only)\n";
