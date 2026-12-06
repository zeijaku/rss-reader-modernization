<?php

declare(strict_types=1);

define('APP_HTTP_CONNECT_TIMEOUT_MS',1500);
define('APP_HTTP_USER_AGENT','Traffic-Rail-Test/1.0');
require dirname(__DIR__).'/app/traffic_fetch.php';
require dirname(__DIR__).'/app/traffic_cache.php';

function rail_io_check(bool $ok,string $name): void
{
    if (!$ok) { throw new RuntimeException('FAIL: '.$name); }
    echo "PASS: $name\n";
}

$body = '{"lines":{"sample":{"status":"遅延"}}}';
$html = '<table><tr><th>電車運行案内</th></tr><tr><th>路線番号</th><td>2</td></tr></table>';
$dns = 0; $calls = 0;
$resolver = static function ($host) use (&$dns) { $dns++; return ['8.8.8.8']; };
$transport = static function ($req) use (&$calls,$body,$html) {
    $calls++;
    rail_io_check($req['ip']==='8.8.8.8' && $req['port']===443 && $req['total_timeout_ms']===5000
        && $req['max_bytes']===2*1024*1024 && $req['request_headers']===[], 'fixed pinned transport policy');
    $jr = $req['host']==='www.train-guide.westjr.co.jp';
    return ['ok'=>true,'status'=>200,'content_type'=>$jr?'application/json':'text/html; charset=UTF-8','body'=>$jr?$body:$html];
};
foreach (['jr_west','hiroden_tram'] as $id) {
    rail_io_check(traffic_fetch_feed($id,'rail_status',$resolver,$transport)['error_code']==='unsupported_feed',
        'runtime disabled: '.$id);
    rail_io_check(traffic_fetch_rail_candidate($id,'rail_status',$resolver,$transport)['ok'],'mocked rail response: '.$id);
}
rail_io_check($dns===2 && $calls===2,'one resolution/transport per candidate only');
rail_io_check(traffic_fetch_rail_candidate('astram','rail_status',$resolver,$transport)['error_code']==='unsupported_feed','unregistered provider denied');
rail_io_check(!traffic_fetch_rail_candidate('jr_west','rail_status',static fn($h)=>['127.0.0.1'],$transport)['ok']
    && $calls===2,'private DNS blocked');
foreach ([
    ['ok'=>true,'status'=>302,'body'=>'secret','location'=>'https://127.0.0.1/'],
    ['ok'=>true,'status'=>200,'content_type'=>'text/html','body'=>'<html>error</html>'],
    ['ok'=>true,'status'=>200,'content_type'=>'application/json','body'=>'{}'],
    ['ok'=>true,'status'=>200,'content_type'=>'application/json','body'=>str_repeat('x',2*1024*1024+1)],
] as $i=>$response) {
    $r=traffic_fetch_rail_candidate('jr_west','rail_status',$resolver,static fn($req)=>$response);
    rail_io_check(!$r['ok'] && $r['body']==='','invalid candidate response '.$i);
}
$dir=sys_get_temp_dir().'/traffic-rail-'.bin2hex(random_bytes(8));
$now=1800000000; $fetches=0; $mode='ok';
$clock=static function() use (&$now): int { return $now; };
$fetch=static function($id,$kind) use (&$fetches,&$mode,$body,$html): array {
    $fetches++;
    if ($mode==='429') { return ['ok'=>false,'status'=>429,'retry_after'=>'1200']; }
    if ($mode==='bad') { return ['ok'=>true,'body'=>'{}']; }
    return ['ok'=>true,'body'=>$id==='jr_west'?$body:$html];
};
try {
    $a=new TrafficFeedCache($dir,$clock,$fetch);
    $b=new TrafficFeedCache($dir,$clock,$fetch);
    rail_io_check((new TrafficFeedCache($dir,$clock))->getRailCandidate('jr_west','rail_status')['state']==='unsupported'
        && $a->get('jr_west','rail_status')['state']==='unsupported' && $fetches===0,'no runtime or default candidate fetch');
    rail_io_check($a->getRailPublication('jr_west','rail_status')['state']==='unsupported'
        && $a->getRailPublication('hiroden_tram','rail_status')['state']==='unsupported' && $fetches===0,
        'publication disabled by default even with injected transport');
    $first=$a->getRailCandidate('jr_west','rail_status');
    rail_io_check($first['state']==='refreshed' && $first['observed_at']===null && $first['cached_at']===$now,'retrieval does not imply source freshness');
    $now+=899;
    rail_io_check($b->getRailCandidate('jr_west','rail_status')['state']==='hit' && $fetches===1,'shared cache, 900-second gate');
    $now++;
    $mode='429';
    $fail=$a->getRailCandidate('jr_west','rail_status');
    rail_io_check($fail['state']==='refresh_failed' && $fail['retry_at']===$now+1200 && $fail['body']===$body,'Retry-After and historical fallback');
    rail_io_check($b->getRailCandidate('jr_west','rail_status')['state']==='backoff' && $fetches===2,'backoff shared');
    $mode='ok';
    rail_io_check($a->getRailCandidate('hiroden_tram','rail_status')['state']==='refreshed' && $fetches===3,'provider cache isolation');
    $now+=1200;
    $lock=fopen($dir.'/candidate-jr_west-rail_status.lock','c+b');
    if ($lock===false || !flock($lock,LOCK_EX|LOCK_NB)) { throw new RuntimeException('test lock failed'); }
    try {
        rail_io_check($b->getRailCandidate('jr_west','rail_status')['state']==='busy' && $fetches===3,'concurrent refresh blocked');
    } finally { flock($lock,LOCK_UN); fclose($lock); }
    $mode='bad';
    $fail=$b->getRailCandidate('jr_west','rail_status');
    rail_io_check($fail['state']==='refresh_failed' && $fail['retry_at']===$now+900,'invalid data has minimum retry interval');
    $now+=3601;
    $fail=$a->getRailCandidate('jr_west','rail_status');
    rail_io_check($fail['body']===null && $fail['observed_at']===null,'expired sample not returned');
} finally {
    foreach (glob($dir.'/*') ?: [] as $file) { unlink($file); }
    if (is_dir($dir)) { rmdir($dir); }
}
echo "PASS: rail candidate transport and cache (mocked only)\n";
