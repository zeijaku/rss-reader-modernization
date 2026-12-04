<?php

declare(strict_types=1);

require __DIR__ . '/test_current_traffic_status.php';
require dirname(__DIR__) . '/app/traffic_cache.php';

$now = (new DateTimeImmutable('2026-12-03 12:00:00',new DateTimeZone('Asia/Tokyo')))->getTimestamp();
$start = $now;
$dir = sys_get_temp_dir().'/traffic-cache-'.bin2hex(random_bytes(8));
$calls = 0;
$mode = 'ok';
$clock = static function () use (&$now): int { return $now; };
$fetch = static function ($provider,$kind) use (&$calls,&$mode,&$now,$catalogFiles,$start): array {
    $calls++;
    if ($mode === '429') { return ['ok'=>false,'status'=>429,'retry_after'=>'900']; }
    if ($mode === 'bad') { return ['ok'=>true,'body'=>"\xff"]; }
    $body = match ($kind) {
        'static'=>gtfs_zip_fixture($catalogFiles),
        'trip_updates'=>status_trip($mode === 'old' ? $start : $now,120),
        'alerts'=>status_header($now),
    };
    return ['ok'=>true,'body'=>$body];
};
try {
    $cache = new TrafficFeedCache($dir,$clock,$fetch);
    rt_check($cache->get('../hiroden','static')['state']==='unsupported' && $cache->get('jr_west','alerts',$catalog)['state']==='unsupported' && $calls===0,'unregistered feed denied');
    $first = $cache->get('hiroden','static');
    rt_check($first['state']==='refreshed' && $first['body']===gtfs_zip_fixture($catalogFiles),'static validated binary cache');
    rt_check($cache->get('hiroden','static')['state']==='hit' && $calls===1,'static shared hit');
    $other = new TrafficFeedCache($dir,$clock,$fetch);
    $t = $cache->get('hiroden','trip_updates',$catalog);
    rt_check($t['state']==='refreshed' && $other->get('hiroden','trip_updates',$catalog)['state']==='hit' && $calls===2,'shared across instances');
    rt_check($cache->get('hirobus','trip_updates',$catalog)['state']==='unsupported','catalog provider scope');
    $a = $cache->get('hiroden','alerts',$catalog);
    rt_check($a['state']==='refreshed' && $calls===3,'independent feed keys');
    $now += 59;
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='hit' && $calls===3,'trip interval 59');
    $now++;
    $lock = fopen($dir.'/hiroden-trip_updates.lock','c+b');
    flock($lock,LOCK_EX);
    rt_check($other->get('hiroden','trip_updates',$catalog)['state']==='busy' && $calls===3,'nonblocking lock retains previous');
    flock($lock,LOCK_UN); fclose($lock);
    $mode = '429';
    $failed = $cache->get('hiroden','trip_updates',$catalog);
    rt_check($failed['state']==='refresh_failed' && $failed['body']===$t['body'] && $failed['retry_at']===$now+900,'429 retry and old bytes preserved');
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='backoff' && $calls===4,'persisted retry gate');
    $mode = 'ok'; $now = $start+179;
    rt_check($cache->get('hiroden','alerts',$catalog)['state']==='hit','alert interval 179');
    $now++;
    rt_check($cache->get('hiroden','alerts',$catalog)['state']==='refreshed' && $calls===5,'alert interval 180');
    $now = $start+960; $mode = 'old';
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='refresh_failed','stale incoming feed rejected');
    $now += 300; $mode = 'bad';
    rt_check($cache->get('hiroden','trip_updates',$catalog)['body']===$t['body'],'invalid replacement preserves old');
    $now = $start+1801;
    rt_check($cache->get('hiroden','trip_updates',$catalog)['body']===null,'old RT never returned beyond observed age');
    $now += 300; $mode = 'ok';
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='refreshed','recovery after backoff');
    $path = $dir.'/hiroden-trip_updates.bin';
    rt_check((fileperms($path)&0777)===0600 && (fileperms($dir)&0777)===0700,'private cache permissions');
    file_put_contents($path,'corrupt',FILE_APPEND);
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='refreshed','corrupt body rejected and replaced');
    $statePath = $dir.'/hiroden-trip_updates.state';
    file_put_contents($statePath,'bad'); $before = $calls;
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='cache_error' && $calls===$before,'corrupt state fail closed');
    unlink($statePath); symlink($path,$statePath);
    rt_check($cache->get('hiroden','trip_updates',$catalog)['state']==='cache_error' && $calls===$before,'symlink state denied');
    symlink($dir,$dir.'-link');
    rt_check((new TrafficFeedCache($dir.'-link',$clock,$fetch))->get('hiroden','static')['state']==='cache_error','symlink cache directory denied');
    unlink($dir.'-link');
    $now = $start+86400; $mode = 'bad';
    rt_check($cache->get('hiroden','static')['body']===$first['body'],'static 24h refresh failure retains bounded prior');
    $now = $start+172801;
    rt_check($cache->get('hiroden','static')['body']===null,'static 48h retention bound');
    rt_check(glob($dir.'/.traffic-*')===[],'no temporary files after normal operations');
    echo "PASS: shared traffic binary cache\n";
} finally {
    foreach (glob($dir.'/*') ?: [] as $file) { unlink($file); }
    if (is_dir($dir)) { rmdir($dir); }
}
