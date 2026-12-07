<?php

declare(strict_types=1);

require_once __DIR__.'/disaster_source.php';
require_once __DIR__.'/earthquake.php';

const DISASTER_SEISMIC_NS='http://xml.kishou.go.jp/jmaxml1/body/seismology1/';
const DISASTER_HEAD_NS='http://xml.kishou.go.jp/jmaxml1/informationBasis1/';
const DISASTER_ELEMENT_NS='http://xml.kishou.go.jp/jmaxml1/elementBasis1/';

function disaster_seismic_types(): array
{
    return ['VXSE51'=>'earthquake','VXSE52'=>'earthquake','VXSE53'=>'earthquake',
        'VTSE41'=>'tsunami','VTSE51'=>'tsunami_observation','VTSE52'=>'tsunami_observation'];
}

function disaster_seismic_text(mixed $value,int $limit=1024): ?string
{
    $text=trim((string)$value);
    return $text!==''&&strlen($text)<=$limit?$text:null;
}

function disaster_seismic_number(mixed $value,float $min,float $max): ?float
{
    $v=trim((string)$value);
    return is_numeric($v)&&is_finite((float)$v)&&(float)$v>=$min&&(float)$v<=$max?(float)$v:null;
}

/** Official crosswalk from code table sheets and boundary table. No runtime name or prefix inference. */
function disaster_seismic_region_map(): array
{
    static $map=null;
    if ($map!==null) return $map;
    $raw=file_get_contents(__DIR__.'/data/disaster_jma_seismic_regions.json',false,null,0,524289);
    if (!is_string($raw)||strlen($raw)>524288) throw new RuntimeException('Seismic region map unavailable.');
    $data=json_decode($raw,true,8,JSON_THROW_ON_ERROR);
    if (($data['schema']??null)!==1||!is_array($data['regions']??null)||count($data['regions'])<1700) throw new RuntimeException('Seismic region map invalid.');
    $out=[];
    foreach ($data['regions'] as $r) {
        if (!is_array($r)||count($r)!==6||!is_string($r[0]??null)||preg_match('/\A[0-9]{7}\z/D',$r[0])!==1
            ||isset($out[$r[0]])||!is_array($r[4]??null)||!is_array($r[5]??null)) throw new RuntimeException('Seismic region row invalid.');
        for($i=1;$i<=3;$i++)if(!is_string($r[$i]??null)||preg_match('/\A[0-9]{6}\z/D',$r[$i])!==1)throw new RuntimeException('Seismic parent code invalid.');
        foreach(array_merge($r[4],$r[5]) as $code)if(!is_string($code)||preg_match('/\A[0-9]{3}\z/D',$code)!==1)throw new RuntimeException('Seismic area code invalid.');
        $out[$r[0]]=$r;
    }
    return $map=$out;
}

function disaster_seismic_region_context(array $regions): array
{
    $map=disaster_seismic_region_map();
    $wanted=[];$city=[];$quake=[];$tsunami=[];
    foreach($regions as $r) $wanted[$r['scope'].':'.$r['code']]=$r;
    foreach($map as $row) {
        $matches=[];
        foreach (['municipality'=>0,'group'=>1,'primary'=>2,'office'=>3] as $scope=>$i) {
            $key=$scope.':'.$row[$i];
            if (isset($wanted[$key])) $matches[]=$wanted[$key];
        }
        if ($matches===[]) continue;
        $city[$row[0]]=$matches;
        foreach($row[4] as $c)$quake[$c]=true;
        foreach($row[5] as $c)$tsunami[$c]=true;
    }
    // Exact municipality observation remains usable for retired or unmapped stored codes.
    foreach($regions as $r)if($r['scope']==='municipality'&&!isset($city[$r['code']]))$city[$r['code']]=[$r];
    return ['cities'=>$city,'quake'=>$quake,'tsunami'=>$tsunami];
}

function disaster_tsunami_kind(string $code): string
{
    return match($code) {
        '52','53'=>'major_warning','51'=>'warning','62'=>'advisory',
        '50','60'=>'lifted','71','72','73'=>'forecast','00'=>'no_tsunami_reported',
        default=>'unknown',
    };
}

/** A report is evidence of an issue/update, not proof of current safety. */
function disaster_parse_seismic(string $xml,string $url): ?array
{
    $types=disaster_seismic_types();
    if (preg_match('/_([A-Z]{4}[0-9]{2})_[0-9]{6}\.xml$/D',$url,$m)!==1||!isset($types[$m[1]])) {
        throw new InvalidArgumentException('Unsupported seismic report.');
    }
    $code=$m[1];$category=$types[$code];
    $policy=jma_xml_policy($url);
    if ($policy===null||$policy['kind']!=='detail') throw new InvalidArgumentException('Invalid report URL.');
    $x=jma_xml_document($xml,$policy);
    $x->registerXPathNamespace('r',JMA_REPORT_NS);
    $x->registerXPathNamespace('h',DISASTER_HEAD_NS);
    $x->registerXPathNamespace('s',DISASTER_SEISMIC_NS);
    $x->registerXPathNamespace('e',DISASTER_ELEMENT_NS);
    $one=static fn(string $path)=>($x->xpath($path)?:[])[0]??null;
    $control=$one('/r:Report/r:Control');
    $head=$one('/r:Report/h:Head');
    $body=$one('/r:Report/s:Body');
    if ($control===null||$head===null||$body===null) throw new RuntimeException('Seismic report structure invalid.');
    $c=$control->children(JMA_REPORT_NS);$h=$head->children(DISASTER_HEAD_NS);
    $status=(string)$c->Status;
    if (in_array($status,['訓練','試験'],true)) return null;
    if ($status!=='通常') throw new RuntimeException('Unknown control status.');
    $expected=['VXSE51'=>['震度速報'],'VXSE52'=>['震源に関する情報'],'VXSE53'=>['震源・震度に関する情報'],
        'VTSE41'=>['津波警報・注意報・予報a','津波警報・注意報・予報'],
        'VTSE51'=>['津波情報','津波情報a'],'VTSE52'=>['沖合の津波観測に関する情報']];
    if (!in_array((string)$c->Title,$expected[$code],true)) throw new RuntimeException('Unexpected seismic telegram title.');
    $event=disaster_seismic_text($h->EventID,256);
    $reported=jma_timestamp((string)$h->ReportDateTime);
    $published=jma_timestamp((string)$c->DateTime);
    $type=(string)$h->InfoType;
    $serial=(string)$h->Serial;
    if ($event===null||$reported===null||$published===null||!in_array($type,['発表','訂正','取消'],true)
        ||($serial!==''&&preg_match('/\A[0-9]{1,9}\z/D',$serial)!==1)) throw new RuntimeException('Invalid seismic event metadata.');
    $out=['category'=>$category,'code'=>$code,'event_id'=>$event,'serial'=>$serial===''?null:(int)$serial,
        'info_type'=>$type,'reported_at'=>$reported,'published_at'=>$published,
        'title'=>disaster_seismic_text($h->Title),'headline'=>disaster_seismic_text($h->Headline->children(DISASTER_HEAD_NS)->Text,4096),
        'source_url'=>$url,'expires_at'=>jma_timestamp((string)$h->ValidDateTime),
        'occurred_at'=>null,'hypocenter'=>null,'magnitude'=>null,'depth_km'=>null,'depth_text'=>null,
        'max_intensity'=>null,'cities'=>[],'intensity_areas'=>[],'tsunami_areas'=>[],'tsunami_observations'=>[],'tsunami_comment'=>null,
        'body_text'=>disaster_seismic_text($one('/r:Report/s:Body/s:Text'),4096),
        'event_ids'=>preg_split('/\s+/',trim($event),-1,PREG_SPLIT_NO_EMPTY)];
    if ($type==='取消') return $out; // A cancellation is not a warning lift or a safety statement.
    $b=$body->children(DISASTER_SEISMIC_NS);
    $quake=$one('/r:Report/s:Body/s:Earthquake');
    if ($quake!==null) {
        $q=$quake->children(DISASTER_SEISMIC_NS);
        $out['occurred_at']=jma_timestamp((string)$q->OriginTime);
        $area=$one('/r:Report/s:Body/s:Earthquake/s:Hypocenter/s:Area');
        if ($area!==null) {
            $out['hypocenter']=disaster_seismic_text($area->children(DISASTER_SEISMIC_NS)->Name,512);
            $coordinate=$one('/r:Report/s:Body/s:Earthquake/s:Hypocenter/s:Area/e:Coordinate');
            if ($coordinate!==null) {
                $depth=earthquake_parse_depth((string)$coordinate->attributes()['description'],(string)$coordinate);
                $out['depth_km']=$depth['depth_km'];$out['depth_text']=$depth['depth_text'];
            }
        }
        $out['magnitude']=disaster_seismic_number($one('/r:Report/s:Body/s:Earthquake/e:Magnitude'),0,10);
    }
    if ($category==='earthquake') {
        $out['max_intensity']=earthquake_normalize_intensity(disaster_seismic_text($one('/r:Report/s:Body/s:Intensity/s:Observation/s:MaxInt')));
        foreach ($x->xpath('/r:Report/s:Body/s:Intensity/s:Observation/s:Pref/s:Area')?:[] as $node) {
            $a=$node->children(DISASTER_SEISMIC_NS);
            $ac=(string)$a->Code;$name=disaster_seismic_text($a->Name,512);
            if (preg_match('/\A[0-9]{3,6}\z/D',$ac)!==1||$name===null) throw new RuntimeException('Invalid intensity area.');
            $out['intensity_areas'][]=['code'=>$ac,'name'=>$name,'max_intensity'=>earthquake_normalize_intensity(disaster_seismic_text($a->MaxInt))];
            foreach($a->City as $city) {
                $cc=$city->children(DISASTER_SEISMIC_NS);$id=(string)$cc->Code;$n=disaster_seismic_text($cc->Name,512);
                if (preg_match('/\A[0-9]{7}\z/D',$id)!==1||$n===null) throw new RuntimeException('Invalid intensity municipality.');
                $out['cities'][]=['code'=>$id,'name'=>$n,'max_intensity'=>earthquake_normalize_intensity(disaster_seismic_text($cc->MaxInt))];
                if(count($out['cities'])>2000) throw new RuntimeException('Too many intensity municipalities.');
            }
        }
        $out['tsunami_comment']=disaster_seismic_text($one('/r:Report/s:Body/s:Comments/s:ForecastComment/s:Text'),4096);
        if ($out['occurred_at']===null&&$out['max_intensity']===null&&$out['headline']===null) throw new RuntimeException('Empty earthquake report.');
    } else {
        $seen=[];
        foreach ($x->xpath('/r:Report/s:Body/s:Tsunami/s:Forecast/s:Item')?:[] as $node) {
            $node->registerXPathNamespace('s',DISASTER_SEISMIC_NS);$node->registerXPathNamespace('e',DISASTER_ELEMENT_NS);
            $get=static fn(string $path)=>($node->xpath($path)?:[])[0]??null;
            $area=(string)$get('s:Area/s:Code');$name=disaster_seismic_text($get('s:Area/s:Name'),512);
            $kind=(string)$get('s:Category/s:Kind/s:Code');
            if (preg_match('/\A[0-9]{3}\z/D',$area)!==1||$name===null||isset($seen[$area])) throw new RuntimeException('Invalid tsunami area.');
            $seen[$area]=true;
            $height=$get('s:MaxHeight/e:TsunamiHeight');
            $out['tsunami_areas'][]=['code'=>$area,'name'=>$name,'official_code'=>$kind,
                'official_name'=>disaster_seismic_text($get('s:Category/s:Kind/s:Name')),
                'previous_code'=>disaster_seismic_text($get('s:Category/s:LastKind/s:Code')),
                'status'=>$category==='tsunami'?disaster_tsunami_kind($kind):'observation',
                'arrival_at'=>jma_timestamp((string)$get('s:FirstHeight/s:ArrivalTime')),
                'arrival_condition'=>disaster_seismic_text($get('s:FirstHeight/s:Condition')),
                'height_m'=>$height!==null?disaster_seismic_number($height,0,100):null,
                'height_description'=>$height!==null?disaster_seismic_text($height->attributes()['description']):null];
            if(count($out['tsunami_areas'])>100) throw new RuntimeException('Too many tsunami areas.');
        }
        if ($category==='tsunami'&&$out['tsunami_areas']===[]) throw new RuntimeException('Missing tsunami forecast areas.');
        if ($category==='tsunami_observation') {
            foreach ($x->xpath('/r:Report/s:Body/s:Tsunami/s:Observation/s:Item')?:[] as $item) {
                $item->registerXPathNamespace('s',DISASTER_SEISMIC_NS);
                $areaName=disaster_seismic_text(($item->xpath('s:Area/s:Name')?:[])[0]??null);
                foreach ($item->xpath('s:Station')?:[] as $station) {
                    $station->registerXPathNamespace('s',DISASTER_SEISMIC_NS);
                    $station->registerXPathNamespace('e',DISASTER_ELEMENT_NS);
                    $get=static fn(string $p)=>($station->xpath($p)?:[])[0]??null;
                    $name=disaster_seismic_text($get('s:Name'),512);
                    if ($name===null) continue;
                    $height=$get('s:MaxHeight/e:TsunamiHeight');
                    $out['tsunami_observations'][]=['area_name'=>$areaName,'station_name'=>$name,
                        'observed_at'=>jma_timestamp((string)$get('s:MaxHeight/s:DateTime')),
                        'first_arrival_at'=>jma_timestamp((string)$get('s:FirstHeight/s:ArrivalTime')),
                        'height_m'=>$height!==null?disaster_seismic_number($height,0,100):null,
                        'height_description'=>$height!==null?disaster_seismic_text($height->attributes()['description']):null,
                        'condition'=>disaster_seismic_text($get('s:MaxHeight/s:Condition'))];
                    if(count($out['tsunami_observations'])>300) throw new RuntimeException('Too many tsunami stations.');
                }
            }
        }
    }
    return $out;
}

/** Latest revision of each event and telegram family; no implicit cancellation across families.
 * Correction/withdrawal is ordered by publication timestamps, not arrival order.
 * If equal timestamps conflict, prefer cancellation, then correction, and mark uncertainty.
 */
function disaster_seismic_reduce(array $reports,array $regions): array
{
    $latest=[];$conflict=false;
    $priority=['発表'=>0,'訂正'=>1,'取消'=>2];
    $unique=[];
    foreach ($reports as $r) if ($r!==null) $unique[$r['source_url']]=$r;
    $reports=array_values($unique);
    $order=static fn($r)=>[$r['reported_at'],$r['published_at'],$r['serial']??0,$priority[$r['info_type']]];
    usort($reports,static fn($a,$b)=>[$order($a),$a['source_url']]<=>[$order($b),$b['source_url']]);
    foreach ($reports as $r) {
        $ids=$r['event_ids'];$prior=[];
        // A new tsunami telegram may explicitly list more than one event ID.
        // Match only identical IDs in the same telegram family, not nearby times.
        foreach ($latest as $key=>$old) {
            if ($old['code']!==$r['code']||array_intersect($old['event_ids'],$ids)===[]) continue;
            $ids=array_values(array_unique(array_merge($ids,$old['event_ids'])));
            if ($order($r)===$order($old)) $conflict=true;
            if ($r['category']==='tsunami'&&$r['info_type']!=='取消'&&$old['info_type']!=='取消') {
                foreach (array_merge($old['prior_tsunami_areas']??[],$old['tsunami_areas']) as $a) {
                    $prior[$a['code']]=$a+['last_reported_at'=>$old['reported_at']];
                }
            }
            unset($latest[$key]);
        }
        sort($ids,SORT_STRING);$r['event_ids']=$ids;
        foreach ($r['tsunami_areas'] as $a) unset($prior[$a['code']]);
        $r['prior_tsunami_areas']=array_values(array_filter($prior,static fn($a)=>in_array($a['status'],['major_warning','warning','advisory'],true)));
        $latest[$r['code'].':'.implode(' ',$ids)]=$r;
    }
    $events=array_values($latest);
    usort($events,static fn($a,$b)=>[$b['reported_at'],$b['published_at'],$b['source_url']]<=>[$a['reported_at'],$a['published_at'],$a['source_url']]);
    $context=disaster_seismic_region_context($regions);
    foreach ($events as &$r) {
        $matches=[];$local=[];
        foreach($r['cities'] as $c) {
            foreach($context['cities'][$c['code']]??[] as $region) $matches[$region['scope'].':'.$region['code']]=$region;
            if(isset($context['cities'][$c['code']]))$local[]=$c;
        }
        $r['matched_regions']=array_values($matches);
        $r['local_observation_count']=count($local);
        $r['local_observations']=array_slice($local,0,100);
        $r['regional_observations']=array_values(array_filter($r['intensity_areas'],static fn($a)=>isset($context['quake'][$a['code']])));
        $r['region_match']=$matches!==[]?'municipality_observation':($r['regional_observations']!==[]?'earthquake_area_context':'unconfirmed');
        foreach (['tsunami_areas','prior_tsunami_areas'] as $field) {
            foreach ($r[$field] as &$area) $area['region_context']=isset($context['tsunami'][$area['code']]);
            unset($area);
        }
        unset($r['cities'],$r['intensity_areas']);
    }
    unset($r);
    return ['reports'=>$events,'conflict'=>$conflict];
}

/** Read latest available reports only; bounded work per request, no claim of complete alert coverage.
 * High and long feeds are shared. Never use absence or an expired forecast as a warning lift.
 */
function disaster_seismic_snapshot(array $config,?DisasterSource $source=null,?callable $clock=null): array
{
    $source??=new DisasterSource();$clock??='time';$now=(int)$clock();
    $requested=array_intersect($config['categories'],['earthquake','tsunami']);
    if ($requested===[]) return ['evaluated_at'=>$now,'sources'=>[],'reports'=>[],'data_status'=>'not_configured','complete'=>false];
    $feeds=[];$entries=[];$partial=false;
    foreach (['eqvol.xml','eqvol_l.xml'] as $name) {
        $f=$source->feed($name);$feeds[$name]=array_diff_key($f,['entries'=>true]);
        if ($f['data_status']!=='retrieved'||!is_array($f['entries'])) $partial=true;
        foreach ($f['entries']??[] as $e) {
            $cat=disaster_seismic_types()[$e['code']]??null;
            if ($cat===null||!in_array($cat==='earthquake'?'earthquake':'tsunami',$requested,true)) continue;
            $entries[$e['url']]=$e;
        }
    }
    $entries=array_values($entries);
    usort($entries,static fn($a,$b)=>[$b['updated_at'],$b['url']]<=>[$a['updated_at'],$a['url']]);
    // Keep tsunami warning work ahead of observation and earthquake work.
    $groups=['tsunami'=>[],'earthquake'=>[],'tsunami_observation'=>[]];
    foreach ($entries as $e) $groups[disaster_seismic_types()[$e['code']]][]=$e;
    $reports=[];$count=0;$skipped=0;$started=microtime(true);
    foreach (['tsunami'=>6,'earthquake'=>6,'tsunami_observation'=>2] as $cat=>$limit) {
        $list=$groups[$cat];$skipped+=max(0,count($list)-$limit);
        foreach(array_slice($list,0,$limit) as $e) {
            if (microtime(true)-$started>12) { $partial=true;$skipped++;continue; }
            $count++;
            $d=$source->detail($e['url']);
            if ($d['data_status']!=='retrieved'||!is_string($d['xml'])) $partial=true;
            if (!is_string($d['xml'])) continue;
            try {
                $r=disaster_parse_seismic($d['xml'],$e['url']);
                if($r!==null){$r['data_status']=$d['data_status'];$r['fetched_at']=$d['fetched_at'];$reports[]=$r;}
            } catch (RuntimeException|InvalidArgumentException) { $partial=true; }
            unset($d);
        }
    }
    $reduced=disaster_seismic_reduce($reports,$config['regions']);
    $partial=$partial||$reduced['conflict'];
    return ['evaluated_at'=>$now,'sources'=>$feeds,'reports'=>$reduced['reports'],
        'data_status'=>$partial?'partial':'retrieved','complete'=>false,'limited'=>$skipped>0,'skipped_count'=>$skipped,
        'attempted_details'=>$count,'official_url'=>'https://www.jma.go.jp/bosai/'];
}
