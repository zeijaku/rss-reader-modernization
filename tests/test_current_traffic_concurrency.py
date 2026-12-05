#!/usr/bin/env python3
"""D18-C: separate PHP processes contend on the real Traffic cache."""
from pathlib import Path
import json
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


def check(ok, message):
    if not ok:
        raise AssertionError(message)
    print('PASS: ' + message)


with tempfile.TemporaryDirectory(prefix='traffic-d18c-process-') as tmp:
    base = Path(tmp)
    cache = base / 'cache'
    counter = base / 'fetches'
    worker = base / 'worker.php'
    worker.write_text('''<?php
declare(strict_types=1);
$root=$argv[1]; $dir=$argv[2]; $log=$argv[3]; $barrier=$argv[4];
$provider=$argv[5]; $offset=(int)$argv[6]; $fail=$argv[7]==='fail';
ob_start();
require $root.'/tests/test_current_traffic_status.php';
ob_end_clean();
require $root.'/app/traffic_cache.php';
$now=(new DateTimeImmutable('2026-12-03 12:00:00',new DateTimeZone('Asia/Tokyo')))->getTimestamp()+$offset;
$c=TrafficGtfsCatalog::fromZip($provider,new TrafficGtfsZip(gtfs_zip_fixture($catalogFiles)));
$fetch=static function($p,$kind) use ($log,$now,$fail): array {
    if (file_put_contents($log,$p.'/'.$kind."\\\\n",FILE_APPEND|LOCK_EX)===false) { throw new RuntimeException('fixture counter failed'); }
    usleep(300000);
    return $fail?['ok'=>false,'status'=>429,'retry_after'=>'300']:['ok'=>true,'body'=>status_trip($now,120)];
};
$cache=new TrafficFeedCache($dir,static fn()=>$now,$fetch);
file_put_contents($barrier.'.'.getmypid().'.ready','ready');
$deadline=microtime(true)+15;
while (!is_file($barrier)) {
    if (microtime(true)>$deadline) { throw new RuntimeException('barrier timeout'); }
    usleep(10000);
}
$r=$cache->get($provider,'trip_updates',$c);
echo json_encode(['state'=>$r['state'],'observed_at'=>$r['observed_at'],'retry_at'=>$r['retry_at'],
    'hash'=>$r['body']===null?null:hash('sha256',$r['body'])],JSON_THROW_ON_ERROR);
''', encoding='utf-8')

    def burst(name, offset, specs):
        barrier = base / name
        processes = []
        try:
            for provider, mode in specs:
                p = subprocess.Popen(
                    ['php', str(worker), str(ROOT), str(cache), str(counter), str(barrier),
                     provider, str(offset), mode],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                )
                processes.append(p)
            deadline = time.monotonic() + 12
            while len(list(base.glob(name + '.*.ready'))) < len(processes):
                if time.monotonic() >= deadline or any(p.poll() is not None for p in processes):
                    raise RuntimeError('workers did not reach start barrier')
                time.sleep(.01)
            barrier.touch()
            results = []
            for p in processes:
                out, err = p.communicate(timeout=15)
                check(p.returncode == 0, name + ' worker exit: ' + err.strip()[:300])
                results.append(json.loads(out))
            return results
        finally:
            for p in processes:
                if p.poll() is None:
                    p.kill()
                    p.communicate()

    def counts():
        rows = counter.read_text(encoding='utf-8').splitlines()
        return {p: rows.count(p + '/trip_updates') for p in ('hiroden', 'hirobus')}

    same = [('hiroden', 'ok')] * 5
    seed = burst('cold', 0, same)
    check(counts() == {'hiroden': 1, 'hirobus': 0}, 'five simultaneous cold requests perform exactly one upstream fetch')
    check(sum(r['state'] == 'refreshed' for r in seed) == 1
          and all(r['state'] in ('refreshed', 'hit', 'busy', 'backoff') for r in seed), 'cold contention returns bounded cache states')
    old = next(r for r in seed if r['state'] == 'refreshed')
    check(old['hash'] is not None, 'initial feed committed')
    warm = burst('warm', 1, same)
    check(all(r['state'] == 'hit' and r['hash'] == old['hash'] for r in warm)
          and counts() == {'hiroden': 1, 'hirobus': 0}, 'warm parallel reads share identical bytes with no fetch')
    failed = burst('failure', 60, [('hiroden', 'fail')] * 5 + [('hirobus', 'ok')])
    check(counts() == {'hiroden': 2, 'hirobus': 1}, 'one failed refresh per provider/feed, independent provider still refreshes')
    check(sum(r['state'] == 'refresh_failed' for r in failed[:-1]) == 1
          and all(r['hash'] == old['hash'] for r in failed[:-1]), 'concurrent failure preserves previous validated bytes')
    check(failed[-1]['state'] == 'refreshed', 'other provider not blocked by failed provider')
    blocked = burst('backoff', 359, same)
    check(all(r['state'] == 'backoff' and r['hash'] == old['hash'] for r in blocked)
          and counts() == {'hiroden': 2, 'hirobus': 1}, 'persisted retry gate shared by independent workers')
    recovered = burst('recovery', 360, same)
    check(counts() == {'hiroden': 3, 'hirobus': 1}
          and sum(r['state'] == 'refreshed' for r in recovered) == 1, 'one recovery fetch at retry boundary')
    fresh = next(r for r in recovered if r['state'] == 'refreshed')
    check(fresh['observed_at'] == old['observed_at'] + 360 and fresh['hash'] != old['hash'], 'recovery commits new timestamp and bytes')
    check(not list(cache.glob('.traffic-*')), 'no atomic-write temporary files left')

print('PASS: D18-C real multi-process Traffic cache contention')
