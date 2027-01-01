<?php

declare(strict_types=1);

require dirname(__DIR__).'/app/traffic_rail_status.php';
require dirname(__DIR__).'/app/traffic_voice.php';

function rail_status_check(bool $ok,string $name): void {
    if (!$ok) { throw new RuntimeException('FAIL: '.$name); }
    echo "PASS: $name\n";
}
$now=(new DateTimeImmutable('2026-12-06 19:00:00+09:00'))->getTimestamp();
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
$m='{"lines":{"kure":{"name":"呉線","range":"三原～広島"}}}';
$b='{"lines":{"kure":{"status":"一部列車運休","section":{"from":"A","to":"B"}}}}';
$actualShape=['state'=>'refreshed','cached_at'=>$now,'body'=>$b];
$s=traffic_rail_candidate_snapshot('jr_west',$selection,$actualShape,$now,$m);
rail_status_check(($s['routes'][0]['rail_report']['status']??null)==='partial_cancellation'
    && $s['routes'][0]['rail_report']['current_verified']===false && $s['routes'][0]['status']==='unknown'
    && !isset($s['routes'][1]['rail_report']),'published JR report is separate from current service and route scoped');
rail_status_check(traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','published report cannot become current voice status');
foreach (['refresh_failed','backoff','busy','cache_error'] as $state) {
    $s=traffic_rail_candidate_snapshot('jr_west',$selection,array_replace($actualShape,['state'=>$state]),$now,$m);
    rail_status_check(!isset($s['routes'][0]['rail_report']),'no publication on cache failure or contention '.$state);
}
rail_status_check(!isset(traffic_rail_candidate_snapshot('jr_west',$selection,$actualShape,$now+901,$m)['routes'][0]['rail_report']),'retrieval age expiry suppresses publication');
$h=['state'=>'hit','cached_at'=>$now,'body'=>'<table><tr><th>2026/12/4 8:00 更新 遅延電車運行案内</th></tr><tr><td>路線番号</td><td>2 3</td></tr><tr><td>区間</td><td>全区間</td></tr></table>'];
$s=traffic_rail_candidate_snapshot('hiroden_tram',$tram,$h,$now);
rail_status_check(($s['routes'][0]['rail_report']['status']??null)==='delayed'
    && $s['routes'][0]['rail_report']['bulletin_updated_at']<$now-86400 && $s['routes'][0]['status']==='unknown',
    'old bulletin remains publication, never current delay');
foreach (['終日運転取り止め'=>'cancellation_reported','一部列車遅延'=>'delayed','運転見合わせ'=>'suspended'] as $label=>$expected) {
    $body=json_encode(['lines'=>['kure'=>['status'=>$label,'section'=>['from'=>'A','to'=>'B']]]],JSON_THROW_ON_ERROR);
    $s=traffic_rail_candidate_snapshot('jr_west',$selection,array_replace($actualShape,['body'=>$body]),$now,$m);
    rail_status_check(($s['routes'][0]['rail_report']['status']??null)===$expected
        && $s['routes'][0]['status']==='unknown' && !isset($s['routes'][1]['rail_report'])
        && traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','publication only for '.$label);
}
$s=traffic_rail_candidate_snapshot('jr_west',$selection,array_replace($actualShape,['body'=>'{"lines":{},"express":{}}']),$now,$m);
rail_status_check(($s['routes'][0]['rail_report']['status']??null)==='not_listed'
    && $s['routes'][0]['status']==='unknown' && !isset($s['routes'][1]['rail_report'])
    && traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','absent publication replaces old positive report but never establishes normal operation');
foreach (['refresh_failed','backoff','busy','cache_error'] as $state) {
    $s=traffic_rail_candidate_snapshot('jr_west',$selection,array_replace($actualShape,['state'=>$state,'body'=>'{"lines":{},"express":{}}']),$now,$m);
    rail_status_check(!isset($s['routes'][0]['rail_report']),'failed/limited acquisition is not absence '.$state);
}
$part=array_replace($h,['body'=>str_replace('全区間','広電西広島～広電宮島口',$h['body'])]);
$both=[['provider_id'=>'hiroden_tram','agency_id'=>'hiroden_tram','route_id'=>'city'],
    ['provider_id'=>'hiroden_tram','agency_id'=>'hiroden_tram','route_id'=>'miyajima']];
// The existing fixture lists systems 2 and 3. This particular section is
// valid only for system 2, so do not assign it until the system is explicit.
$s=traffic_rail_candidate_snapshot('hiroden_tram',$both,$part,$now);
rail_status_check(!isset($s['routes'][0]['rail_report']) && !isset($s['routes'][1]['rail_report']),'inconsistent mixed systems reject partial scope');
$part['body']=str_replace('2 3','2',$part['body']);
$s=traffic_rail_candidate_snapshot('hiroden_tram',$both,$part,$now);
rail_status_check(!isset($s['routes'][0]['rail_report'])
    && ($s['routes'][1]['rail_report']['scope']??null)==='section'
    && $s['routes'][1]['rail_report']['status']==='delayed'
    && $s['routes'][1]['status']==='unknown','partial publication projects only verified physical line');
foreach (['運転再開','遅延解消','運行再開'] as $label) {
    $body=json_encode(['lines'=>['kure'=>['status'=>$label,'section'=>['from'=>'A','to'=>'B']]]],JSON_THROW_ON_ERROR);
    $s=traffic_rail_candidate_snapshot('jr_west',$selection,array_replace($actualShape,['body'=>$body]),$now,$m);
    rail_status_check(($s['routes'][0]['rail_report']['status']??null)==='recovery_reported'
        && $s['routes'][0]['status']==='unknown'
        && traffic_voice_snapshot($s)['routes'][0]['status']==='unknown','explicit recovery label remains publication only '.$label);
}
$clear=['state'=>'hit','cached_at'=>$now,'body'=>'<p class="unkou-normal">2026/12/6 18:00<br>現在お知らせする情報はありません。</p>'];
$s=traffic_rail_candidate_snapshot('hiroden_tram',$both,$clear,$now+900);
$v=traffic_voice_snapshot($s);
foreach ($s['routes'] as $index=>$row) {
    rail_status_check($row['rail_report']===['status'=>'not_listed','retrieved_at'=>$now,
        'bulletin_updated_at'=>$now-3600,'current_verified'=>false,'scope'=>'all_trams']
        && $row['status']==='unknown' && $v['routes'][$index]['status']==='unknown',
        'explicit no-notice is publication only '.$row['route_id']);
}
foreach (['refresh_failed'=>'fetch','backoff'=>'parse'] as $state=>$kind) {
    $failed=array_replace($clear,['state'=>$state,'failure_kind'=>$kind,'retry_at'=>$now+900]);
    $s=traffic_rail_candidate_snapshot('hiroden_tram',$both,$failed,$now);
    rail_status_check(array_column($s['routes'],'rail_report')===[] && $s['providers'][0]['sources']['rail_status']['failure_kind']===$kind
        && $s['providers'][0]['cache']['rail_status']['retry_at']===$now+900,'failure reason without historical clearance '.$state);
}
$s=traffic_rail_candidate_snapshot('hiroden_tram',$both,$clear,$now+901);
rail_status_check(array_column($s['routes'],'rail_report')===[],'no clearance after retrieval expiry');
$mixed=array_replace($clear,['body'=>$clear['body'].$part['body']]);
$s=traffic_rail_candidate_snapshot('hiroden_tram',$both,$mixed,$now);
rail_status_check(!isset($s['routes'][0]['rail_report']) && $s['routes'][1]['rail_report']['status']==='delayed',
    'section delay wins and cannot clear the other route');
$bus='<table><tr><th>遅延バス運行案内</th></tr><tr><td>路線番号</td><td>2</td></tr></table>';
traffic_rail_validate_candidate_body('html',$bus);
$s=traffic_rail_candidate_snapshot('hiroden_tram',$both,array_replace($clear,['body'=>$bus]),$now);
rail_status_check(array_column($s['routes'],'rail_report')===[],'isolated bus heading leaves both tram routes unknown');
$busPage = require __DIR__.'/fixtures/traffic_hiroden_bus.php';
$busEntry = array_replace($clear,['body'=>$busPage]);
$s = traffic_rail_candidate_snapshot('hiroden_tram',$both,$busEntry,$now);
$v = traffic_voice_snapshot($s);
foreach ($s['routes'] as $i=>$row) {
    rail_status_check($row['rail_report']===['status'=>'not_listed','retrieved_at'=>$now,
        'bulletin_updated_at'=>$now-57*60,'current_verified'=>false,'scope'=>'all_trams','basis'=>'bus_only']
        && $row['status']==='unknown' && $v['routes'][$i]['status']==='unknown',
        'verified bus-only publication stays distinct from current service '.$row['route_id']);
}
foreach (['backoff','refresh_failed','cache_error','busy'] as $state) {
    $s = traffic_rail_candidate_snapshot('hiroden_tram',$both,array_replace($busEntry,['state'=>$state]),$now);
    rail_status_check(!array_column($s['routes'],'rail_report'),'bus-only history suppressed during '.$state);
}
$s = traffic_rail_candidate_snapshot('hiroden_tram',$both,$busEntry,$now+901);
rail_status_check(!array_column($s['routes'],'rail_report'),'bus-only history expires');
$busEntry['body'] = str_replace('<!-- DENSHA LIST ENDED -->',$part['body'].'<!-- DENSHA LIST ENDED -->',$busPage);
$s = traffic_rail_candidate_snapshot('hiroden_tram',$both,$busEntry,$now);
rail_status_check(!isset($s['routes'][0]['rail_report']) && $s['routes'][1]['rail_report']['status']==='delayed',
    'bus notices never suppress an explicit tram delay or clear another route');
echo "PASS: rail status and voice projection (synthetic only)\n";
