<?php

declare(strict_types=1);

require_once __DIR__.'/validation.php';
require_once __DIR__.'/url_normalizer.php';
require_once __DIR__.'/http_fetch.php';

const JMA_XML_HOST='www.data.jma.go.jp';
const JMA_XML_BASE='https://www.data.jma.go.jp/developer/xml/';
const JMA_ATOM_NS='http://www.w3.org/2005/Atom';
const JMA_REPORT_NS='http://xml.kishou.go.jp/jmaxml1/';

function jma_feed_names(): array
{
    return ['regular.xml','extra.xml','eqvol.xml','regular_l.xml','extra_l.xml','eqvol_l.xml'];
}

/** Fixed feed names and canonical published filenames, not user URLs. */
function jma_xml_policy(mixed $url): ?array
{
    if (!is_string($url) || strlen($url)>256 || !str_starts_with($url,JMA_XML_BASE)) { return null; }
    $path=substr($url,strlen(JMA_XML_BASE));
    if (str_starts_with($path,'feed/') && in_array(substr($path,5),jma_feed_names(),true)) {
        $long=str_ends_with($path,'_l.xml');
        return ['kind'=>'feed','key'=>substr($path,5,-4),'max_bytes'=>($long?16:4)*1024*1024,
            'refresh_seconds'=>$long?3600:60,'retain_seconds'=>$long?86400:3600];
    }
    if (preg_match('~\Adata/[0-9]{14}_[0-9]+_[A-Z]{4}[0-9]{2}_[0-9]{6}\.xml\z~D',$path)!==1) { return null; }
    return ['kind'=>'detail','key'=>hash('sha256',$url),'max_bytes'=>8*1024*1024,
        'refresh_seconds'=>604800,'retain_seconds'=>604800];
}

function jma_xml_failure(string $code,int $status=0,?string $retryAfter=null): array
{
    return ['ok'=>false,'status'=>$status,'body'=>'','error_code'=>$code,'retry_after'=>$retryAfter];
}

/** One validated GET; no redirects, no retries, no global RSS limit changes. */
function jma_xml_fetch(string $url,?callable $resolver=null,?callable $transport=null): array
{
    $policy=jma_xml_policy($url);
    if ($policy===null) { return jma_xml_failure('invalid_target'); }
    try {
        $target=app_validate_fetch_target($url,$resolver);
        if (($target['ok']??false)!==true) {
            $code=$target['error_code']??'';
            return jma_xml_failure(in_array($code,['dns_failed','non_public_address'],true)?$code:'invalid_target');
        }
        if ($target['url']!==$url || $target['host']!==JMA_XML_HOST || $target['scheme']!=='https' || $target['port']!==443) {
            return jma_xml_failure('invalid_target');
        }
        $request=['url'=>$url,'host'=>JMA_XML_HOST,'port'=>443,'ip'=>$target['ips'][0],
            'max_bytes'=>$policy['max_bytes'],'connect_timeout_ms'=>min(3000,APP_HTTP_CONNECT_TIMEOUT_MS),
            'total_timeout_ms'=>6000,'user_agent'=>APP_HTTP_USER_AGENT,
            'accept'=>'application/atom+xml, application/xml, text/xml','request_headers'=>[]];
        if (!app_curl_request_target_valid($request)) { return jma_xml_failure('invalid_target'); }
        $r=($transport??'app_curl_single_hop')($request);
    } catch (Throwable) { return jma_xml_failure('transport_error'); }
    if (!is_array($r) || !is_int($r['status']??null) || $r['status']<0 || $r['status']>599) {
        return jma_xml_failure('transport_error');
    }
    $status=$r['status']; $retry=feed_clean_retry_after($r['retry_after']??null);
    if (($r['ok']??false)!==true) {
        $code=$r['error_code']??'';
        return jma_xml_failure(in_array($code,['response_too_large','timeout','dns_failed','tls_error','curl_unavailable','client_configuration_failed'],true)?$code:'transport_error',$status,$retry);
    }
    if ($status>=300 && $status<400) { return jma_xml_failure('redirect_not_allowed',$status); }
    if ($status!==200) { return jma_xml_failure('http_status',$status,$retry); }
    $mime=strtolower(trim(explode(';',is_string($r['content_type']??null)?$r['content_type']:'',2)[0]));
    if (!in_array($mime,['text/xml','application/xml','application/atom+xml'],true)) { return jma_xml_failure('invalid_content_type',$status); }
    $body=$r['body']??null;
    if (!is_string($body)||$body==='') { return jma_xml_failure('invalid_body',$status); }
    if (strlen($body)>$policy['max_bytes']) { return jma_xml_failure('response_too_large',$status); }
    return ['ok'=>true,'status'=>200,'body'=>$body,'error_code'=>'','retry_after'=>null];
}

/** UTF-8 only, no DTD/entity expansion, network or external references. */
function jma_xml_document(string $body,array $policy): SimpleXMLElement
{
    if ($body==='' || strlen($body)>$policy['max_bytes'] || str_contains($body,"\0")
        || preg_match('//u',$body)!==1 || preg_match('/<!\s*(?:DOCTYPE|ENTITY)\b/i',$body)!==0
        || preg_match('/<\?xml\s[^?]*encoding\s*=\s*["\'](?!UTF-8["\'])/i',$body)!==0
        || !function_exists('simplexml_load_string')) {
        throw new RuntimeException('Invalid JMA XML.');
    }
    $old=libxml_use_internal_errors(true);
    try {
        $x=simplexml_load_string($body,SimpleXMLElement::class,LIBXML_NONET);
        if ($x===false) { throw new RuntimeException('Invalid JMA XML.'); }
        $ns=$policy['kind']==='feed'?JMA_ATOM_NS:JMA_REPORT_NS;
        $name=$policy['kind']==='feed'?'feed':'Report';
        $x->registerXPathNamespace('jma',$ns);
        if (count($x->xpath('/jma:'.$name)?:[])!==1) { throw new RuntimeException('Unexpected JMA XML root.'); }
        return $x;
    } finally { libxml_clear_errors();libxml_use_internal_errors($old); }
}

function jma_timestamp(mixed $value): ?int
{
    if (!is_string($value) || preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|[+-][0-9]{2}:[0-9]{2})\z/D',$value)!==1) { return null; }
    try {
        $dt=new DateTimeImmutable($value);
        $errors=DateTimeImmutable::getLastErrors();
        if (is_array($errors)&&($errors['warning_count']||$errors['error_count'])) { return null; }
        return $dt->getTimestamp();
    } catch (Exception) { return null; }
}

/** Index published Atom entries, preserving official title, time and opaque filename.
 * Empty valid feeds are distinct from invalid XML. A malformed entry is not silently dropped.
 */
function jma_parse_feed(string $body,string $url): array
{
    $policy=jma_xml_policy($url);
    if ($policy===null||$policy['kind']!=='feed') { throw new InvalidArgumentException('Invalid JMA feed.'); }
    $x=jma_xml_document($body,$policy);
    $a=$x->children(JMA_ATOM_NS);
    $updated=jma_timestamp((string)$a->updated);
    if ($updated===null || count($a->entry)>25000) { throw new RuntimeException('Invalid JMA feed metadata.'); }
    $entries=[];
    foreach ($a->entry as $entry) {
        $entry=$entry->children(JMA_ATOM_NS);
        $stamp=jma_timestamp((string)$entry->updated);
        $title=trim((string)$entry->title);
        $link=null;
        foreach ($entry->link as $l) {
            $candidate=(string)$l->attributes()['href'];
            if ((jma_xml_policy($candidate)['kind']??null)==='detail') { $link=$candidate;break; }
        }
        if ($stamp===null||$title===''||strlen($title)>1024||$link===null
            || preg_match('/_([A-Z]{4}[0-9]{2})_([0-9]{6})\.xml$/D',$link,$m)!==1) {
            throw new RuntimeException('Invalid JMA entry.');
        }
        if (isset($entries[$link])&&($entries[$link]['updated_at']!==$stamp||$entries[$link]['title']!==$title)) {
            throw new RuntimeException('Conflicting JMA entry.');
        }
        $entries[$link]=['url'=>$link,'code'=>$m[1],'office_code'=>$m[2],'title'=>$title,'updated_at'=>$stamp];
    }
    return ['updated_at'=>$updated,'entries'=>array_values($entries)];
}

/** Validate details without interpreting warning state or declaring safety. */
function jma_detail_metadata(string $body,string $url): array
{
    $policy=jma_xml_policy($url);
    if ($policy===null||$policy['kind']!=='detail') { throw new InvalidArgumentException('Invalid JMA detail.'); }
    $x=jma_xml_document($body,$policy);
    $r=$x->children(JMA_REPORT_NS);
    $control=$r->Control;
    $stamp=jma_timestamp((string)$control->DateTime);
    $status=(string)$control->Status;
    if ($stamp===null||trim((string)$control->Title)===''||!in_array($status,['通常','訓練','試験'],true)
        || count($x->xpath('/*[local-name()="Report"]/*[local-name()="Head"]')?:[])!==1
        || count($x->xpath('/*[local-name()="Report"]/*[local-name()="Body"]')?:[])!==1) {
        throw new RuntimeException('Invalid JMA detail metadata.');
    }
    return ['updated_at'=>$stamp,'control_status'=>$status];
}
