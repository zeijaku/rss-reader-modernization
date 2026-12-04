<?php

declare(strict_types=1);

require __DIR__ . '/test_current_traffic_rt.php';
require __DIR__ . '/test_current_traffic_gtfs.php';
require dirname(__DIR__) . '/app/traffic_trip_update.php';

$ts = (new DateTimeImmutable('2026-12-03 12:00:00',new DateTimeZone('Asia/Tokyo')))->getTimestamp();
$hdr = rt_bytes(1,rt_bytes(1,'1.0').rt_int(3,$ts));
$desc = rt_bytes(1,'001').rt_bytes(5,'001');
function trip_stop_fixture(int $seq, int $delay, ?int $time): string {
    $event = rt_int(1,$delay) . ($time === null ? '' : rt_int(2,$time));
    return rt_bytes(2,rt_int(1,$seq).rt_bytes(2,$event));
}
function trip_entity_fixture(string $id,string $descriptor,string $stops): string {
    return rt_bytes(2,rt_bytes(1,$id).rt_bytes(3,rt_bytes(1,$descriptor).$stops));
}
$stops = trip_stop_fixture(1,3600,$ts-1).trip_stop_fixture(2,1800,null)
    .trip_stop_fixture(3,120,$ts+30).trip_stop_fixture(4,9000,$ts+86401)
    .rt_bytes(2,rt_int(1,5).rt_int(5,1)).rt_bytes(2,rt_int(1,6).rt_int(5,2));
$feed = $hdr.trip_entity_fixture('e1',$desc,$stops);
$res = traffic_trip_aggregate($feed,$catalog);
$route = $res['routes'][0];
rt_check($route['max_delay_seconds'] === 120 && $route['delayed_trips'] === 1
    && $res['stats']['past_events'] === 1 && $res['stats']['unknown_time_events'] === 1
    && $res['stats']['outside_horizon_events'] === 1 && $res['stats']['future_events'] === 1,
    'future time only; no past/untimed/far future delay');
rt_check($route['ambiguous_service_date_trips'] === 1 && $route['skipped_stop_reports'] === 1
    && $route['no_data_stops'] === 1, 'ambiguous service and stop reports separate');
$later = traffic_trip_aggregate($feed,$catalog,$ts+31);
rt_check($later['routes'][0]['max_delay_seconds'] === null && $later['stats']['future_events'] === 0
    && $later['stats']['past_events'] === 2 && $later['stats']['outside_horizon_events'] === 1,
    'explicit evaluation cutoff; fixed feed horizon');
$boundary = $hdr.trip_entity_fixture('boundary',$desc,trip_stop_fixture(1,60,$ts)
    .trip_stop_fixture(2,90,$ts+86400).trip_stop_fixture(3,9999,$ts+86401));
$atStart = traffic_trip_aggregate($boundary,$catalog,$ts-1);
rt_check($atStart['stats']['future_events'] === 2 && $atStart['routes'][0]['max_delay_seconds'] === 90
    && $atStart['stats']['outside_horizon_events'] === 1,'inclusive feed bounds; earlier evaluation clamped');
$atEnd = traffic_trip_aggregate($boundary,$catalog,$ts+86400);
rt_check($atEnd['stats']['future_events'] === 1 && $atEnd['routes'][0]['max_delay_seconds'] === 90
    && $atEnd['stats']['outside_horizon_events'] === 1,'inclusive fixed horizon');
$afterEnd = traffic_trip_aggregate($boundary,$catalog,$ts+86402);
rt_check($afterEnd['stats']['future_events'] === 0 && $afterEnd['routes'][0]['max_delay_seconds'] === null
    && $afterEnd['stats']['past_events'] === 2 && $afterEnd['stats']['outside_horizon_events'] === 1,
    'expired window; out-of-horizon remains excluded');
$cancel = $desc.rt_int(4,3).rt_bytes(3,'20261203');
$res = traffic_trip_aggregate($hdr.trip_entity_fixture('e2',$cancel,$stops),$catalog);
rt_check($res['routes'][0]['cancellation_reports'] === 1 && $res['routes'][0]['dated_cancellation_reports'] === 1
    && $res['routes'][0]['max_delay_seconds'] === null,'cancellation precedence, not route suspension');
$res = traffic_trip_aggregate($hdr.trip_entity_fixture('e3',rt_bytes(1,'001').rt_bytes(5,'1'),$stops),$catalog);
rt_check($res['routes'] === [] && $res['stats']['route_mismatches'] === 1,'route mismatch');
$res = traffic_trip_aggregate($hdr.trip_entity_fixture('e4',rt_bytes(1,'missing'),$stops),$catalog);
rt_check($res['routes'] === [] && $res['stats']['unmatched_trips'] === 1,'unknown trip');
$res = traffic_trip_aggregate($hdr.trip_entity_fixture('e5',$desc.rt_bytes(3,'20261204'),$stops),$catalog);
rt_check($res['routes'] === [] && $res['stats']['inactive_or_unknown_service'] === 1,'invalid service date for snapshot');
$res = traffic_trip_aggregate(rt_bytes(1,rt_bytes(1,'1.0')).trip_entity_fixture('e6',$desc,$stops),$catalog);
rt_check($res['routes'] === [] && $res['stats']['missing_feed_timestamp'] === 1,'missing feed timestamp not normal');
rt_reject(fn()=>traffic_trip_aggregate($feed.trip_entity_fixture('e7',$desc,$stops),$catalog),'duplicate trip instances');
rt_reject(fn()=>traffic_trip_aggregate($hdr.trip_entity_fixture('e8',$desc,trip_stop_fixture(2,1,$ts).trip_stop_fixture(1,1,$ts)),$catalog),'unordered stop sequence');
rt_reject(fn()=>traffic_trip_aggregate($hdr.trip_entity_fixture('e9',$desc.rt_bytes(3,'20260230'),$stops),$catalog),'invalid descriptor date');
$neg = rt_bytes(2,rt_int(1,1).rt_bytes(2,"\x08".str_repeat("\xff",9)."\x01".rt_int(2,$ts+1)));
$res = traffic_trip_aggregate($hdr.trip_entity_fixture('e10',$desc,$neg),$catalog);
rt_check($res['routes'][0]['min_delay_seconds'] === -1 && $res['routes'][0]['delayed_trips'] === 0,'negative delay preserved');
echo "PASS: GTFS-RT TripUpdate route evidence\n";
