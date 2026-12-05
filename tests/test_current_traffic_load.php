<?php

declare(strict_types=1);

// Reuse real dispatcher, isolated SQLite and fixture helpers; no live upstream.
require __DIR__.'/test_current_traffic_api.php';

$loadFiles = $catalogFiles;
for ($i=2; $i<180; $i++) {
    $loadFiles[1][1] .= "r$i,001,$i,負荷試験路線$i\n";
}
for ($i=2; $i<9700; $i++) {
    $route = 'r'.(2+($i-2)%178);
    $loadFiles[2][1] .= "$route,weekday,t$i\n";
}
$largeZip = gtfs_zip_fixture($loadFiles);
$smallZip = gtfs_zip_fixture($catalogFiles);
$loadNow = (new DateTimeImmutable('2026-12-03 12:00:00',new DateTimeZone('Asia/Tokyo')))->getTimestamp();
$loadDir = sys_get_temp_dir().'/traffic-d18c-'.bin2hex(random_bytes(8));
$loadCounts = [];
$loadFail = false;
$loadDelays = ['hiroden'=>120,'hirobus'=>240,'hirokotsu'=>360];
$loadClock = static function() use (&$loadNow): int { return $loadNow; };
$loadFetch = static function($provider,$kind) use (&$loadCounts,&$loadNow,&$loadFail,$largeZip,$smallZip,$loadDelays): array {
    if (!isset($loadDelays[$provider])) { throw new RuntimeException('Unexpected provider fetch'); }
    $key = "$provider/$kind";
    $loadCounts[$key] = ($loadCounts[$key] ?? 0)+1;
    if ($loadFail && $provider === 'hirobus' && $kind === 'trip_updates') {
        return ['ok'=>false,'status'=>429,'retry_after'=>'300'];
    }
    return ['ok'=>true,'body'=>match($kind) {
        'static'=>$provider==='hiroden'?$largeZip:$smallZip,
        'trip_updates'=>status_trip($loadNow,$loadDelays[$provider]),
        'alerts'=>status_header($loadNow),
    }];
};
$loadCall = static function($action,$owner,$input=[]) use ($loadDir,$loadClock,$loadFetch): array {
    // New cache instance per request, shared private cache directory.
    return api_traffic_dispatch($action,$owner,$input,new TrafficFeedCache($loadDir,$loadClock,$loadFetch),$loadClock);
};
$selection = [];
foreach (array_keys($loadDelays) as $provider) {
    $selection[] = ['provider_id'=>$provider,'agency_id'=>'001','route_id'=>'001'];
    $selection[] = ['provider_id'=>$provider,'agency_id'=>'002','route_id'=>'1'];
}
foreach (['kure','kabe','geibi','sanyo_hiroshima'] as $route) {
    $selection[] = ['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>$route];
}
$widgets = [];
try {
    $startLoad = hrtime(true);
    $page1 = $loadCall('traffic.routes',71,['provider_id'=>'hiroden'])['body']['data'];
    $page2 = $loadCall('traffic.routes',72,['provider_id'=>'hiroden','page'=>2])['body']['data'];
    rt_check($page1['total']===180 && count($page1['routes'])===100 && $page1['has_more']===true
        && count($page2['routes'])===80 && $page2['has_more']===false,'D18-C synthetic 180 route / 9700 trip catalog pagination');
    rt_check($loadCounts===['hiroden/static'=>1],'D18-C static cache shared across owners');
    foreach ([71,72] as $owner) {
        foreach ([false,true] as $reverse) {
            $routes = $reverse?array_reverse($selection):$selection;
            $input=['widget_location'=>'0','widget_style'=>'info','widget_width'=>'2','widget_height'=>'1',
                'traffic_config'=>json_encode(['schema'=>1,'title'=>'負荷試験','routes'=>$routes],JSON_THROW_ON_ERROR)];
            $create=$loadCall('widget.traffic.create',$owner,$input);
            rt_check($create['status']===201,'D18-C create 10-route widget');
            $widgets[]=[$owner,$create['body']['data']['widget_id'],$routes];
        }
    }
    $createMs=(hrtime(true)-$startLoad)/1e6;
    rt_check(count($loadCounts)===3 && array_sum($loadCounts)===3,'D18-C four widgets share all three static catalogs');
    $coldMs=0.0; $warmMs=0.0; $maxBytes=0;
    foreach ($widgets as $i=>[$owner,$id,$routes]) {
        $startLoad=hrtime(true);
        $result=$loadCall('traffic.status',$owner,['widget_id'=>$id,'include_voice'=>'1','force'=>'1']);
        $elapsed=(hrtime(true)-$startLoad)/1e6;
        if ($i===0) { $coldMs=$elapsed; } else { $warmMs+=$elapsed; }
        rt_check($result['status']===200,'D18-C 10-route status and voice');
        $data=$result['body']['data'];
        rt_check(array_map('api_traffic_route_key',$data['routes'])===array_map('api_traffic_route_key',$routes),'D18-C exact provider/agency/route identity and order');
        foreach ($data['routes'] as $j=>$r) {
            $expected=$r['route_id']==='001'?($loadDelays[$r['provider_id']]??null):null;
            rt_check($r['max_delay_seconds']===$expected && $data['voice']['routes'][$j]['max_delay_minutes']===($expected===null?null:intdiv($expected,60)),
                'D18-C provider-local delay and voice '.$r['provider_id'].'/'.$r['route_id']);
        }
        $json=json_encode($data,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT);
        $maxBytes=max($maxBytes,strlen($json));
        rt_check(strlen($json)<384*1024 && !str_contains($json,$loadDir),'D18-C bounded output, no cache path');
    }
    rt_check(count($loadCounts)===9 && array_sum($loadCounts)===9,'D18-C exactly one fetch per provider and feed despite force and multiple owners');
    [$owner,$id]=$widgets[0];
    rt_check($loadCall('traffic.status',72,['widget_id'=>$id,'include_voice'=>'1'])['status']===404 && array_sum($loadCounts)===9,'D18-C denied owner cannot trigger fetch');
    $loadNow+=91; $loadFail=true;
    $data=$loadCall('traffic.status',$owner,['widget_id'=>$id,'include_voice'=>'1'])['body']['data'];
    rt_check($data['routes'][0]['max_delay_seconds']===120 && $data['routes'][2]['status']==='unknown'
        && $data['voice']['routes'][2]['max_delay_minutes']===null && $data['routes'][4]['max_delay_seconds']===360,'D18-C one provider failure does not contaminate others; stale delay excluded');
    rt_check(array_sum($loadCounts)===12 && $data['providers'][1]['cache']['trip_updates']['state']==='refresh_failed','D18-C only three due trip feeds refreshed');
    $data=$loadCall('traffic.status',$owner,['widget_id'=>$id,'force'=>'1'])['body']['data'];
    rt_check(array_sum($loadCounts)===12 && $data['providers'][1]['cache']['trip_updates']['state']==='backoff','D18-C forced refresh respects provider-specific backoff');
    $loadNow+=300; $loadFail=false;
    $data=$loadCall('traffic.status',$owner,['widget_id'=>$id,'include_voice'=>'1'])['body']['data'];
    rt_check($data['routes'][2]['max_delay_seconds']===240 && $data['voice']['routes'][2]['max_delay_minutes']===4
        && $loadCounts['hirobus/trip_updates']===3 && array_sum($loadCounts)===18,'D18-C recovery at retry boundary; due alerts refreshed separately');
    printf("D18-C synthetic scale (not original full feed): ZIP %d bytes; catalog/create %.2f ms; first status %.2f ms; mean warm status+voice %.2f ms; max JSON %d bytes; process peak allocated %d bytes\n",
        strlen($largeZip),$createMs,$coldMs,$warmMs/3,$maxBytes,memory_get_peak_usage(true));
    echo "PASS: D18-C multiple owners, widgets, providers and synthetic catalog scale\n";
} finally {
    foreach ($widgets as [$owner,$id]) { $loadCall('widget.traffic.delete',$owner,['widget_id'=>$id]); }
    foreach (glob($loadDir.'/*')?:[] as $file) { unlink($file); }
    if (is_dir($loadDir)) { rmdir($loadDir); }
}
