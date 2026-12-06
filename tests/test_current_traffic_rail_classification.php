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
foreach ([tram_fixture('2','部分区間'),tram_fixture('2 9'),tram_fixture('2','全区間','遅延バス運行案内'),
    '<table><tr><th>遅延電車運行案内</th></tr></table>','<p>no reports</p>'] as $i=>$sample) {
    $r=traffic_rail_hiroden_report_classification($sample)['routes'];
    classification_check($r['city']['reported_status']==='unknown' && $r['miyajima']['reported_status']==='unknown','unverified scope or markup '.$i);
}
echo "PASS: rail report classification (sanitized structural fixtures)\n";
