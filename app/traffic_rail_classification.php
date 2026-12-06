<?php

declare(strict_types=1);

require_once __DIR__.'/traffic_rail_source.php';

/**
 * Classify published report content, NOT current service. Derived from
 * 2026-12-06 hosted acquisition evidence. Never called from runtime API.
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
                '遅延','列車遅延','一部列車遅延' => 'delayed',
                '運転見合わせ','運転見合せ' => 'suspended',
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
 * Full-route bulletin for the official regular systems 1,2,3,5,6,7,8,9,L.
 * See https://www.hiroden.co.jp/train/route-guide/route-all.html.
 * Only system 2 traverses both city and Miyajima lines. The other systems
 * are city-only. Actual bulletin samples have verified 2 and 3; remaining
 * system combinations are fixture-tested until real reports are observed.
 * Heading-only, bus, unknown systems, partial section or absent timestamp
 * cannot establish scope. Bulletin age is not feed freshness.
 */
function traffic_rail_hiroden_report_classification(string $body): array
{
    $source = traffic_rail_hiroden_candidates($body);
    $rows = [];
    foreach (['city','miyajima'] as $id) {
        $rows[$id] = ['reported_status'=>'unknown','current_status'=>'unknown',
            'bulletin_updated_at'=>null,'scope_verified'=>false];
    }
    foreach ($source['notice_candidates'] as $notice) {
        $fields = $notice['fields'];
        $routeText = $fields['路線番号'] ?? '';
        $stamp = $notice['updated_at_candidate'];
        if ($notice['heading_labels'] !== ['遅延電車運行案内']
            || ($fields['区間'] ?? null) !== '全区間'
            || !is_int($stamp)
            || !preg_match('/\A[12356789L](?:[ \t]+[12356789L])*\z/D',$routeText)) { continue; }
        $systems = preg_split('/[ \t]+/',$routeText);
        $targets = in_array('2',$systems,true) ? ['city','miyajima'] : ['city'];
        foreach ($targets as $id) {
            $prior = $rows[$id]['bulletin_updated_at'];
            if ($prior === null || $stamp > $prior) {
                $rows[$id] = ['reported_status'=>'delayed','current_status'=>'unknown',
                    'bulletin_updated_at'=>$stamp,'scope_verified'=>true];
            }
        }
    }
    return ['provider_id'=>'hiroden_tram','diagnostic_only'=>true,'routes'=>$rows];
}
