<?php

declare(strict_types=1);

require_once __DIR__.'/disaster_weather.php';

const DISASTER_VOLC_NS='http://xml.kishou.go.jp/jmaxml1/body/volcanology1/';

/** Explicit supported telegram families; not a wildcard for unknown telegrams. */
function disaster_extra_types(): array
{
    return [
        'VPTW60'=>'typhoon','VPTW61'=>'typhoon','VPTW62'=>'typhoon','VPTW63'=>'typhoon','VPTW64'=>'typhoon','VPTW65'=>'typhoon',
        'VFVO50'=>'volcano','VFVO51'=>'volcano','VFVO52'=>'volcano','VFVO53'=>'volcano','VFVO54'=>'volcano','VFVO55'=>'volcano','VFVO56'=>'volcano','VFVO60'=>'volcano',
        'VYSE50'=>'other','VYSE51'=>'other','VYSE52'=>'other','VYSE60'=>'other',
        'VPBS50'=>'other','VPHW50'=>'other','VPHW51'=>'other','VPOA50'=>'other',
        'VPZJ51'=>'other','VPCJ51'=>'other','VPFJ51'=>'other',
    ];
}

function disaster_extra_kind_valid(string $code,string $title,string $kind): bool
{
    if(str_starts_with($code,'VPTW'))return str_starts_with($title,'台風解析・予報情報')&&str_starts_with($kind,'台風解析・予報情報');
    $names=[
        'VFVO50'=>['噴火警報・予報'],'VFVO51'=>['火山の状況に関する解説情報'],'VFVO52'=>['噴火に関する火山観測報'],
        'VFVO53'=>['降灰予報（定時）','火山灰予報（定時）'],'VFVO54'=>['降灰予報（速報）','火山灰予報（速報）'],
        'VFVO55'=>['降灰予報（詳細）','火山灰予報（詳細）'],'VFVO56'=>['噴火速報'],'VFVO60'=>['推定噴煙流向報'],
        'VYSE50'=>['南海トラフ地震臨時情報'],'VYSE51'=>['南海トラフ地震関連解説情報'],'VYSE52'=>['南海トラフ地震関連解説情報'],
        'VYSE60'=>['北海道・三陸沖後発地震注意情報'],
        'VPBS50'=>['府県気象防災速報','気象防災速報'],'VPHW50'=>['竜巻注意情報','気象防災速報（竜巻注意）'],
        'VPHW51'=>['竜巻注意情報（目撃情報付き）','気象防災速報（竜巻目撃）'],
        'VPOA50'=>['記録的短時間大雨情報','気象防災速報（記録的短時間大雨）'],
        'VPZJ51'=>['全般気象解説情報'],'VPCJ51'=>['地方気象解説情報'],'VPFJ51'=>['府県気象解説情報'],
    ];
    $validKinds=[
        'VFVO53'=>['降灰予報','火山灰予報'],'VFVO54'=>['降灰予報','火山灰予報'],'VFVO55'=>['降灰予報','火山灰予報'],
        'VYSE50'=>['南海トラフ地震に関連する情報'],'VYSE51'=>['南海トラフ地震に関連する情報'],'VYSE52'=>['南海トラフ地震に関連する情報'],
        'VPBS50'=>['気象解説情報'],'VPHW50'=>['竜巻注意情報'],'VPHW51'=>['竜巻注意情報'],
        'VPZJ51'=>['気象解説情報'],'VPCJ51'=>['気象解説情報'],'VPFJ51'=>['気象解説情報'],
    ];
    return in_array($title,$names[$code]??[],true)&&in_array($kind,$validKinds[$code]??($names[$code]??[]),true);
}

/** Preserve official descriptions, units and missing/conditional measurements.
 * Never interpret a missing number, e.g. an absent wind field, as zero.
 */
function disaster_extra_measure(?SimpleXMLElement $n,string $unit,float $min,float $max): ?array
{
    if($n===null||(string)$n->attributes()['unit']!==$unit)return null;
    $a=$n->attributes();$v=disaster_seismic_number($n,$min,$max);
    $description=disaster_seismic_text($a['description'],256);$condition=disaster_seismic_text($a['condition'],128);
    if($v===null&&$description===null&&$condition===null)return null;
    return ['value'=>$v,'unit'=>$unit,'description'=>$description,'condition'=>$condition];
}

function disaster_typhoon_points(SimpleXMLElement $x): array
{
    $out=[];
    foreach($x->xpath('/r:Report/m:Body/m:MeteorologicalInfos/m:MeteorologicalInfo')?:[] as $n){
        $n->registerXPathNamespace('m',DISASTER_MET_NS);$n->registerXPathNamespace('e',DISASTER_ELEMENT_NS);
        $one=static fn($p)=>($n->xpath($p)?:[])[0]??null;
        $dt=$one('m:DateTime');$stamp=jma_timestamp((string)$dt);
        if($dt===null||$stamp===null)throw new RuntimeException('Invalid typhoon point time.');
        $type=disaster_seismic_text($dt->attributes()['type'],128);
        if($type===null)throw new RuntimeException('Missing typhoon point type.');
        $p='m:Item/m:Kind/m:Property/';
        $center=$p.'m:CenterPart/';
        $coordinate=$one($center.'e:Coordinate[@type="中心位置（度）"]')??$one($center.'m:ProbabilityCircle/e:BasePoint[@type="中心位置（度）"]');
        $lat=null;$lon=null;$position=null;
        if($coordinate!==null){
            $position=disaster_seismic_text($coordinate->attributes()['description'],256);
            if(preg_match('~\A([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)/\z~D',trim((string)$coordinate),$m)===1){
                $lat=disaster_seismic_number($m[1],-90,90);$lon=disaster_seismic_number($m[2],-180,180);
                if($lat===null||$lon===null){$lat=null;$lon=null;}
            }
        }
        $out[]=['at'=>$stamp,'official_type'=>$type,'name'=>disaster_seismic_text($one($p.'m:TyphoonNamePart/m:Name'),128),
            'name_kana'=>disaster_seismic_text($one($p.'m:TyphoonNamePart/m:NameKana'),128),
            'number'=>disaster_seismic_text($one($p.'m:TyphoonNamePart/m:Number'),32),
            'remark'=>disaster_seismic_text($one($p.'m:TyphoonNamePart/m:Remark'),512),
            'class'=>disaster_seismic_text($one($p.'m:ClassPart/e:TyphoonClass'),128),
            'size'=>disaster_seismic_text($one($p.'m:ClassPart/e:AreaClass'),128),
            'intensity'=>disaster_seismic_text($one($p.'m:ClassPart/e:IntensityClass'),128),
            'location'=>disaster_seismic_text($one($center.'m:Location'),512),
            'position_description'=>$position,'latitude'=>$lat,'longitude'=>$lon,
            'direction'=>disaster_seismic_text($one($center.'e:Direction[@type="移動方向"]'),128),
            'speed'=>disaster_extra_measure($one($center.'e:Speed[@unit="km/h"]'),'km/h',0,500),
            'pressure'=>disaster_extra_measure($one($center.'e:Pressure[@unit="hPa"]'),'hPa',600,1100),
            'max_wind'=>disaster_extra_measure($one($p.'m:WindPart/e:WindSpeed[@type="最大風速"][@unit="m/s"]'),'m/s',0,200),
            'max_gust'=>disaster_extra_measure($one($p.'m:WindPart/e:WindSpeed[@type="最大瞬間風速"][@unit="m/s"]'),'m/s',0,250),
            'forecast_radius'=>disaster_extra_measure($one($center.'m:ProbabilityCircle/e:Axes/e:Axis/e:Radius[@unit="km"][@type="７０パーセント確率半径"]'),'km',0,3000)];
        if(count($out)>64)throw new RuntimeException('Too many typhoon points.');
    }
    return $out;
}

/** Match only explicitly typed official area codes and the existing authoritative hierarchy. */
function disaster_extra_areas(SimpleXMLElement $x,array $regions): array
{
    $context=disaster_seismic_region_context($regions);
    $wanted=[];foreach($regions as $r)$wanted[$r['scope'].':'.$r['code']]=true;
    $map=disaster_seismic_region_map();$ancestors=[];
    foreach($context['cities'] as $code=>$matches)if(isset($map[$code])){
        foreach(['group'=>1,'primary'=>2,'office'=>3] as $s=>$i)$ancestors[$s.':'.$map[$code][$i]]=true;
    }
    $volcano=[];$local=[];$officialAreas=[];$contextAreas=[];$matched=false;$broad=false;
    $paths=['/r:Report/h:Head/h:Headline/h:Information/h:Item'=>'h',
        '/r:Report/v:Body/v:VolcanoInfo/v:Item'=>'v','/r:Report/m:Body/m:Warning/m:Item'=>'m'];
    $namespaces=['h'=>DISASTER_HEAD_NS,'v'=>DISASTER_VOLC_NS,'m'=>DISASTER_MET_NS];
    foreach($paths as $path=>$ns){
        foreach($x->xpath($path)?:[] as $node){
            $node->registerXPathNamespace($ns,$namespaces[$ns]);
            $get=static fn($p)=>($node->xpath($p)?:[])[0]??null;
            $kind=disaster_seismic_text($get($ns.':Kind/'.$ns.':Name'),512);
            $kc=disaster_seismic_text($get($ns.':Kind/'.$ns.':Code'),32);
            $condition=disaster_seismic_text($get($ns.':Kind/'.$ns.':Condition'),128)??disaster_seismic_text($get($ns.':Kind/'.$ns.':Status'),128);
            $prior=disaster_seismic_text($get($ns.':LastKind/'.$ns.':Name'),512)??disaster_seismic_text($get($ns.':Kind/'.$ns.':LastKind/'.$ns.':Name'),512);
            $prevCode=disaster_seismic_text($get($ns.':LastKind/'.$ns.':Code'),32);
            $sets=$node->xpath($ns.':Areas')?:[];
            foreach($sets as $set){
                $set->registerXPathNamespace($ns,$namespaces[$ns]);
                $ct=(string)$set->attributes()['codeType'];
                foreach($set->xpath($ns.':Area')?:[] as $a){
                    $a=$a->children($namespaces[$ns]);$ac=(string)$a->Code;$an=disaster_seismic_text($a->Name,512);
                    if($an===null||$ac==='')continue;
                    $row=['code'=>$ac,'name'=>$an,'code_type'=>$ct,'official_name'=>$kind,'official_code'=>$kc,'condition'=>$condition,'previous_name'=>$prior,'previous_code'=>$prevCode];
                    $key=$ct.':'.$ac.':'.$kc.':'.$condition.':'.$kind;
                    if($ct==='火山名'){
                        if(preg_match('/\A\d{3}\z/D',$ac)!==1)continue;
                        $level=null;
                        if($kind!==null&&preg_match('/^(?:噴火警戒)?レベル([１-５1-5])/u',$kind,$m)===1)$level=(int)earthquake_ascii_digits($m[1]);
                        $row['alert_level']=$level;
                        $volcano[$key]=$row;
                    }elseif(in_array($ct,['気象・地震・火山情報／市町村等','気象情報／市町村等','市町村等'],true)&&preg_match('/\A\d{7}\z/D',$ac)===1){
                        if(isset($context['cities'][$ac])){$local[$key]=$row;$matched=true;}
                        $officialAreas[$key]=$row;
                    }elseif($ct==='気象情報／府県予報区・細分区域等'&&preg_match('/\A\d{6}\z/D',$ac)===1){
                        // Ambiguous six-digit code systems must not become an exact match.
                        foreach(['office','primary','group'] as $s)if(isset($wanted[$s.':'.$ac])||isset($ancestors[$s.':'.$ac])){$broad=true;$contextAreas[$key]=$row;}
                        $officialAreas[$key]=$row;
                    }
                    if(count($officialAreas)>5000||count($volcano)>512)throw new RuntimeException('Too many disaster areas.');
                }
            }
        }
    }
    return ['volcanoes'=>array_values($volcano),'local_areas'=>array_slice(array_values($local),0,100),
        'local_area_count'=>count($local),'official_area_count'=>count($officialAreas),'context_areas'=>array_slice(array_values($contextAreas),0,100),
        'region_match'=>$matched?'official_municipality':($broad?'official_area_context':'unconfirmed')];
}

function disaster_extra_report(string $xml,string $url,array $regions): ?array
{
    if(preg_match('/_([A-Z]{4}[0-9]{2})_([0-9]{6})\.xml$/D',$url,$m)!==1||!isset(disaster_extra_types()[$m[1]])||($policy=jma_xml_policy($url))===null||$policy['kind']!=='detail')throw new InvalidArgumentException('Unsupported disaster report.');
    $code=$m[1];$cat=disaster_extra_types()[$code];
    $x=jma_xml_document($xml,$policy);
    foreach(['r'=>JMA_REPORT_NS,'h'=>DISASTER_HEAD_NS,'m'=>DISASTER_MET_NS,'v'=>DISASTER_VOLC_NS,'s'=>DISASTER_SEISMIC_NS,'e'=>DISASTER_ELEMENT_NS] as $p=>$ns)$x->registerXPathNamespace($p,$ns);
    $one=static fn($p)=>($x->xpath($p)?:[])[0]??null;
    $status=(string)$one('/r:Report/r:Control/r:Status');
    if(in_array($status,['試験','訓練'],true))return null;
    $ct=(string)$one('/r:Report/r:Control/r:Title');$kind=(string)$one('/r:Report/h:Head/h:InfoKind');
    $type=(string)$one('/r:Report/h:Head/h:InfoType');
    $time=jma_timestamp((string)$one('/r:Report/h:Head/h:ReportDateTime'));$pub=jma_timestamp((string)$one('/r:Report/r:Control/r:DateTime'));
    $event=disaster_seismic_text($one('/r:Report/h:Head/h:EventID'),256);$serial=trim((string)$one('/r:Report/h:Head/h:Serial'));
    if($status!=='通常'||!disaster_extra_kind_valid($code,$ct,$kind)||!in_array($type,['発表','訂正','取消'],true)||$time===null||$pub===null||($serial!==''&&preg_match('/\A\d{1,9}\z/D',$serial)!==1))throw new RuntimeException('Invalid disaster metadata.');
    $bodyNs=$cat==='typhoon'||in_array($code,['VPBS50','VPHW50','VPHW51','VPOA50','VPZJ51','VPCJ51','VPFJ51'],true)?'m':($cat==='volcano'?'v':'s');
    if($one('/r:Report/'.$bodyNs.':Body')===null)throw new RuntimeException('Unexpected disaster body namespace.');
    $title=disaster_seismic_text($one('/r:Report/h:Head/h:Title'),512)??$ct;
    $headline=disaster_seismic_text($one('/r:Report/h:Head/h:Headline/h:Text'),8192);
    $bodyText=[];
    // Text fields are official content, not interpreted as a new warning or clearance.
    foreach(['/r:Report/v:Body/v:VolcanoInfoContent/v:VolcanoHeadline','/r:Report/v:Body/v:VolcanoInfoContent/v:VolcanoActivity',
        '/r:Report/v:Body/v:VolcanoInfoContent/v:VolcanoPrevention','/r:Report/v:Body/v:Text','/r:Report/s:Body/s:Text',
        '/r:Report/m:Body/m:Text','/r:Report/m:Body/m:Comment/m:Text','/r:Report/s:Body/s:Comments/s:VarComment/s:Text',
        '/r:Report/s:Body/s:Comments/s:FreeFormComment','/r:Report/s:Body/s:EarthquakeInfo/s:Text','/r:Report/s:Body/s:NextAdvisory'] as $p){
        $v=disaster_seismic_text($one($p),8192);if($v!==null&&$v!==$headline)$bodyText[$v]=true;
    }
    $areas=disaster_extra_areas($x,$regions);
    $advisoryName=disaster_seismic_text($one('/r:Report/s:Body/s:EarthquakeInfo/s:InfoSerial/s:Name'),256);
    $advisoryCode=disaster_seismic_text($one('/r:Report/s:Body/s:EarthquakeInfo/s:InfoSerial/s:Code'),32);
    $nextAdvisory=disaster_seismic_text($one('/r:Report/s:Body/s:NextAdvisory'),2048);
    if(in_array($code,['VYSE50','VYSE51','VYSE52'],true)&&$type!=='取消'&&($advisoryName===null||$advisoryCode===null))throw new RuntimeException('Missing official advisory classification.');
    if($code==='VFVO50'&&$type!=='取消'&&$areas['volcanoes']===[])throw new RuntimeException('Missing volcano warning identity.');
    $points=$cat==='typhoon'&&$type!=='取消'?disaster_typhoon_points($x):[];
    if($cat==='typhoon'&&$type!=='取消'&&($event===null||$points===[]))throw new RuntimeException('Missing typhoon identity or points.');
    $target=jma_timestamp((string)$one('/r:Report/h:Head/h:TargetDateTime'));
    $valid=jma_timestamp((string)$one('/r:Report/h:Head/h:ValidDateTime'));
    // Empty EventID must not merge unrelated notices. Use exact official target/title for a bounded history identity.
    $identity=$event!==null?'event:'.$event:'notice:'.hash('sha256',$m[2]."\0".$title."\0".($target??$time));
    return ['category'=>$cat,'code'=>$code,'office_code'=>$m[2],'event_id'=>$event,'identity'=>$identity,
        'serial'=>$serial===''?null:(int)$serial,'info_type'=>$type,'official_title'=>$ct,'info_kind'=>$kind,'title'=>$title,'headline'=>$headline,
        'body_text'=>implode("\n",array_keys($bodyText))?:null,'reported_at'=>$time,'published_at'=>$pub,'target_at'=>$target,'valid_until'=>$valid,
        'source_url'=>$url,'typhoon_points'=>$points,'advisory_name'=>$advisoryName,'advisory_code'=>$advisoryCode,'next_advisory'=>$nextAdvisory]+$areas;
}

/** Collapse only the same official product family and identity. Never let an
 * ash forecast/observation clear a warning, or a cancellation imply safety.
 */
function disaster_extra_reduce(array $reports,int $now): array
{
    $seen=[];$latest=[];$partial=false;
    $priority=['発表'=>0,'訂正'=>1,'取消'=>2];
    usort($reports,static fn($a,$b)=>[$a['reported_at'],$a['published_at'],$a['serial']??0,$priority[$a['info_type']],$a['source_url']]<=>[$b['reported_at'],$b['published_at'],$b['serial']??0,$priority[$b['info_type']],$b['source_url']]);
    foreach($reports as $r){
        if(isset($seen[$r['source_url']]))continue;$seen[$r['source_url']]=true;
        $family=$r['category']==='typhoon'?'typhoon':$r['code'];
        // For different publishers, keep separate evidence except globally issued typhoon track.
        $key=$family.':'.($r['category']==='typhoon'?'national':$r['office_code']).':'.$r['identity'];
        $old=$latest[$key]??null;
        if($old!==null&&$r['reported_at']===$old['reported_at']&&$r['published_at']===$old['published_at']&&$r['serial']===$old['serial']&&$r['info_type']===$old['info_type'])$partial=true;
        $r['validity']=$r['info_type']==='取消'?'cancelled':($r['valid_until']!==null&&$r['valid_until']<=$now?'expired':'reported');
        // For typhoon final reports the official class and remark are kept; no invented safety status.
        if($old!==null&&$r['info_type']==='取消'&&$r['volcanoes']===[])$r['previous_volcanoes']=$old['volcanoes'];
        $latest[$key]=$r;
    }
    $out=array_values($latest);
    usort($out,static fn($a,$b)=>[$b['region_match']!=='unconfirmed',$b['reported_at'],$b['source_url']]<=>[$a['region_match']!=='unconfirmed',$a['reported_at'],$a['source_url']]);
    return ['reports'=>$out,'partial'=>$partial];
}

/** Separate quotas keep urgent categories from being displaced by routine ash forecasts.
 * Feed retention is not a durable warning registry; all returned reports are dated evidence.
 */
function disaster_extra_bucket(string $code): string
{
    if(str_starts_with($code,'VPTW'))return 'typhoon';
    if(in_array($code,['VFVO50','VFVO56'],true))return 'volcano_warning';
    if(str_starts_with($code,'VFVO'))return 'volcano_detail';
    if(in_array($code,['VYSE50','VYSE51','VYSE60'],true))return 'earthquake_advisory';
    if($code==='VYSE52')return 'earthquake_explanation';
    if(in_array($code,['VPBS50','VPHW50','VPHW51','VPOA50'],true))return 'weather_bulletin';
    return 'weather_explanation';
}

function disaster_extra_snapshot(array $cfg,?DisasterSource $source=null,?callable $clock=null): array
{
    $source??=new DisasterSource();$clock??='time';$now=(int)$clock();$start=microtime(true);
    $cats=array_values(array_intersect($cfg['categories'],['typhoon','volcano','other']));
    if($cats===[])return ['data_status'=>'not_configured','categories'=>[],'reports'=>[],'sources'=>[],'complete'=>false,'limited'=>false];
    $entries=[];$feeds=[];$partial=false;$limited=false;$attempts=0;
    $types=disaster_extra_types();
    $load=static function($name)use($source,$types,$cats,&$entries,&$feeds,&$partial){
        $f=$source->feed($name);$feeds[$name]=array_diff_key($f,['entries'=>true]);
        if($f['data_status']!=='retrieved'||!is_array($f['entries']))$partial=true;
        foreach($f['entries']??[] as $e)if(in_array($types[$e['code']]??'', $cats,true))$entries[$e['url']]=$e;
    };
    if(in_array('volcano',$cats,true)||in_array('other',$cats,true))$load('eqvol.xml');
    if(in_array('typhoon',$cats,true)||in_array('other',$cats,true))$load('extra.xml');
    if(in_array('other',$cats,true))$load('regular.xml');
    // Retain a bounded history even if an urgent telegram has left the high-frequency feed.
    foreach(['eqvol.xml'=>'eqvol_l.xml','extra.xml'=>'extra_l.xml','regular.xml'=>'regular_l.xml'] as $high=>$long){
        if(!isset($feeds[$high]))continue;
        if(microtime(true)-$start>=6||!$source->timeAvailable()){$partial=true;$limited=true;continue;}
        $load($long);
    }
    $buckets=[];$quotas=['typhoon'=>6,'volcano_warning'=>4,'earthquake_advisory'=>4,'weather_bulletin'=>4,'volcano_detail'=>4,'earthquake_explanation'=>1,'weather_explanation'=>2];
    $context=disaster_seismic_region_context($cfg['regions']);$map=disaster_seismic_region_map();$offices=['010000'=>true];
    foreach($cfg['regions'] as $r)if($r['scope']==='office')$offices[$r['code']]=true;
    foreach($context['cities'] as $city=>$matched)if(isset($map[$city]))$offices[$map[$city][3]]=true;
    foreach($entries as $e)$buckets[disaster_extra_bucket($e['code'])][]=$e;
    foreach($buckets as $bucket=>&$list){
        $preferLocal=in_array($bucket,['weather_bulletin','weather_explanation'],true);
        usort($list,static fn($a,$b)=>[$preferLocal&&isset($offices[$b['office_code']]),$b['updated_at'],$b['url']]<=>[$preferLocal&&isset($offices[$a['office_code']]),$a['updated_at'],$a['url']]);
        if(count($list)>$quotas[$bucket]){$limited=true;$list=array_slice($list,0,$quotas[$bucket]);}
    }unset($list);
    $queue=[];
    // Round robin with priority order: do not allow one routine product family to use every slot.
    for($i=0;$i<6;$i++)foreach($quotas as $bucket=>$limit)if(isset($buckets[$bucket][$i]))$queue[]=$buckets[$bucket][$i];
    $reports=[];
    foreach($queue as $e){
        if(microtime(true)-$start>=10||!$source->timeAvailable()||$attempts>=16){$limited=true;$partial=true;break;}
        $attempts++;$d=$source->detail($e['url']);
        if($d['data_status']!=='retrieved'||!is_string($d['xml']))$partial=true;
        if(!is_string($d['xml']))continue;
        try{
            $r=disaster_extra_report($d['xml'],$e['url'],$cfg['regions']);
            if($r!==null){$r['data_status']=$d['data_status'];$r['fetched_at']=$d['fetched_at'];$reports[]=$r;}
        }catch(RuntimeException|InvalidArgumentException){$partial=true;}
        unset($d);
    }
    $reduced=disaster_extra_reduce($reports,$now);
    return ['data_status'=>($partial||$limited||$reduced['partial'])?'partial':'retrieved','categories'=>$cats,
        'reports'=>$reduced['reports'],'sources'=>$feeds,'complete'=>false,'limited'=>$limited,'attempted_details'=>$attempts,'evaluated_at'=>$now];
}
