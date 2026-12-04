<?php

declare(strict_types=1);

require __DIR__ . '/test_current_traffic_rt.php';
require __DIR__ . '/test_current_traffic_gtfs.php';
require dirname(__DIR__) . '/app/traffic_alert.php';

$now = 1796374102;
$header = rt_bytes(1,rt_bytes(1,'1.0').rt_int(3,$now));
function alert_translation(string $text,string $lang): string {
    return rt_bytes(1,rt_bytes(1,$text).($lang === '' ? '' : rt_bytes(2,$lang)));
}
function alert_fixture(string $id,string $selectors,string $periods,int $effect=7,?string $title=null): string {
    $body = $periods.$selectors.rt_int(7,$effect).rt_bytes(10,$title ?? (alert_translation('English','en').alert_translation('お知らせ','ja')))
        .rt_bytes(11,alert_translation('工事による変更','ja'));
    return rt_bytes(2,rt_bytes(1,$id).rt_bytes(5,$body));
}
$period = rt_bytes(1,rt_int(1,$now).rt_int(2,$now+60));
$trip = rt_bytes(5,rt_bytes(4,rt_bytes(1,'001')));
$route = rt_bytes(5,rt_bytes(1,'001').rt_bytes(2,'001'));
$feed = $header.alert_fixture('a',$trip.$trip,$period).alert_fixture('b',$trip,$period);
$r = traffic_alert_aggregate($feed,$catalog);
$n = $r['routes'][0]['notices'][0];
rt_check($r['stats']['active_alerts']===2 && $r['stats']['unique_route_notices']===1 && $r['stats']['duplicate_route_notices']===1
    && $n['scope']==='trip' && $n['affected_trips']===1 && $n['source_count']===2 && $n['header']['text']==='お知らせ'
    && $n['classification']==='other_notice' && $n['impact_active']===null,'alert dedup, exact trip scope, Japanese preference');
rt_check(traffic_alert_aggregate($feed,$catalog,$now+60)['routes']===[],'exclusive end');
rt_check(traffic_alert_aggregate($header.alert_fixture('c',$route,rt_bytes(1,rt_int(1,$now+1))),$catalog)['stats']['inactive_alerts']===1,'future period');
rt_check(traffic_alert_aggregate($header.alert_fixture('d',$route,rt_bytes(1,rt_int(2,$now+1))),$catalog)['stats']['active_alerts']===1,'open start');
$r = traffic_alert_aggregate($header.alert_fixture('e',$route,'',1).alert_fixture('f',$trip,'',1),$catalog);
rt_check(count($r['routes'][0]['notices'])===2 && $r['routes'][0]['notices'][0]['scope']==='route'
    && $r['routes'][0]['notices'][1]['scope']==='trip','no-service scope preserved separately');
$r = traffic_alert_aggregate($header.alert_fixture('g',rt_bytes(5,rt_bytes(1,'001')),'',2),$catalog);
rt_check(count($r['routes'])===1 && $r['routes'][0]['notices'][0]['scope']==='agency','agency scope');
foreach ([rt_bytes(5,rt_bytes(1,'002').rt_bytes(2,'001')),rt_bytes(5,rt_bytes(2,'1').rt_bytes(4,rt_bytes(1,'001')))] as $sel) {
    $r = traffic_alert_aggregate($header.alert_fixture('h',$sel,''),$catalog);
    rt_check($r['routes']===[] && $r['stats']['unmatched_selectors']===1,'selector constraints AND');
}
$r = traffic_alert_aggregate($header.alert_fixture('i',rt_bytes(5,rt_bytes(2,'001').rt_bytes(5,'stop')),''),$catalog);
rt_check($r['routes']===[] && $r['stats']['unsupported_selectors']===1,'unverified stop constraint not widened');
$r = traffic_alert_aggregate($header.alert_fixture('j',$route,rt_bytes(2,rt_int(1,$now)).rt_bytes(3,rt_int(1,$now+10)),1),$catalog);
rt_check($r['routes'][0]['notices'][0]['impact_active']===false,'communication and impact periods separate');
$r = traffic_alert_aggregate(rt_bytes(1,rt_bytes(1,'1.0')).alert_fixture('k',$route,''),$catalog);
rt_check($r['routes']===[] && $r['stats']['unknown_time_alerts']===1,'missing timestamp not active');
rt_reject(fn()=>traffic_alert_aggregate($header.alert_fixture('l',$route,rt_bytes(1,rt_int(1,$now+1).rt_int(2,$now))),$catalog),'invalid range');
rt_reject(fn()=>traffic_alert_aggregate($header.alert_fixture('m',$route,'',7,alert_translation("\xff",'ja')),$catalog),'invalid UTF-8');
rt_reject(fn()=>traffic_alert_aggregate($header.alert_fixture('n',$route,'',7,alert_translation(str_repeat('x',1025),'ja')),$catalog),'bounded title');
rt_reject(fn()=>traffic_alert_aggregate($header.alert_fixture('o',rt_bytes(5,''),''),$catalog),'empty selector');
rt_reject(fn()=>traffic_alert_aggregate($header.alert_fixture('p',str_repeat($route,513),''),$catalog),'bounded selectors');
rt_check(traffic_alert_aggregate($header.alert_fixture('q',$route,'',7,alert_translation('<script>x</script>','ja')),$catalog)['routes'][0]['notices'][0]['header']['text']==='<script>x</script>','untrusted plain text; rendering must escape');
echo "PASS: GTFS-RT alert aggregation\n";
