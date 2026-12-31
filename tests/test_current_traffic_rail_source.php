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
$none = '<p class="unkou-normal"><!-- date -->2026/12/4 8:00<!-- end --> <br class="hidden768" />現在お知らせする情報はありません。</p>';
$empty = '<!-- NO INFO START -->'.$none.'<!-- NO INFO ENDED --><!-- ALL INFO START --><!-- ALL INFO ENDED -->';
$stamp = (new DateTimeImmutable('2026-12-04 08:00:00+09:00'))->getTimestamp();
traffic_rail_validate_candidate_body('html',$empty,$stamp+1600);
rail_check(traffic_rail_hiroden_candidates($empty)['no_notice_at']===$stamp,'dated empty publication uses JST, not retrieval time');
$otherArea='<!-- ALL INFO START --><!-- ALL INFO ENDED -->';
rail_check(traffic_rail_hiroden_candidates($otherArea.$empty)['no_notice_at']===$stamp
    && traffic_rail_hiroden_candidates($empty.$otherArea)['no_notice_at']===$stamp,
    'repeated information markers outside the no-notice area are independent');
rail_reject(static fn()=>traffic_rail_validate_candidate_body('html',$none,$stamp-1),'future publication rejected');
foreach ([
    str_replace('unkou-normal','other',$none),str_replace('2026/12/4 8:00','',$none),
    str_replace('12/4','2/30',$none),str_replace('ありません。','あります。',$none),
    $none.$none,'<div hidden>'.$none.'</div>','<template>'.$none.'</template>',
    '<div aria-hidden="true">'.$none.'</div>','<p style="display:none" '.substr($none,3),
    str_replace('現在','<span>現在</span>',$none),'<table><tr><td>unknown</td></tr></table>'.$none,
    substr($none,0,-4),'<!-- NO INFO START -->'.$none,str_replace('<!-- ALL INFO ENDED -->','掲載内容<!-- ALL INFO ENDED -->',$empty),
    $otherArea.str_replace('<!-- ALL INFO ENDED -->','掲載内容<!-- ALL INFO ENDED -->',$empty).$otherArea,
] as $i=>$sample) {
    rail_reject(static fn()=>traffic_rail_validate_candidate_body('html',$sample),'incomplete or conflicting no-notice markup '.$i);
}
rail_check(traffic_rail_hiroden_candidates($none.$html)['no_notice_at']===null,'bulletins override no-notice text');
$buses = require __DIR__.'/fixtures/traffic_hiroden_bus.php';
$busStamp = (new DateTimeImmutable('2026-12-06 18:03:00+09:00'))->getTimestamp();
traffic_rail_validate_candidate_body('html',$buses,$busStamp);
rail_check(traffic_rail_hiroden_candidates($buses)['bus_only_at']===$busStamp,'matched bus index and details use latest bulletin');
$airportOnly = preg_replace('/(<!-- ZENIKI (INDEX|LIST) START -->).*?(<!-- ZENIKI \2 ENDED -->)/s','$1$3',$buses);
rail_check($airportOnly!==$buses && traffic_rail_hiroden_candidates($airportOnly)['bus_only_at']===$busStamp-60,
    'dedicated bus group without all-area announcements');
rail_reject(static fn()=>traffic_rail_validate_candidate_body('html',$buses,$busStamp-1),'future bus publication rejected');
foreach ([
    'no index marker'=>['<!-- DENSHA INDEX START -->',''],
    'no detail marker'=>['<!-- DENSHA LIST ENDED -->',''],
    'unknown page'=>['現在の運行情報','過去の運行情報'],
    'tram index'=>['<!-- DENSHA INDEX ENDED -->','<div>新規</div><!-- DENSHA INDEX ENDED -->'],
    'tram details'=>['<!-- DENSHA LIST ENDED -->','未対応<!-- DENSHA LIST ENDED -->'],
    'unknown group'=>['SHINAI','OTHER'],
    'unknown heading'=>['西部方面への高速バス','北部の各路線'],
    'bus keyword alone'=>['西部方面への高速バス','バスとその他の路線'],
    'mixed modes'=>['西部方面への高速バス','電車・高速バス'],
    'tram in detail'=>['遅れの可能性','宮島線は運休'],
    'ambiguous regional'=>['https://www.hiroden.co.jp/bus/delay.html','https://example.org/bus/delay.html'],
    'bus category not verified'=>['HDic-bus','HDic-trainbus'],
    'wrong reference'=>['href="#101"','href="#108"'],
    'absent category badge'=>['situation2','none'],
    'duplicate reference'=>['102','101'],
    'hidden item'=>['id="103"','id="103" hidden'],
    'unknown row'=>['事由','記載'],
    'invalid date'=>['18:02','25:02'],
    'contradictory normal'=>['<section',$none.'<section'],
    'extra table'=>['</body>','<table></table></body>'],
    'incomplete'=>['</html>',''],
] as $case=>[$from,$to]) {
    $changed = str_replace($from,$to,$buses);
    rail_check($changed!==$buses && traffic_rail_hiroden_candidates($changed)['bus_only_at']===null,'reject bus-only claim: '.$case);
}
$mismatch = preg_replace('/18:02/','18:09',$buses,1);
rail_check(traffic_rail_hiroden_candidates($mismatch)['bus_only_at']===null,'mismatched index timestamp');
$mismatch = preg_replace('/リムジンバス/','高速バス',$buses,1);
rail_check(traffic_rail_hiroden_candidates($mismatch)['bus_only_at']===null,'mismatched bus titles');
rail_check(traffic_rail_hiroden_candidates($buses.$html)['bus_only_at']===null,'additional tram report excludes bus-only evidence');
rail_reject(static fn()=>traffic_rail_hiroden_candidates('<!ENTITY a SYSTEM "file:///etc/passwd"><p>x</p>'),
    'entity declaration rejected');
echo "PASS: rail candidate source contract (synthetic only)\n";
