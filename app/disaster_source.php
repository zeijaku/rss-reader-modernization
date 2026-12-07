<?php

declare(strict_types=1);

require_once __DIR__.'/jma_xml_cache.php';
require_once __DIR__.'/disaster.php';

/** D2 internal acquisition boundary. No public endpoint or user-provided URLs. */
final class DisasterSource
{
    private JmaXmlCache $cache;
    private array $published=[];

    public function __construct(?JmaXmlCache $cache=null,private ?float $deadline=null) { $this->cache=$cache??new JmaXmlCache(); }
    public function timeAvailable(): bool { return $this->deadline===null||microtime(true)<$this->deadline; }
    private function budgetMetadata(): array {
        return ['state'=>'budget_exhausted','data_status'=>'unknown','fetched_at'=>null,'source_updated_at'=>null,'retry_at'=>0,'error_code'=>'request_time_limit'];
    }

    private function metadata(array $r): array
    {
        $fresh=in_array($r['state'],['hit','refreshed'],true);
        return ['state'=>$r['state'],'data_status'=>$fresh?'retrieved':(is_string($r['body'])?'stale':'unknown'),
            'fetched_at'=>$r['fetched_at'],'source_updated_at'=>$r['source_updated_at'],'retry_at'=>$r['retry_at'],
            'error_code'=>$r['error_code']];
    }

    /** Fetch one source on demand; an empty valid Atom feed is not a safety statement. */
    public function feed(string $name): array
    {
        if (!in_array($name,jma_feed_names(),true)) { throw new InvalidArgumentException('Unknown JMA feed.'); }
        if(!$this->timeAvailable())return $this->budgetMetadata()+['entries'=>null];
        $url=JMA_XML_BASE.'feed/'.$name;
        $r=$this->cache->get($url);$meta=$this->metadata($r);
        if (!is_string($r['body'])) { return $meta+['entries'=>null]; }
        try {
            $p=jma_parse_feed($r['body'],$url);
            foreach ($p['entries'] as $e) { $this->published[$e['url']]=true; }
            return $meta+['entries'=>$p['entries']];
        } catch (RuntimeException|InvalidArgumentException) {
            return array_replace($meta,['data_status'=>'unknown','error_code'=>'invalid_xml','entries'=>null]);
        }
    }

    public function publishRegionCatalog(array $snapshot): bool
    {
        if(!isset($this->published[$snapshot['source_url']??'']))return false;
        return $this->cache->publishRegionCatalog($snapshot);
    }

    /** A detail must have been discovered from a validated Atom index in this instance. */
    public function detail(string $url): array
    {
        if (!isset($this->published[$url])) { throw new InvalidArgumentException('JMA detail was not discovered in a feed.'); }
        if(!$this->timeAvailable())return $this->budgetMetadata()+['xml'=>null,'control_status'=>null];
        $r=$this->cache->get($url);$meta=$this->metadata($r);
        if (!is_string($r['body'])) { return $meta+['xml'=>null,'control_status'=>null]; }
        try {
            $p=jma_detail_metadata($r['body'],$url);
            return $meta+['xml'=>$r['body'],'control_status'=>$p['control_status']];
        } catch (RuntimeException|InvalidArgumentException) {
            return array_replace($meta,['data_status'=>'unknown','error_code'=>'invalid_xml','xml'=>null,'control_status'=>null]);
        }
    }
}

/** Rebuild the region snapshot from a normal national VPWS50, without modifying live settings.
 * Activation/reconciliation of an updated catalog belongs to the warning state integration.
 */
function disaster_region_snapshot_from_report(string $xml,string $url): array
{
    if (preg_match('/_VPWS50_[0-9]{6}\.xml$/D',$url)!==1||jma_detail_metadata($xml,$url)['control_status']!=='通常') {
        throw new RuntimeException('Not a normal aggregate report.');
    }
    $x=jma_xml_document($xml,jma_xml_policy($url));
    $h='http://xml.kishou.go.jp/jmaxml1/informationBasis1/';
    $m='http://xml.kishou.go.jp/jmaxml1/body/meteorology1/';
    $x->registerXPathNamespace('r',JMA_REPORT_NS);$x->registerXPathNamespace('h',$h);$x->registerXPathNamespace('m',$m);
    $reported=(string)($x->xpath('/r:Report/h:Head/h:ReportDateTime')[0]??'');
    if (jma_timestamp($reported)===null) { throw new RuntimeException('Aggregate report time invalid.'); }
    $scopes=array_flip(array_map(static fn($s)=>'気象警報・注意報（'.$s.'）',disaster_region_scopes()));
    $rows=[];$counts=[];
    foreach ($x->xpath('/r:Report/m:Body/m:Warning')?:[] as $warning) {
        $scope=$scopes[(string)$warning->attributes()['type']]??null;
        if ($scope===null) { continue; }
        $warning->registerXPathNamespace('m',$m);
        foreach ($warning->xpath('m:Item/m:Area')?:[] as $area) {
            $a=$area->children($m);$code=(string)$a->Code;$name=(string)$a->Name;
            if (!disaster_valid_region_code($scope,$code)||app_validate_text($name,100,false)===null) {
                throw new RuntimeException('Invalid aggregate region.');
            }
            $key=$scope.':'.$code;
            if (isset($rows[$key])&&$rows[$key][2]!==$name) { throw new RuntimeException('Conflicting aggregate region.'); }
            $rows[$key]=[$scope,$code,$name];$counts[$scope]=true;
        }
    }
    if (count($rows)<2000||count($counts)!==4) { throw new RuntimeException('Incomplete national region catalog.'); }
    ksort($rows,SORT_STRING);
    return ['schema'=>1,'source_url'=>$url,'reported_at'=>$reported,'sha256'=>hash('sha256',$xml),'regions'=>array_values($rows)];
}
