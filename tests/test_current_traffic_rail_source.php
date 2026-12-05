<?php

declare(strict_types=1);

require dirname(__DIR__).'/app/traffic_rail_source.php';
require dirname(__DIR__).'/app/traffic_provider.php';

function rail_check(bool $ok, string $name): void
{
    if (!$ok) { throw new RuntimeException('FAIL: '.$name); }
    echo "PASS: $name\n";
}

function rail_reject(callable $fn, string $name): void
{
    try { $fn(); } catch (RuntimeException) { rail_check(true,$name); return; }
    rail_check(false,$name);
}

foreach (['jr_west'=>['rail_master','rail_status'],'hiroden_tram'=>['rail_status']] as $provider=>$feeds) {
    foreach ($feeds as $feed) {
        $p = traffic_rail_candidate_source($provider,$feed);
        rail_check($p !== null && $p['enabled'] === false && $p['refresh_seconds'] >= 900
            && $p['retry_min_seconds'] >= 900 && $p['total_timeout_ms'] === 5000
            && $p['max_bytes'] === 2*1024*1024 && traffic_provider_feed_url($provider,$feed) === null,
            'candidate policy isolated from runtime: '.$provider.'/'.$feed);
    }
}
rail_check(traffic_rail_candidate_source('hiroden','rail_status') === null
    && traffic_rail_candidate_source('astram','rail_status') === null
    && traffic_rail_candidate_source('https://localhost','rail_status') === null
    && traffic_rail_candidate_source('jr_west','../rail_status') === null
    && traffic_rail_candidate_source([], 'rail_status') === null,
    'unregistered and malformed source selection denied');
$master = '{"lines":{"a":{"name":"山陽線","range":"A-B"},"b":{"name":"山陽線","range":"B-C"},"c":{"name":"呉線"}}}';
$status = '{"lines":{"a":{"status":"遅延","mark":1},"c":{"status":"運転見合わせ","mark":2}}}';
$jr = traffic_rail_jr_candidates($master,$status);
rail_check(count($jr['routes']['sanyo_hiroshima']['candidates']) === 2
    && $jr['routes']['sanyo_hiroshima']['status'] === 'unknown'
    && $jr['routes']['kure']['candidates'][0]['status_sample'] === '運転見合わせ'
    && $jr['routes']['kabe']['candidates'] === [],
    'JR split routes, candidates and unknown mapping');
rail_check(traffic_rail_jr_candidates($master,'{"lines":{}}')['routes']['kure']['status'] === 'unknown',
    'empty report is not normal service');
foreach (['{}','{"lines":[]}','{"lines":{"x":false}}','{"lines":{"../x":{}}}',"\xff",str_repeat('x',2*1024*1024+1)] as $i=>$bad) {
    rail_reject(static fn()=>traffic_rail_jr_candidates($master,$bad),'invalid JR body '.$i);
}
rail_check(traffic_rail_candidate_text("a\nb") === null,'control characters denied');

$html = '<html><body><table class="new-layout"><tr><th colspan="2">2026/12/4 8:00 更新 遅延電車運行案内</th></tr>'
    .'<tr><td>事由</td><td>事故<script>bad</script></td></tr><tr><th>区間</th><td>全区間</td></tr>'
    .'<tr><th>路線番号</th><td>2 3</td></tr></table>'
    .'<table><tr><th>遅延バス運行案内</th></tr><tr><td>路線番号</td><td>9</td></tr></table></body></html>';
$tram = traffic_rail_hiroden_candidates($html);
rail_check(count($tram['notice_candidates']) === 1
    && $tram['notice_candidates'][0]['fields']['路線番号'] === '2 3'
    && $tram['notice_candidates'][0]['fields']['事由'] === '事故'
    && $tram['notice_candidates'][0]['updated_at_candidate'] === (new DateTimeImmutable('2026-12-04 08:00:00+09:00'))->getTimestamp()
    && $tram['status'] === 'unknown','tram field labels, reordered rows, script exclusion, time and bus isolation');
rail_check(traffic_rail_hiroden_candidates('<p>現在お知らせする情報はありません。</p>')['status'] === 'unknown',
    'unverified no-notice markup cannot be normal');
rail_reject(static fn()=>traffic_rail_hiroden_candidates('<!ENTITY a SYSTEM "file:///etc/passwd"><p>x</p>'),
    'entity declaration rejected');
echo "PASS: rail candidate source contract (synthetic only)\n";
