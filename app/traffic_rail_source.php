<?php

declare(strict_types=1);

/**
 * V1.59 rail candidate sources. Internal development contract only.
 * These are NOT registered runtime feeds. Never interpolate a request value
 * into a URL or use candidate metadata as evidence of source permission.
 */
function traffic_rail_candidate_source(mixed $provider, mixed $feed): ?array
{
    if (!is_string($provider) || !is_string($feed)) { return null; }
    $sources = [
        'jr_west' => [
            'rail_master' => ['url'=>'https://www.train-guide.westjr.co.jp/api/v3/area_hiroshima_master.json',
                'format'=>'json','refresh_seconds'=>86400,'retain_seconds'=>172800],
            'rail_status' => ['url'=>'https://www.train-guide.westjr.co.jp/api/v3/area_hiroshima_trafficinfo.json',
                'format'=>'json','refresh_seconds'=>900,'retain_seconds'=>3600],
        ],
        'hiroden_tram' => [
            'rail_status' => ['url'=>'https://www.hiroden.co.jp/traffic/info/index.html',
                'format'=>'html','refresh_seconds'=>900,'retain_seconds'=>3600],
        ],
    ];
    $source = $sources[$provider][$feed] ?? null;
    if ($source === null) { return null; }
    return $source + ['enabled'=>false,'max_bytes'=>2*1024*1024,
        'retry_min_seconds'=>900,'connect_timeout_ms'=>3000,'total_timeout_ms'=>5000];
}

/** Bounded UTF-8 diagnostic input; never passed through to the public API. */
function traffic_rail_candidate_body(string $body): string
{
    if ($body === '' || strlen($body) > 2*1024*1024 || preg_match('//u', $body) !== 1
        || str_contains($body, "\0")) {
        throw new RuntimeException('Invalid rail sample body.');
    }
    if (str_starts_with($body, "\xef\xbb\xbf")) { $body = substr($body, 3); }
    if ($body === '') { throw new RuntimeException('Empty rail sample.'); }
    return $body;
}

/** Reject duplicate decoded object keys, including equivalent escaped keys.
 * Native json_decode validates syntax and depth before this structural scan.
 */
function traffic_rail_reject_duplicate_json_keys(string $body): void
{
    $pattern = <<<'REGEX'
~"(?:[^"\\]++|\\.)*+"|[{}\[\]]~s
REGEX;
    $stack = []; $offset = 0; $keys = 0;
    while (($matched=preg_match($pattern,$body,$m,PREG_OFFSET_CAPTURE,$offset)) === 1) {
        [$token,$start] = $m[0];
        $offset = $start+strlen($token);
        if ($token === '{' || $token === '[') {
            $stack[] = $token === '{' ? [] : null;
        } elseif ($token === '}' || $token === ']') {
            array_pop($stack);
        } elseif ($stack !== [] && is_array($stack[count($stack)-1])
            && ($body[$offset+strspn($body," \t\r\n",$offset)] ?? '') === ':') {
            $key = json_decode($token,true,2,JSON_THROW_ON_ERROR);
            $i = count($stack)-1;
            if (isset($stack[$i][$key]) || ++$keys > 50000) {
                throw new RuntimeException('Duplicate or excessive rail JSON keys.');
            }
            $stack[$i][$key] = true;
        }
    }
    if ($matched === false || $stack !== []) { throw new RuntimeException('Rail JSON key scan failed.'); }
}

/** Bounded JSON parsing with unambiguous object keys. */
function traffic_rail_jr_lines(string $body): array
{
    try {
        $body = traffic_rail_candidate_body($body);
        $decoded = json_decode($body, false, 32, JSON_THROW_ON_ERROR);
        traffic_rail_reject_duplicate_json_keys($body);
    } catch (JsonException) {
        throw new RuntimeException('Invalid rail JSON.');
    }
    if (!$decoded instanceof stdClass || !($decoded->lines ?? null) instanceof stdClass) {
        throw new RuntimeException('Missing rail lines object.');
    }
    $lines = get_object_vars($decoded->lines);
    if (count($lines) > 256) { throw new RuntimeException('Too many rail lines.'); }
    foreach ($lines as $key=>$entry) {
        if (preg_match('/\A[A-Za-z0-9_-]{1,96}\z/D', (string)$key) !== 1 || !$entry instanceof stdClass) {
            throw new RuntimeException('Invalid rail line entry.');
        }
    }
    return $lines;
}

/** Only bounded plain diagnostic strings; no markup, URL or code is interpreted. */
function traffic_rail_candidate_text(mixed $value, int $max = 512): ?string
{
    if (!is_string($value) || strlen($value) > $max || preg_match('//u',$value) !== 1
        || preg_match('/[\x00-\x1f\x7f]/', $value) === 1) { return null; }
    return $value;
}

/**
 * Candidate line matches from an unverified upstream contract.
 * Never infer normal service from absence, or map an upstream mark to status.
 */
function traffic_rail_jr_candidates(string $masterBody, string $statusBody): array
{
    $master = traffic_rail_jr_lines($masterBody);
    $status = traffic_rail_jr_lines($statusBody);
    $names = ['sanyo_hiroshima'=>['山陽線','山陽本線'],'kure'=>['呉線'],
        'kabe'=>['可部線'],'geibi'=>['芸備線']];
    $routes = [];
    foreach ($names as $route=>$aliases) {
        $matches = [];
        foreach ($master as $key=>$line) {
            if (!in_array($line->name ?? null,$aliases,true)) { continue; }
            $report = $status[$key] ?? null;
            $matches[] = ['upstream_id'=>(string)$key,
                'range'=>traffic_rail_candidate_text($line->range ?? null),
                'report_present'=>$report !== null,
                'status_sample'=>traffic_rail_candidate_text($report->status ?? null),
                'mark_sample'=>is_int($report->mark ?? null) ? $report->mark : null];
        }
        $routes[$route] = ['status'=>'unknown','mapping_verified'=>false,'candidates'=>$matches];
    }
    return ['provider_id'=>'jr_west','diagnostic_only'=>true,'routes'=>$routes];
}

/** Visible text of a structural cell; ignore scripts/styles/templates/nested tables. */
function traffic_rail_html_cell_text(DOMElement $cell): ?string
{
    $text = '';
    $walk = static function (DOMNode $node, int $depth) use (&$walk,&$text): void {
        if ($depth > 32 || strlen($text) > 4096) { throw new RuntimeException('Rail HTML cell limit.'); }
        if ($node instanceof DOMElement) {
            $tag = strtolower($node->tagName);
            if (in_array($tag,['script','style','template','noscript','table'],true)
                || $node->hasAttribute('hidden') || $node->getAttribute('aria-hidden') === 'true') { return; }
            if ($tag === 'br') { $text .= ' '; }
        }
        if ($node instanceof DOMText) { $text .= $node->nodeValue; return; }
        foreach ($node->childNodes as $child) { $walk($child,$depth+1); }
    };
    $walk($cell,0);
    if (strlen($text) > 4096) { throw new RuntimeException('Rail HTML cell limit.'); }
    $normalized = preg_replace('/\s+/u',' ',trim($text));
    return traffic_rail_candidate_text($normalized,4096);
}

function traffic_rail_hiroden_timestamp(string $text): ?int
{
    $date = DateTimeImmutable::createFromFormat('!Y/n/j G:i',$text,new DateTimeZone('Asia/Tokyo'));
    $errors = DateTimeImmutable::getLastErrors();
    return $date !== false && ($errors === false || (!$errors['warning_count'] && !$errors['error_count']))
        ? $date->getTimestamp() : null;
}

/** Only the dated, visible no-notice paragraph is positive publication evidence. */
function traffic_rail_hiroden_no_notice(DOMXPath $xp, string $visible, string $body): ?int
{
    $nodes = $xp->query('//p[contains(concat(" ",normalize-space(@class)," ")," unkou-normal ")]');
    if (!$nodes || $nodes->length !== 1) { return null; }
    $p = $nodes->item(0);
    if (!$xp->evaluate('boolean('.$visible.' and not(ancestor-or-self::*[@style]) and count(*)=1 and br)',$p)
        || stripos($body,'</p>') === false) {
        return null;
    }
    // The official page reuses the marker. Inspect the bulletin area following this paragraph.
    if (preg_match('/<!--\s*(?:NO|ALL) INFO (?:START|ENDED)\s*-->/u',$body)) {
        $start = $xp->query('following::comment()[normalize-space(.)="ALL INFO START"][1]',$p)->item(0);
        $end = $start?->nextSibling;
        while ($end instanceof DOMText && trim($end->nodeValue) === '') { $end = $end->nextSibling; }
        if (!$end instanceof DOMComment || trim($end->nodeValue) !== 'ALL INFO ENDED') { return null; }
    }
    $text = traffic_rail_html_cell_text($p) ?? '';
    if (!preg_match('/\A\s*(\d{4}\/\d{1,2}\/\d{1,2})\s+(\d{1,2}:\d{2})\s+現在お知らせする情報はありません。\s*\z/u',$text,$m)) {
        return null;
    }
    $stamp = traffic_rail_hiroden_timestamp($m[1].' '.$m[2]);
    return $stamp > 0 ? $stamp : null;
}

/** Parse structural bulletin cells separately from the explicit no-notice layout. */
function traffic_rail_hiroden_candidates(string $body): array
{
    $body = traffic_rail_candidate_body($body);
    if (!class_exists(DOMDocument::class)) { throw new RuntimeException('DOM extension unavailable.'); }
    if (preg_match('/<!ENTITY\b/i',$body) === 1) { throw new RuntimeException('Unexpected HTML entity declaration.'); }
    $dom = new DOMDocument();
    $old = libxml_use_internal_errors(true);
    try {
        if (!$dom->loadHTML('<?xml encoding="UTF-8">' . $body, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)) {
            throw new RuntimeException('Invalid rail HTML.');
        }
    } finally {
        libxml_clear_errors();
        libxml_use_internal_errors($old);
    }
    $xp = new DOMXPath($dom);
    $visible = "not(ancestor-or-self::*[@hidden or @aria-hidden='true' or self::template or self::noscript])";
    $tables = $xp->query('//table[not(ancestor::table) and '.$visible.']');
    if ($tables === false || $tables->length > 128) { throw new RuntimeException('Rail HTML table limit.'); }
    $reports = [];
    $busNotice = false;
    foreach ($tables as $table) {
        $rows = $xp->query('./tr | ./thead/tr | ./tbody/tr | ./tfoot/tr',$table);
        if ($rows === false || $rows->length > 256) { throw new RuntimeException('Rail HTML row limit.'); }
        $heading = '';
        $headingLabels = [];
        $timestampRows = [];
        $fields = [];
        foreach ($rows as $row) {
            if ($xp->evaluate('boolean('.$visible.')',$row) !== true) { continue; }
            $cells = $xp->query('./th | ./td',$row);
            if ($cells === false || $cells->length > 32) { throw new RuntimeException('Rail HTML column limit.'); }
            $values = [];
            foreach ($cells as $cell) { $values[] = traffic_rail_html_cell_text($cell) ?? ''; }
            $joined = implode(' ',$values);
            // The real bulletin may place its date in a separate header row.
            // Do not extract dates from free-text detail fields.
            if (count($values) !== 2 || !in_array($values[0],['路線番号','区間','事由','詳細・備考'],true)) {
                $timestampRows[] = $joined;
                if (str_contains($joined,'電車運行案内') || str_contains($joined,'バス運行案内')) {
                    $heading .= ' ' . $joined;
                }
                foreach ($values as $value) {
                    $label = trim(preg_replace('/\d{4}\/\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2}\s*更新/u','',$value) ?? '');
                    if (preg_match('/\A(?:遅延)?(?:電車|バス)運行案内\z/u',$label)) { $headingLabels[$label] = true; }
                }
            }
            if (count($values) === 2 && in_array($values[0],['路線番号','区間','事由','詳細・備考'],true)) {
                if (array_key_exists($values[0],$fields)) { throw new RuntimeException('Duplicate rail notice field.'); }
                $fields[$values[0]] = $values[1];
            }
        }
        if (!str_contains($heading,'電車運行案内') && (isset($headingLabels['遅延バス運行案内']) || isset($headingLabels['バス運行案内']))) {
            $busNotice = true;
        }
        if (!str_contains($heading,'電車運行案内') || str_contains($heading,'バス運行案内')) { continue; }
        preg_match_all('/(\d{4}\/\d{1,2}\/\d{1,2})\s+(\d{1,2}:\d{2})\s*更新/u',implode(' ',$timestampRows),$matches,PREG_SET_ORDER);
        $dates = array_values(array_unique(array_map(static fn($m)=>$m[1].' '.$m[2],$matches)));
        $stamp = count($dates) === 1 ? traffic_rail_hiroden_timestamp($dates[0]) : null;
        $reports[] = ['updated_at_candidate'=>$stamp,'fields'=>$fields,'status'=>'unknown',
            'heading'=>trim($heading),'heading_labels'=>array_keys($headingLabels)];
    }
    return ['provider_id'=>'hiroden_tram','diagnostic_only'=>true,'status'=>'unknown',
        'mapping_verified'=>false,'notice_candidates'=>$reports,'bus_notice'=>$busNotice,
        'no_notice_at'=>$tables->length === 0 ? traffic_rail_hiroden_no_notice($xp,$visible,$body) : null];
}

/** Candidate shape validation, not proof of current service or source freshness. */
function traffic_rail_validate_candidate_body(string $format, string $body, ?int $retrievedAt = null): void
{
    if ($format === 'json') { traffic_rail_jr_lines($body); return; }
    if ($format === 'html') {
        $result = traffic_rail_hiroden_candidates($body);
        if ($result['notice_candidates'] !== [] || $result['bus_notice']
            || ($result['no_notice_at'] !== null && ($retrievedAt === null || $result['no_notice_at'] <= $retrievedAt))) { return; }
    }
    throw new RuntimeException('Unverified rail source shape.');
}
