<?php

declare(strict_types=1);

// Reuse the existing isolated PDO/API fixture and production cache/parser code.
// The optional original sample is a CLI-only test input, never a public request.
require __DIR__.'/test_current_traffic_api.php';

$sample = require __DIR__.'/fixtures/traffic_sample_20261204.php';
$sampleDir = getenv('TRAFFIC_D18_SAMPLE_DIR');
$sampleMode = 'excerpt';
if (is_string($sampleDir) && $sampleDir !== '') {
    foreach ([
        'static'=>['current_data.zip','ed876e360d6cb2d13d54a81289fe9c023f5eaa74294a1580a6ee619050f29d8d',32*1024*1024],
        'trip_updates'=>['trip_updates.bin','ef7a93ab99ec7b3381997b3f873e417ee58eed615b5dc7ac74d78319053a5393',8*1024*1024],
        'alerts'=>['alerts.bin','338332286e6c06c958a047ca420bebd8875e8bed11c5d2177ec3b97c78874fc1',2*1024*1024],
    ] as $kind=>[$name,$hash,$limit]) {
        $path = rtrim($sampleDir,'/').'/'.$name;
        $bytes = is_file($path) && filesize($path) <= $limit ? file_get_contents($path,false,null,0,$limit+1) : false;
        if (!is_string($bytes) || strlen($bytes)>$limit || hash('sha256',$bytes)!==$hash) {
            throw new RuntimeException('Original sample missing or hash mismatch: '.$name);
        }
        $sample[$kind]=$bytes;
    }
    $sampleMode='full';
}
$sampleNow=1796374102;
$sampleCalls=[];
$sampleClock=static function() use (&$sampleNow): int { return $sampleNow; };
$sampleFetch=static function($provider,$kind) use (&$sampleCalls,$sample): array {
    if ($provider!=='hiroden' || !isset($sample[$kind])) { throw new RuntimeException('Unexpected fixture fetch'); }
    $sampleCalls[]=$kind;
    return ['ok'=>true,'body'=>$sample[$kind]];
};
$sampleCacheDir=sys_get_temp_dir().'/traffic-d18a-'.bin2hex(random_bytes(8));
$sampleCache=new TrafficFeedCache($sampleCacheDir,$sampleClock,$sampleFetch);
$sampleCall=static fn($action,$owner,$input=[])=>api_traffic_dispatch($action,$owner,$input,$sampleCache,$sampleClock);
$sampleStarted=hrtime(true);
try {
    $page=$sampleCall('traffic.routes',7,['provider_id'=>'hiroden']);
    rt_check($page['status']===200 && $page['body']['data']['total']===($sampleMode==='full'?180:4),'D18-A sample catalog count '.$sampleMode);
    $second=$sampleCall('traffic.routes',7,['provider_id'=>'hiroden','page'=>2]);
    rt_check(count($second['body']['data']['routes'])===($sampleMode==='full'?80:0) && $sampleCalls===['static'],'D18-A sample pagination and cached static');
    $routes=array_map(static fn($id)=>['provider_id'=>'hiroden','agency_id'=>'9240001009470','route_id'=>$id],['392768293','751400627','1738698604','2254666276']);
    $routes[]=['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure'];
    $cfg=['schema'=>1,'title'=>'D18-A','routes'=>$routes];
    $input=['widget_location'=>'0','widget_style'=>'info','widget_width'=>'2','widget_height'=>'1','traffic_config'=>json_encode($cfg,JSON_THROW_ON_ERROR)];
    $created=$sampleCall('widget.traffic.create',7,$input);
    rt_check($created['status']===201,'D18-A create real catalog selection');
    $req=['widget_id'=>$created['body']['data']['widget_id']];
    rt_check($sampleCall('widget.traffic.get',7,$req)['body']['data']['config']['routes']===$routes,'D18-A saved route order');
    rt_check($sampleCall('traffic.status',8,$req+['include_voice'=>'1'])['status']===404 && $sampleCalls===['static'],'D18-A cross-owner voice denied before feed fetch');
    $start=hrtime(true);
    $response=$sampleCall('traffic.status',7,$req);
    $coldMs=(hrtime(true)-$start)/1e6;
    $data=$response['body']['data'];
    rt_check($response['status']===200 && count($data['routes'])===5 && !isset($data['voice']),'D18-A ordinary status');
    rt_check(array_map('api_traffic_route_key',$data['routes'])===array_map('api_traffic_route_key',$routes),'D18-A exact selected route identity and order');
    rt_check($data['routes'][0]['status']==='delayed' && $data['routes'][0]['max_delay_seconds']===2520
        && $data['routes'][1]['status']==='delayed' && $data['routes'][1]['max_delay_seconds']===2220,'D18-A real 42 and 37 minute delays');
    rt_check($data['routes'][2]['status']==='notice' && $data['routes'][2]['notices'][0]['scope']==='trip'
        && $data['routes'][2]['notices'][0]['impact_active']===null
        && str_contains($data['routes'][2]['notices'][0]['description']['text'],'呉駅前バス停8番'),'D18-A real Japanese alert without inferred suspension');
    rt_check($data['routes'][3]['status']==='unknown' && $data['routes'][4]['data_status']==='not_provided','D18-A unreported route and JR link-only');
    rt_check($sampleCalls===['static','trip_updates','alerts'] && !isset($data['providers'][0]['cache']['trip_updates']['body']),'D18-A exactly one fetch per feed and metadata only');
    $start=hrtime(true);
    $withVoice=$sampleCall('traffic.status',7,$req+['include_voice'=>'1','force'=>'1'])['body']['data'];
    $warmMs=(hrtime(true)-$start)/1e6;
    $voice=$withVoice['voice'];
    rt_check($sampleCalls===['static','trip_updates','alerts'] && $voice['locale']==='ja-JP' && $voice['timezone']==='Asia/Tokyo','D18-A voice on cache without extra feed fetch');
    rt_check($voice['routes'][0]['max_delay_minutes']===42 && $voice['routes'][1]['max_delay_minutes']===37
        && $voice['routes'][2]['notices'][0]['scope']==='trip' && $voice['routes'][4]['data_status']==='not_provided'
        && $voice['valid_until']===1796374193,'D18-A real voice projection and expiry deadline');
    rt_check(str_contains($voice['summary'],'最大遅延は42分') && str_contains($voice['summary'],'最大遅延は37分')
        && !str_contains($voice['summary'],'呉駅前バス停8番'),'D18-A deterministic summary separate from external notice text');
    $json=json_encode($withVoice,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT);
    rt_check(strlen($json)<384*1024 && !str_contains($json,$sampleCacheDir),'D18-A bounded response with no private cache path');
    printf("D18-A %s: first status %.2f ms; warm voice %.2f ms; response %d bytes; process peak allocated %d bytes\n",
        $sampleMode,$coldMs,$warmMs,strlen($json),memory_get_peak_usage(true));
    $sampleNow+=91;
    $stale=$sampleCall('traffic.status',7,$req+['include_voice'=>'1'])['body']['data'];
    rt_check($stale['routes'][0]['status']==='unknown' && $stale['voice']['routes'][0]['max_delay_minutes']===null
        && $stale['voice']['routes'][2]['status']==='notice','D18-A stale delay excluded while alert remains fresh');
    $sampleNow=1796374703;
    $expired=$sampleCall('traffic.status',7,$req+['include_voice'=>'1'])['body']['data'];
    rt_check($expired['voice']['routes'][2]['notices']===[] && $expired['voice']['routes'][2]['status']==='unknown','D18-A stale alert excluded from voice');
    rt_check($sampleCall('widget.traffic.delete',7,$req)['status']===200 && $sampleCall('traffic.status',7,$req)['status']===404,'D18-A delete and denied read');
    printf("PASS: D18-A real sample %s integration, %.2f ms elapsed\n",$sampleMode,(hrtime(true)-$sampleStarted)/1e6);
} finally {
    foreach (glob($sampleCacheDir.'/*') ?: [] as $file) { unlink($file); }
    if (is_dir($sampleCacheDir)) { rmdir($sampleCacheDir); }
}
