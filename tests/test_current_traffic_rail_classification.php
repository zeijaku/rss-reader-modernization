<?php

declare(strict_types=1);
require dirname(__DIR__).'/app/traffic_rail_classification.php';

function classification_check(bool $ok,string $label): void {
    if (!$ok) { throw new RuntimeException('FAIL: '.$label); }
    echo "PASS: $label\n";
}
// Sanitized fixtures based on observed field types, route IDs and labels.
// No third-party raw body or incident prose is copied.
$master='{"lines":{"sanyo2":{"name":"山陽線","range":"糸崎～南岩国"},"sanyo3":{"name":"山陽線","range":"岩国～下関"},"kure":{"name":"呉線","range":"三原～広島"},"kabe":{"name":"可部線","range":"広島～あき亀山"},"geibi1":{"name":"芸備線","range":"三次〜広島"}}}';
$report=['status'=>'一部列車運休','section'=>['from'=>'A','to'=>'B'],'mark'=>1];
$body=json_encode(['lines'=>['sanyo2'=>$report,'sanyo3'=>$report,'yamaguchi'=>$report]],JSON_THROW_ON_ERROR);
$r=traffic_rail_jr_report_classification($master,$body)['routes'];
classification_check($r['sanyo_hiroshima']['reported_status']==='partial_cancellation' && $r['sanyo_hiroshima']['mapping_verified'],'observed JR exact label and route ID');
classification_check($r['geibi']['mapping_verified'] && $r['kabe']['mapping_verified'] && $r['kure']['mapping_verified'],'four observed master mappings including wave dash');
classification_check($r['kure']['reported_status']==='unknown' && $r['geibi']['reported_status']==='unknown' && $r['sanyo_hiroshima']['current_status']==='unknown','no timestamp and absent entries remain unknown');
$r=traffic_rail_jr_report_classification($master,json_encode(['lines'=>['sanyo3'=>$report]],JSON_THROW_ON_ERROR))['routes'];
classification_check($r['sanyo_hiroshima']['reported_status']==='unknown','Yamaguchi segment never applied to Hiroshima');
$r=traffic_rail_jr_report_classification(str_replace('糸崎～南岩国','changed',$master),$body)['routes'];
classification_check(!$r['sanyo_hiroshima']['mapping_verified'] && $r['sanyo_hiroshima']['reported_status']==='unknown','changed master range fails closed');
$r=traffic_rail_jr_report_classification($master,'{"lines":{"sanyo2":{"status":"not verified","mark":1}}}')['routes'];
classification_check($r['sanyo_hiroshima']['reported_status']==='unknown','mark alone not evidence');
function tram_fixture(string $routes='2 3',string $scope='全区間',string $heading='遅延電車運行案内'): string {
    return '<table><tr><th>'.$heading.'</th></tr><tr><td>2026/12/4 8:00 更新</td></tr></table>'
        .'<table><tr><th>'.$heading.'</th></tr><tr><td>2026/12/4 8:00 更新</td></tr>'
        .'<tr><td>路線番号</td><td>'.$routes.'</td></tr><tr><td>区間</td><td>'.$scope.'</td></tr></table>';
}
$r=traffic_rail_hiroden_report_classification(tram_fixture())['routes'];
classification_check($r['city']['reported_status']==='delayed' && $r['miyajima']['reported_status']==='delayed'
    && $r['city']['bulletin_updated_at']===(new DateTimeImmutable('2026-12-04 08:00:00+09:00'))->getTimestamp()
    && $r['city']['current_status']==='unknown','real bulletin-shaped duplicate heading, date row and full scope');
$r=traffic_rail_hiroden_report_classification(tram_fixture('3'))['routes'];
classification_check($r['city']['reported_status']==='delayed' && $r['miyajima']['reported_status']==='unknown','system 3 city only');
foreach ([tram_fixture('2','部分区間'),tram_fixture('2 4'),tram_fixture('2','全区間','遅延バス運行案内'),
    '<table><tr><th>遅延電車運行案内</th></tr></table>','<p>no reports</p>'] as $i=>$sample) {
    $r=traffic_rail_hiroden_report_classification($sample)['routes'];
    classification_check($r['city']['reported_status']==='unknown' && $r['miyajima']['reported_status']==='unknown','unverified scope or markup '.$i);
}
foreach ([
    '{"lines":{"sanyo2":{"status":"一部列車運休","section":{"from":"","to":"B"}}}}',
    '{"lines":{"sanyo2":{"status":"一部列車運休","section":{"from":"A","to":" "}}}}'
] as $sample) {
    classification_check(traffic_rail_jr_report_classification($master,$sample)['routes']['sanyo_hiroshima']['reported_status']==='unknown','empty section cannot verify report');
}
foreach ([
    '{"lines":{},"lines":{}}',
    '{"lines":{"sanyo2":{"status":"x","st\u0061tus":"一部列車運休"}}}',
    '{"lines":{"sanyo2":{},"sanyo\u0032":{}}}'
] as $sample) {
    try { traffic_rail_jr_report_classification($master,$sample); throw new LogicException('duplicate accepted'); }
    catch (RuntimeException) { classification_check(true,'duplicate JSON key rejected'); }
}
foreach ([
    '<div hidden>'.tram_fixture().'</div>',
    '<div aria-hidden="true">'.tram_fixture().'</div>',
    tram_fixture('2','全区間','遅延電車運行案内ではありません'),
    '<table><tr><th>電車運行案内</th></tr><tr><td>2026/12/4 8:00 更新</td></tr><tr><td>路線番号</td><td>2</td></tr><tr><td>区間</td><td>全区間</td></tr><tr><td>詳細・備考</td><td>遅延電車運行案内</td></tr></table>'
] as $sample) {
    $r=traffic_rail_hiroden_report_classification($sample)['routes'];
    classification_check($r['city']['reported_status']==='unknown' && $r['miyajima']['reported_status']==='unknown','hidden/ambiguous/non-heading text cannot classify delay');
}
foreach (['一部列車運休'=>'partial_cancellation','終日運転取り止め'=>'cancellation_reported',
    '遅延'=>'delayed','列車遅延'=>'delayed','一部列車遅延'=>'delayed','運転見合わせ'=>'suspended',
    '遅延あり'=>'delayed','遅延解消'=>'recovery_reported','運転再開'=>'recovery_reported','運行再開'=>'recovery_reported','平常運転'=>'unknown','一部列車遅延なし'=>'unknown'] as $label=>$expected) {
    $body=json_encode(['lines'=>['sanyo2'=>['status'=>$label,'section'=>['from'=>'A','to'=>'B']]]],JSON_THROW_ON_ERROR);
    $r=traffic_rail_jr_report_classification($master,$body)['routes'];
    classification_check($r['sanyo_hiroshima']['reported_status']===$expected
        && $r['sanyo_hiroshima']['current_status']==='unknown' && $r['kure']['reported_status']==='unknown',
        'exact JR publication label: '.$label);
}
$validEmpty='{"lines":{},"express":{}}';
$r=traffic_rail_jr_report_classification($master,$validEmpty)['routes'];
classification_check($r['sanyo_hiroshima']['publication_state']==='not_listed' && $r['kure']['publication_state']==='not_listed'
    && $r['kure']['current_status']==='unknown','complete observed root supports literal absent route entry, not normal');
foreach (['{"lines":{}}','{"lines":{},"express":[]}','{"lines":{},"express":{},"error":true}',
    '{"lines":{"unknown":{}},"express":{}}'] as $sample) {
    $r=traffic_rail_jr_report_classification($master,$sample)['routes'];
    classification_check($r['kure']['publication_state']==='unknown','unverified root cannot produce absence claim');
}
$r=traffic_rail_jr_report_classification($master,'{"lines":{"kure":{"status":"unknown"}},"express":{}}')['routes'];
classification_check($r['kure']['publication_state']==='unknown' && $r['kure']['report_present']
    && $r['geibi']['publication_state']==='not_listed','unknown report never becomes absence');
$r=traffic_rail_jr_report_classification('{"lines":{}}',$validEmpty)['routes'];
classification_check($r['kure']['publication_state']==='unknown','unmapped route never becomes absence');
foreach (['1','3','5','6','7','8','9','L','1 3 5 6 7 8 9 L'] as $systems) {
    $r=traffic_rail_hiroden_report_classification(tram_fixture($systems))['routes'];
    classification_check($r['city']['reported_status']==='delayed' && $r['miyajima']['reported_status']==='unknown',
        'official city-only system scope '.$systems);
}
foreach (['2','1 2 9','2 L'] as $systems) {
    $r=traffic_rail_hiroden_report_classification(tram_fixture($systems))['routes'];
    classification_check($r['city']['reported_status']==='delayed' && $r['miyajima']['reported_status']==='delayed',
        'official through-service full route '.$systems);
}
foreach (['0','4','10','2 0','2 10','2 99','2,3','２','2号線'] as $systems) {
    $r=traffic_rail_hiroden_report_classification(tram_fixture($systems))['routes'];
    classification_check($r['city']['reported_status']==='unknown' && $r['miyajima']['reported_status']==='unknown',
        'unverified system encoding or non-regular route '.$systems);
}
foreach ([
    ['2','広島駅～広電西広島',['city']],
    ['2','広電西広島〜広電宮島口',['miyajima']],
    ['2','広電宮島口～広島駅',['city','miyajima']],
    ['2 3','広電西広島～観音町',['city']],
    ['3','広電西広島～広電本社前',['city']],
    ['2','東高須～広電五日市',['miyajima']],
    ['2','広電西広島～広電西広島',[]],
    ['2','広島駅～架空駅',[]],
    ['2 3','広電西広島～広電宮島口',[]],
    ['2','広島駅～広電西広島～広電宮島口',[]],
    ['3','広島駅～観音町',[]],
    ['1','広島駅～広島港',['city']],
    ['5','松川町～広島港',['city']],
    ['6','広島駅～江波',['city']],
    ['7','横川駅～広島港',['city']],
    ['8','横川駅～江波',['city']],
    ['9','八丁堀～白島',['city']],
    ['9','江波～白島',[]],
    ['L','広電本社前～的場町',['city']],
    ['1 5','皆実町六丁目～広島港',['city']],
    ['6 8','土橋～江波',['city']],
    ['1','松川町～広島港',[]],
    ['5','広島駅～銀山町',[]],
    ['9','広島駅～白島',[]],
    ['L','広島駅～広電本社前',[]],
] as [$systems,$section,$expected]) {
    $r=traffic_rail_hiroden_report_classification(tram_fixture($systems,$section))['routes'];
    foreach (['city','miyajima'] as $id) {
        classification_check(($r[$id]['reported_status']==='delayed')===in_array($id,$expected,true)
            && $r[$id]['current_status']==='unknown'
            && (!in_array($id,$expected,true) || $r[$id]['publication_scope']==='section'),
            'conservative section '.$systems.' '.$section.' '.$id);
    }
}
classification_check(traffic_rail_hiroden_section_targets([],'全区間')===[] &&
    traffic_rail_hiroden_section_targets(['2','unknown'],'全区間')===[],'invalid direct system list fails closed even for full scope');
echo "PASS: rail report classification (sanitized structural fixtures)\n";
