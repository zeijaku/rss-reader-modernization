<?php

declare(strict_types=1);

require_once __DIR__.'/traffic_rail_source.php';

/**
 * Classify published report content, NOT current service. Derived from
 * 2026-12-06 hosted acquisition evidence. Used by opt-in publication API.
 * No implicit normal status, no mark-code inference, no use of upstream URLs.
 */
function traffic_rail_jr_report_classification(string $masterBody,string $statusBody): array
{
    $master = traffic_rail_jr_lines($masterBody);
    $status = traffic_rail_jr_lines($statusBody);
    // Absence means only that the downloaded lines object has no entry.
    // Require the observed whole root shape and no uncatalogued line IDs.
    // Express reports are not used to assert route-wide normality.
    $root = json_decode(traffic_rail_candidate_body($statusBody),false,32,JSON_THROW_ON_ERROR);
    $rootKeys = array_keys(get_object_vars($root));
    sort($rootKeys,SORT_STRING);
    $absenceVerifiable = $rootKeys === ['express','lines'] && ($root->express ?? null) instanceof stdClass
        && array_diff_key($status,$master) === [];
    $mapping = [
        'sanyo_hiroshima'=>['sanyo2','山陽線','糸崎～南岩国'],
        'kure'=>['kure','呉線','三原～広島'],
        'kabe'=>['kabe','可部線','広島～あき亀山'],
        'geibi'=>['geibi1','芸備線','三次～広島'],
    ];
    $rows = [];
    foreach ($mapping as $route=>[$id,$name,$range]) {
        $m = $master[$id] ?? null;
        $verified = $m instanceof stdClass && ($m->name ?? null) === $name
            && is_string($m->range ?? null) && str_replace('〜','～',$m->range) === $range;
        $r = $verified ? ($status[$id] ?? null) : null;
        // Exact positive labels only. The two cancellation labels were
        // observed in live JSON; other explicit labels are fixture-tested
        // candidates until a matching live report is obtained.
        $reported = 'unknown';
        if ($r instanceof stdClass && ($r->section ?? null) instanceof stdClass
            && trim(traffic_rail_candidate_text($r->section->from ?? null) ?? '') !== ''
            && trim(traffic_rail_candidate_text($r->section->to ?? null) ?? '') !== '') {
            $reported = match ($r->status ?? null) {
                '一部列車運休','一部運休' => 'partial_cancellation',
                '終日運転取り止め','運転取り止め','運休','列車運休' => 'cancellation_reported',
                '遅延','遅延あり','列車遅延','一部列車遅延' => 'delayed',
                '運転見合わせ','運転見合せ' => 'suspended',
                '運転再開','遅延解消','運行再開' => 'recovery_reported',
                default => 'unknown',
            };
        }
        $rows[$route] = ['upstream_id'=>$id,'mapping_verified'=>$verified,
            'reported_status'=>$reported,'current_status'=>'unknown',
            'observed_at'=>null,'report_present'=>$r !== null,
            'publication_state'=>$verified && $r === null && $absenceVerifiable ? 'not_listed'
                : ($reported !== 'unknown' ? 'reported' : 'unknown')];
    }
    return ['provider_id'=>'jr_west','diagnostic_only'=>true,'routes'=>$rows];
}

/**
 * Conservative section mapping, using factual stop membership from the
 * official stop guide. Explicit two-endpoint sections for regular systems.
 * No inference from cause/detail text.
 * https://www.hiroden.co.jp/train/route-guide/stop-guide/search-route.html
 */
function traffic_rail_hiroden_section_targets(array $systems,string $section): array
{
    if ($systems === [] || array_diff($systems,['1','2','3','5','6','7','8','9','L']) !== []) { return []; }
    if ($section === '全区間') {
        return in_array('2',$systems,true) ? ['city','miyajima'] : ['city'];
    }
    if (preg_match('/\A([^～〜]+)[～〜]([^～〜]+)\z/u',$section,$m) !== 1) { return []; }
    $from=trim($m[1]); $to=trim($m[2]);
    if ($from===$to) { return []; }
    // Shared boundary stop belongs to both physical lines; a section
    // ending there does not extend into the other line.
    $shared=['広電西広島','福島町','西観音町','観音町','天満町','小網町','土橋','十日市町','本川町','原爆ドーム前','紙屋町西'];
    $city2=array_merge($shared,['広島駅','稲荷町','銀山町','胡町','八丁堀','立町','紙屋町東']);
    $city3=array_merge($shared,['本通','袋町','中電前','市役所前','鷹野橋','日赤病院前','広電本社前']);
    $miyajima=['広電西広島','東高須','高須','古江','草津','草津南','商工センター入口','井口',
        '修大協創中高前','広電五日市','佐伯区役所前','楽々園','山陽女学園前','広電廿日市',
        '廿日市市役所前（平良）','宮内','JA広島病院前','地御前','阿品東','広電阿品','広電宮島口'];
    $east=['広島駅','稲荷町','銀山町','胡町','八丁堀','立町','紙屋町東'];
    $central=['紙屋町西','原爆ドーム前','本川町','十日市町','土橋'];
    $south=['本通','袋町','中電前','市役所前','鷹野橋','日赤病院前','広電本社前'];
    $port=['皆実町六丁目','広大附属学校前','県病院前','宇品二丁目','宇品三丁目','宇品四丁目','宇品五丁目','海岸通','元宇品口','広島港'];
    $yokogawa=['横川駅','横川一丁目','別院前','寺町','十日市町'];
    $eba=['土橋','舟入町','舟入本町','舟入幸町','舟入川口町','舟入南','江波'];
    $hijiyama=['比治山下','比治山橋','南区役所前','皆実町二丁目'];
    $cityStops=[
        '1'=>array_merge($east,$south,['御幸橋'],$port),
        '2'=>$city2,'3'=>$city3,
        '5'=>array_merge(['広島駅','稲荷町','松川町'],$hijiyama,$port),
        '6'=>array_merge($east,$central,$eba),
        '7'=>array_merge($yokogawa,['本川町','原爆ドーム前','紙屋町西'],$south,['御幸橋'],$port),
        '8'=>array_merge($yokogawa,$eba),
        // Official route overview says Hatchobori–Hakushima, whereas stop
        // guide includes Eba through service. Use only their intersection.
        '9'=>['八丁堀','女学院前','縮景園前','家庭裁判所前','白島'],
        'L'=>array_merge(['御幸橋','皆実町六丁目','段原一丁目','的場町','稲荷町','銀山町','胡町','八丁堀','立町','紙屋町東'],$south,$hijiyama),
    ];
    $targets=[];
    foreach ($systems as $system) {
        $city=$cityStops[$system];
        $stops=$system==='2'?array_merge($city,$miyajima):$city;
        if (!in_array($from,$stops,true) || !in_array($to,$stops,true)) { return []; }
        if (in_array($from,$city,true) && in_array($to,$city,true)) { $targets['city']=true; }
        elseif ($system==='2' && in_array($from,$miyajima,true) && in_array($to,$miyajima,true)) { $targets['miyajima']=true; }
        elseif ($system==='2') { $targets['city']=true; $targets['miyajima']=true; }
        else { return []; }
    }
    return array_keys($targets);
}

/**
 * Full-route bulletin for the official regular systems 1,2,3,5,6,7,8,9,L.
 * See https://www.hiroden.co.jp/train/route-guide/route-all.html.
 * Only system 2 traverses both city and Miyajima lines. The other systems
 * are city-only. Actual bulletin samples have verified 2 and 3; remaining
 * system combinations are fixture-tested until real reports are observed.
 * Heading-only, bus, unknown systems, ambiguous section or absent timestamp
 * cannot establish scope. Exact section names are candidate mappings.
 * Bulletin age is not feed freshness.
 */
function traffic_rail_hiroden_report_classification(string $body): array
{
    $source = traffic_rail_hiroden_candidates($body);
    $absenceStamp = $source['no_notice_at'] ?? $source['bus_only_at'];
    $rows = [];
    foreach (['city','miyajima'] as $id) {
        $rows[$id] = ['reported_status'=>'unknown','current_status'=>'unknown',
            'bulletin_updated_at'=>null,'scope_verified'=>false];
        if ($absenceStamp !== null) {
            $rows[$id]['publication_state'] = 'not_listed';
            $rows[$id]['publication_scope'] = 'all_trams';
            $rows[$id]['bulletin_updated_at'] = $absenceStamp;
            if ($source['bus_only_at'] !== null) { $rows[$id]['publication_basis'] = 'bus_only'; }
            $rows[$id]['scope_verified'] = true;
        }
    }
    foreach ($source['notice_candidates'] as $notice) {
        $fields = $notice['fields'];
        $routeText = $fields['路線番号'] ?? '';
        $stamp = $notice['updated_at_candidate'];
        if ($notice['heading_labels'] !== ['遅延電車運行案内']
            || !is_int($stamp)
            || !preg_match('/\A[12356789L](?:[ \t]+[12356789L])*\z/D',$routeText)) { continue; }
        $systems = preg_split('/[ \t]+/',$routeText);
        $section = $fields['区間'] ?? '';
        $targets = traffic_rail_hiroden_section_targets($systems,$section);
        foreach ($targets as $id) {
            $prior = $rows[$id]['bulletin_updated_at'];
            if ($prior === null || $stamp > $prior) {
                $rows[$id] = ['reported_status'=>'delayed','current_status'=>'unknown',
                    'bulletin_updated_at'=>$stamp,'scope_verified'=>true,
                    'publication_scope'=>$section==='全区間'?'full_system':'section'];
            }
        }
    }
    return ['provider_id'=>'hiroden_tram','diagnostic_only'=>true,'routes'=>$rows];
}
