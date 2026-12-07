<?php

declare(strict_types=1);
$root=dirname(__DIR__);
require $root.'/app/common/common_conf.php';
require $root.'/app/disaster_source.php';

function jma_check(bool $ok,string $label): void {
    if (!$ok) throw new RuntimeException('FAIL: '.$label);
    echo "PASS: $label\n";
}
function jma_fixture_feed(int $stamp,string $detail,bool $empty=false): string {
    $t=gmdate('c',$stamp);
    return '<feed xmlns="'.JMA_ATOM_NS.'"><updated>'.$t.'</updated>'.($empty?'':'<entry><title>震源・震度に関する情報</title><updated>'.$t.'</updated><link href="'.$detail.'"/></entry>').'</feed>';
}
function jma_fixture_detail(int $stamp,string $status='通常'): string {
    return '<Report xmlns="'.JMA_REPORT_NS.'"><Control><Title>震源・震度に関する情報</Title><DateTime>'.gmdate('c',$stamp).'</DateTime><Status>'.$status.'</Status></Control><Head xmlns="http://xml.kishou.go.jp/jmaxml1/informationBasis1/"/><Body xmlns="http://xml.kishou.go.jp/jmaxml1/body/seismology1/"/></Report>';
}
function jma_expect_invalid(callable $f,string $label): void {
    try {$f();} catch (RuntimeException|InvalidArgumentException) {jma_check(true,$label);return;}
    jma_check(false,$label);
}
$now=time();$start=$now;$dir=sys_get_temp_dir().'/jma-test-'.bin2hex(random_bytes(8));
$feed=JMA_XML_BASE.'feed/eqvol.xml';$regular=JMA_XML_BASE.'feed/regular.xml';
$detail=JMA_XML_BASE.'data/20261207000000_0_VXSE53_270000.xml';
$long=JMA_XML_BASE.'feed/regular_l.xml';
$calls=0;$mode='ok';$stamp=$now;$nested=null;
$clock=static function()use(&$now){return $now;};
$fetch=static function($url)use(&$calls,&$mode,&$stamp,$detail,&$nested){
    $calls++;
    if ($mode==='nested') {$nested(); }
    if ($mode==='429') return jma_xml_failure('http_status',429,'1200');
    if ($mode==='503') return jma_xml_failure('http_status',503);
    if ($mode==='broken') return ['ok'=>true,'status'=>200,'body'=>'<html>blocked</html>'];
    $body=jma_xml_policy($url)['kind']==='detail'?jma_fixture_detail($stamp):jma_fixture_feed($stamp,$detail);
    return ['ok'=>true,'status'=>200,'body'=>$body];
};
$cache=new JmaXmlCache($dir,$clock,$fetch);
try {
    foreach(jma_feed_names() as $name)jma_check(jma_xml_policy(JMA_XML_BASE.'feed/'.$name)!==null,'registered feed '.$name);
    foreach(['https://example.com/a.xml',JMA_XML_BASE.'feed/other.xml',JMA_XML_BASE.'feed/eqvol.xml?x=1',JMA_XML_BASE.'data/../../a.xml',str_replace('https:','http:',$detail),$detail.'#x'] as $url)jma_check($cache->get($url)['state']==='unsupported'&&$calls===0,'reject noncanonical source');
    $resolver=static fn($host)=>['93.184.216.34'];
    $transport=static function($r)use($detail,$start){
        jma_check($r['user_agent']===APP_HTTP_USER_AGENT&&$r['max_bytes']===16777216&&$r['port']===443,'existing UA and dedicated long-feed limit');
        return ['ok'=>true,'status'=>200,'body'=>jma_fixture_feed($start,$detail),'content_type'=>'text/xml'];
    };
    jma_check(jma_xml_fetch($long,$resolver,$transport)['ok'],'safe fixed transport');
    jma_check(!jma_xml_fetch($long,static fn($h)=>['127.0.0.1'],static fn($r)=>throw new LogicException('unexpected transport'))['ok'],'SSRF denied');
    jma_check(jma_xml_fetch($long,$resolver,static fn($r)=>['ok'=>true,'status'=>302,'body'=>'','content_type'=>'text/xml'])['error_code']==='redirect_not_allowed','redirect denied');
    jma_check(jma_xml_fetch($long,$resolver,static fn($r)=>['ok'=>true,'status'=>200,'body'=>'<html/>','content_type'=>'text/html'])['error_code']==='invalid_content_type','HTML denied');
    jma_check(jma_parse_feed(jma_fixture_feed($now,$detail,true),$feed)['entries']===[],'valid empty feed distinguished');
    jma_expect_invalid(fn()=>jma_parse_feed('<!DOCTYPE feed [<!ENTITY x SYSTEM "file:///etc/passwd">]><feed/>',$feed),'DTD rejected');
    jma_expect_invalid(fn()=>jma_parse_feed('<feed xmlns="urn:wrong"/>',$feed),'wrong namespace rejected');
    jma_expect_invalid(fn()=>jma_parse_feed(jma_fixture_feed($now,'https://example.invalid/a.xml'),$feed),'malformed entry rejected');
    jma_check(jma_detail_metadata(jma_fixture_detail($now,'試験'),$detail)['control_status']==='試験','test status kept distinct');
    jma_check(count(jma_parse_feed(jma_fixture_feed($now,$detail),$feed)['entries'])===1,'valid entry with namespace-qualified Atom elements');
    $r=$cache->get($feed);echo 'CACHE_FIRST '.json_encode(array_diff_key($r,['body'=>true])).PHP_EOL;jma_check($r['state']==='refreshed'&&$r['fetched_at']===$now&&$calls===1,'first refresh and metadata');
    $other=new JmaXmlCache($dir,$clock,$fetch);
    jma_check($other->get($feed)['state']==='hit'&&$calls===1,'shared cache across instances');
    jma_check(jma_earthquake_cached_fetch($feed,1048576,$other)['ok']&&$calls===1,'Earthquake adapter uses same cache');
    jma_check(!$other->get($feed)['error_code'],'successful hit');
    $now+=59;jma_check($other->get($feed)['state']==='hit'&&$calls===1,'60 second minimum polling');
    $now++;$stamp=$now;$mode='nested';
    $nested=static function()use($other,$regular){jma_check($other->get($regular)['state']==='busy','host lock prevents concurrent upstream I/O');};
    jma_check($cache->get($feed)['state']==='refreshed'&&$calls===2,'refresh after interval');
    $mode='ok';
    jma_check($cache->get($detail)['state']==='refreshed'&&$other->get($detail)['state']==='hit'&&$calls===3,'immutable detail shared');
    $now+=60;$mode='429';
    $r=$cache->get($feed);jma_check($r['state']==='refresh_failed'&&$r['body']!==null&&$r['retry_at']===$now+1200&&$calls===4,'429 stale and Retry-After');
    jma_check($cache->get($regular)['state']==='backoff'&&$calls===4,'host-wide Retry-After');
    jma_check(!jma_earthquake_cached_fetch($feed,1048576,$other)['ok']&&$calls===4,'stale raw data never reported as successful Earthquake fetch');
    $now+=1200;$mode='broken';
    jma_check($cache->get($feed)['state']==='refresh_failed'&&$calls===5,'invalid XML does not overwrite valid cache');
    $now+=300;$mode='ok';$stamp=$start;
    jma_check($cache->get($feed)['state']==='refresh_failed'&&$calls===6,'source timestamp regression rejected');
    $now+=900;$stamp=$now;
    jma_check($cache->get($feed)['state']==='refreshed'&&$calls===7,'recovery after backoff');
    jma_check($cache->get($long)['state']==='refreshed'&&$calls===8,'long feed acquired');
    $now+=3599;jma_check($cache->get($long)['state']==='hit'&&$calls===8,'long feed one-hour cache');
    $now++;$stamp=$now;jma_check($cache->get($long)['state']==='refreshed'&&$calls===9,'long feed interval expiry');
    $source=new DisasterSource($cache);
    jma_expect_invalid(fn()=>$source->detail($detail),'detail must be discovered in a validated feed');
    $indexed=$source->feed('eqvol.xml');
    jma_check($indexed['data_status']==='retrieved'&&$indexed['entries'][0]['url']===$detail,'internal source exposes validated index');
    $n=$calls;
    $d=$source->detail($detail);
    jma_check($d['data_status']==='retrieved'&&$d['control_status']==='通常'&&$calls===$n,'source detail uses shared cache');
    $state=json_decode(file_get_contents($dir.'/retry.json'),true,8,JSON_THROW_ON_ERROR);
    $state['bytes']=JmaXmlCache::MAX_DAILY_BYTES;
    file_put_contents($dir.'/retry.json',json_encode($state,JSON_THROW_ON_ERROR));
    jma_check($cache->get($regular)['state']==='budget_exhausted'&&$calls===$n,'daily budget stops new network request');
    jma_check($cache->get($detail)['state']==='hit'&&$calls===$n,'daily budget preserves cache hits');
    $now=(intdiv($now,86400)+1)*86400;$stamp=$now;
    jma_check($cache->get($regular)['state']==='refreshed'&&$calls===$n+1,'daily budget resets on next UTC day');
    $n=$calls;
    file_put_contents($dir.'/retry.json','broken');
    jma_check($cache->get($regular)['state']==='cache_error'&&$calls===$n,'corrupt retry state fails closed');
    jma_check((fileperms($dir)&0777)===0700&&(fileperms($dir.'/feed-eqvol.cache')&0777)===0600,'private permissions');
} finally {
    foreach(glob($dir.'/*')?:[] as $p)@unlink($p);
    @rmdir($dir);
}
echo "PASS: D2 shared JMA source cache\n";
