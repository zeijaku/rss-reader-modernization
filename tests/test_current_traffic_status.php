<?php

declare(strict_types=1);

require __DIR__ . '/test_current_traffic_alert.php';
require dirname(__DIR__) . '/app/traffic_status.php';

$now = (new DateTimeImmutable('2026-12-03 12:00:00',new DateTimeZone('Asia/Tokyo')))->getTimestamp();
function status_header(int $at): string { return rt_bytes(1,rt_bytes(1,'1.0').rt_int(3,$at)); }
function status_trip(int $at, int $delay, ?int $stamp=null, int $rel=0): string {
    $d = rt_bytes(1,'001').rt_bytes(3,'20261203').rt_int(4,$rel).rt_bytes(5,'001');
    $payload = rt_bytes(1,$d);
    if ($rel === 0) { $payload .= rt_bytes(2,rt_int(1,1).rt_bytes(2,rt_int(1,$delay).rt_int(2,$at+3600))); }
    if ($stamp !== null) { $payload .= rt_int(4,$stamp); }
    return status_header($at).rt_bytes(2,rt_bytes(1,'t').rt_bytes(3,$payload));
}
function status_find(array $snapshot, string $id='001'): array {
    foreach ($snapshot['routes'] as $r) { if ($r['route_id'] === $id) { return $r; } }
    throw new RuntimeException('Missing route fixture.');
}
$empty = status_header($now);
$zero = status_trip($now,0);
$delay = status_trip($now,120);
$r = traffic_status_snapshot($catalog,$zero,$empty,$now);
rt_check(status_find($r)['status']==='no_abnormal_reports' && status_find($r)['data_status']==='fresh','explicit zero delay and fresh feeds, not normal');
rt_check(status_find($r,'1')['status']==='unknown' && status_find($r,'1')['data_status']==='no_data','unreported route is unknown');
$uncertain = status_header($now).rt_bytes(2,rt_bytes(1,'t').rt_bytes(3,rt_bytes(1,rt_bytes(1,'001'))
    .rt_bytes(2,rt_int(1,1).rt_bytes(2,rt_int(1,0).rt_int(2,$now+60)))
    .rt_bytes(2,rt_int(1,2).rt_bytes(2,rt_int(1,600)))));
$r = traffic_status_snapshot($catalog,$uncertain,$empty,$now);
rt_check(status_find($r)['status']==='unknown' && status_find($r)['data_status']==='partial','untimed delay prevents no-abnormal assertion');
$r = traffic_status_snapshot($catalog,$empty,$empty,$now);
rt_check(status_find($r)['status']==='unknown','empty feeds are not normal');
foreach ([90=>'fresh',91=>'stale',1800=>'stale',1801=>'expired'] as $age=>$state) {
    $r = traffic_status_snapshot($catalog,$delay,$empty,$now+$age);
    rt_check($r['sources']['trip_updates']['state']===$state && (status_find($r)['status']==='delayed')===($state==='fresh'),'trip freshness '.$age);
}
foreach ([600=>'fresh',601=>'stale',1800=>'stale',1801=>'expired'] as $age=>$state) {
    $r = traffic_status_snapshot($catalog,null,$empty,$now+$age);
    rt_check($r['sources']['alerts']['state']===$state,'alert freshness '.$age);
}
$r = traffic_status_snapshot($catalog,$delay,null,$now,false,true);
rt_check(status_find($r)['status']==='delayed' && status_find($r)['data_status']==='partial' && $r['sources']['alerts']['state']==='fetch_failed','positive evidence survives other feed failure');
$r = traffic_status_snapshot($catalog,$zero,null,$now);
rt_check(status_find($r)['status']==='unknown' && status_find($r)['data_status']==='partial','partial zero evidence not normal');
$r = traffic_status_snapshot($catalog,$delay,$empty,$now-1);
rt_check($r['sources']['trip_updates']['state']==='future_timestamp' && status_find($r)['status']==='unknown','future header denied');
$r = traffic_status_snapshot($catalog,rt_bytes(1,rt_bytes(1,'1.0')),$empty,$now);
rt_check($r['sources']['trip_updates']['state']==='missing_timestamp','missing header timestamp');
$r = traffic_status_snapshot($catalog,"\xff",$empty,$now);
rt_check($r['sources']['trip_updates']['state']==='invalid_data' && status_find($r)['status']==='unknown','malformed feed fail closed');
foreach ([$now-91,$now+1] as $stamp) {
    $r = traffic_status_snapshot($catalog,status_trip($now,120,$stamp),$empty,$now);
    rt_check(status_find($r)['status']==='unknown' && !$r['sources']['trip_updates']['parse_complete'],'stale/future individual update excluded');
}
$r = traffic_status_snapshot($catalog,status_trip($now,120,$now-90),$empty,$now);
rt_check(status_find($r)['status']==='delayed','individual timestamp boundary');
$routeSelector = rt_bytes(5,rt_bytes(2,'001'));
$tripSelector = rt_bytes(5,rt_bytes(4,rt_bytes(1,'001')));
$impact = rt_bytes(3,rt_int(1,$now).rt_int(2,$now+30));
$legacy = rt_bytes(1,rt_int(1,$now).rt_int(2,$now+30));
$a = $empty.alert_fixture('a',$routeSelector,$impact,1);
$r = traffic_status_snapshot($catalog,$delay,$a,$now);
rt_check(status_find($r)['status']==='suspended' && in_array('delayed',status_find($r)['signals'],true),'route-wide active suspension wins, delay retained');
$r = traffic_status_snapshot($catalog,$zero,$empty.alert_fixture('b',$tripSelector,$impact,1),$now);
rt_check(status_find($r)['status']==='partial_cancellation','trip scope not route-wide suspension');
$r = traffic_status_snapshot($catalog,$zero,$empty.alert_fixture('c',$routeSelector,$legacy,1),$now);
rt_check(status_find($r)['status']==='notice' && status_find($r)['notices'][0]['classification']==='no_service','legacy visibility not impact proof');
$r = traffic_status_snapshot($catalog,$zero,$a,$now+30);
rt_check(status_find($r)['status']==='no_abnormal_reports' && status_find($r)['notices']===[],'expired alert not live');
$r = traffic_status_snapshot($catalog,status_trip($now,0,null,3),$empty,$now);
rt_check(status_find($r)['status']==='cancellation_reported','dated cancellation not confirmed live suspension');
$r = traffic_status_snapshot($catalog,$zero,$empty.alert_fixture('d',$routeSelector,'',7,alert_translation('運転見合わせ <script>x</script>','ja')),$now);
rt_check(status_find($r)['status']==='notice','text cannot elevate severity; plain text only');
$r = traffic_status_snapshot($catalog,$zero,$empty.alert_fixture('e',rt_bytes(5,rt_bytes(2,'001').rt_bytes(5,'stop')),'',1),$now);
rt_check(status_find($r)['status']==='unknown' && !$r['sources']['alerts']['parse_complete'],'unsupported selector cannot imply no abnormal reports');
$r = traffic_status_snapshot($catalog,null,null,$now+86400*40);
rt_check(!$r['catalog_valid'] && status_find($r)['data_status']==='catalog_out_of_date','expired catalog never live');
$r = traffic_status_link_only(['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure']);
rt_check($r['status']==='unknown' && $r['data_status']==='not_provided' && traffic_status_link_only(['provider_id'=>'jr_west','agency_id'=>'other','route_id'=>'kure'])===null,'link-only scope');
echo "PASS: Traffic status and freshness\n";
