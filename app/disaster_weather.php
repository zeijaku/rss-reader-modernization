<?php

declare(strict_types=1);

require_once __DIR__.'/disaster_seismic.php';

const DISASTER_MET_NS='http://xml.kishou.go.jp/jmaxml1/body/meteorology1/';

function disaster_weather_families(): array
{
    return ['VPWW55'=>['10','03','43','33'],'VPWW56'=>['29','09','49','39'],
        'VPWW57'=>['19','08','48','38'],'VPWW58'=>['13','15','02','32','12','36'],
        'VPWW59'=>['16','06','34'],'VPWW60'=>['12','07','37'],
        'VPWW61'=>['14','17','18','20','21','22','23','24','25','26','27','28']];
}

/** Code lists are used only for well-established hazard families. Official names remain verbatim. */
function disaster_weather_family(string $code,string $name): string
{
    foreach (['VPWW55','VPWW56','VPWW57'] as $f) if(in_array($code,disaster_weather_families()[$f],true))return $f;
    // Distinguish ordinary weather elements by official name, not inferred numerical level.
    if (preg_match('/(?:暴風雪|暴風|風雪|強風)(?:特別警報|警報|注意報)$/u',$name))return 'VPWW58';
    if (preg_match('/波浪(?:特別警報|警報|注意報)$/u',$name))return 'VPWW59';
    if (preg_match('/大雪(?:特別警報|警報|注意報)$/u',$name))return 'VPWW60';
    return 'VPWW61';
}

function disaster_weather_level(string $name): ?int
{
    return preg_match('/^レベル([２３４５2-5])/u',$name,$m)===1?(int)earthquake_ascii_digits($m[1]):null;
}

function disaster_weather_status(string $status): string
{
    if($status==='発表警報・注意報はなし')return 'none_reported';
    if($status==='解除')return 'lifted';
    if(in_array($status,['発表','継続'],true)||preg_match('/^(?:特別警報|危険警報|警報|注意報)から(?:特別警報|危険警報|警報|注意報)$/u',$status)===1)return 'active';
    return 'unknown';
}

function disaster_weather_report(string $xml,string $url,array $regions): ?array
{
    if(preg_match('/_(VPWS50|VPWW5[5-9]|VPWW6[01])_([0-9]{6})\.xml$/D',$url,$match)!==1||($policy=jma_xml_policy($url))===null)throw new InvalidArgumentException('Invalid warning URL.');
    $x=jma_xml_document($xml,$policy);
    foreach(['r'=>JMA_REPORT_NS,'h'=>DISASTER_HEAD_NS,'m'=>DISASTER_MET_NS] as $p=>$ns)$x->registerXPathNamespace($p,$ns);
    $one=static fn($p)=>($x->xpath($p)?:[])[0]??null;
    $control=(string)$one('/r:Report/r:Control/r:Status');
    if(in_array($control,['試験','訓練'],true))return null;
    $kind=(string)$one('/r:Report/h:Head/h:InfoKind');
    $type=(string)$one('/r:Report/h:Head/h:InfoType');
    $time=jma_timestamp((string)$one('/r:Report/h:Head/h:ReportDateTime'));
    $pub=jma_timestamp((string)$one('/r:Report/r:Control/r:DateTime'));
    if($control!=='通常'||$kind!=='気象警報・注意報'||!in_array($type,['発表','訂正','取消'],true)||$time===null||$pub===null)throw new RuntimeException('Warning metadata invalid.');
    $aggregate=$match[1]==='VPWS50';
    $wanted=[];foreach($regions as $r)$wanted[$r['scope'].':'.$r['code']]=true;
    $scopeNames=array_flip(array_map(static fn($s)=>'気象警報・注意報（'.$s.'）',disaster_region_scopes()));
    $rows=[];$catalog=[];$scopes=[];
    foreach($x->xpath('/r:Report/m:Body/m:Warning')?:[] as $w){
        $scope=$scopeNames[(string)$w->attributes()['type']]??null;if($scope===null)continue;
        $scopes[$scope]=true;$w->registerXPathNamespace('m',DISASTER_MET_NS);
        foreach($w->xpath('m:Item')?:[] as $node){
            $i=$node->children(DISASTER_MET_NS);$code=(string)$i->Area->Code;$name=disaster_seismic_text($i->Area->Name,512);
            if(!disaster_valid_region_code($scope,$code)||$name===null)throw new RuntimeException('Invalid warning area.');
            $key=$scope.':'.$code;
            if(isset($catalog[$key]))throw new RuntimeException('Duplicate warning area.');
            $catalog[$key]=['scope'=>$scope,'code'=>$code,'name'=>$name];
            if(!isset($wanted[$key]))continue;
            $kinds=[];$none=false;$uncertain=false;
            foreach($i->Kind as $kNode){
                $k=$kNode->children(DISASTER_MET_NS);$official=(string)$k->Status;$state=disaster_weather_status($official);
                $kc=(string)$k->Code;$kn=disaster_seismic_text($k->Name,512);
                if($state==='none_reported'&&$kc===''&&$kn===null){$none=true;continue;}
                if(preg_match('/\A[0-9]{2,3}\z/D',$kc)!==1||$kn===null){$uncertain=true;continue;}
                $family=$aggregate?disaster_weather_family($kc,$kn):$match[1];
                $reported=jma_timestamp((string)$k->DateTime)??$time;
                if($reported>$time+300){$uncertain=true;continue;}
                $slot=in_array($family,['VPWW55','VPWW56','VPWW57','VPWW59','VPWW60'],true)?$family:$family.':'.$kc;
                // Wind warning/attention transitions use the explicitly supplied prior code.
                $prior=(string)$k->LastKind->Code;
                if($family==='VPWW58'){
                    $slot=$family.':'.(str_contains($kn,'雪')?'snow_wind':'wind');
                }
                if(isset($kinds[$slot])){$uncertain=true;continue;}
                $kinds[$slot]=['family'=>$family,'category'=>$family==='VPWW56'?'landslide':'weather',
                    'official_code'=>$kc,'official_name'=>$kn,'official_status'=>$official,'status'=>$state,
                    'official_level'=>disaster_weather_level($kn),'previous_code'=>$prior!==''?$prior:null,
                    'reported_at'=>$reported,'source_url'=>$url,'full_status'=>disaster_seismic_text($i->FullStatus,64),
                    'info_type'=>$type,'published_at'=>$pub];
                if($state==='unknown')$uncertain=true;
            }
            if($none&&$kinds!==[])$uncertain=true;
            $rows[$key]=['region'=>$catalog[$key],'kinds'=>$kinds,'none'=>$none,'uncertain'=>$uncertain||(!$none&&$kinds===[])];
        }
    }
    if($type!=='取消'&&($catalog===[]||($aggregate&&(count($catalog)<2000||count($scopes)!==4))))throw new RuntimeException('Incomplete warning report.');
    return ['code'=>$match[1],'office'=>$match[2],'reported_at'=>$time,'published_at'=>$pub,'info_type'=>$type,
        'source_url'=>$url,'rows'=>$rows,'catalog'=>$aggregate?array_values($catalog):[]];
}

/** Snapshot baseline, followed by newer explicit updates per area/family.
 * Absence, unknown kinds, cancellations and limited acquisition are not lifts.
 */
function disaster_weather_reduce(?array $base,array $deltas,array $regions,array $categories): array
{
    $states=[];$partial=$base===null;$families=array_keys(disaster_weather_families());
    foreach($regions as $r){
        $key=$r['scope'].':'.$r['code'];$row=$base['rows'][$key]??null;
        $states[$key]=['region'=>$row['region']??$r,'warnings'=>$row['kinds']??[],'known_families'=>[],
            'uncertain'=>$row===null||$row['uncertain'],'baseline_at'=>$row!==null?$base['reported_at']:null];
        if($row!==null&&!$row['uncertain'])$states[$key]['known_families']=$families;
    }
    $priority=['発表'=>0,'訂正'=>1,'取消'=>2];
    usort($deltas,static fn($a,$b)=>[$a['reported_at'],$a['published_at'],$priority[$a['info_type']],$a['source_url']]<=>[$b['reported_at'],$b['published_at'],$priority[$b['info_type']],$b['source_url']]);
    $seen=[];$orders=[];
    foreach($deltas as $d){
        if(isset($seen[$d['source_url']]))continue;$seen[$d['source_url']]=true;
        if($base!==null&&$d['reported_at']<$base['reported_at'])continue;
        if($d['info_type']==='取消'){$partial=true;continue;}
        foreach($d['rows'] as $key=>$row){
            if(!isset($states[$key]))continue;
            $s=&$states[$key];$family=$d['code'];$s['region']=$row['region'];
            $order=[$d['reported_at'],$d['published_at'],$priority[$d['info_type']]];
            if(isset($orders[$key][$family])&&$orders[$key][$family]===$order){$s['uncertain']=true;$partial=true;unset($s);continue;}
            $orders[$key][$family]=$order;
            if($row['uncertain']){$s['uncertain']=true;$partial=true;unset($s);continue;}
            if($row['none']){
                foreach($s['warnings'] as $slot=>$w)if($w['family']===$family)unset($s['warnings'][$slot]);
            }else{
                foreach($row['kinds'] as $slot=>$w){
                    if(isset($s['warnings'][$slot])&&$w['reported_at']<$s['warnings'][$slot]['reported_at'])continue;
                    $s['warnings'][$slot]=$w;
                }
            }
            if(!in_array($family,$s['known_families'],true))$s['known_families'][]=$family;
            unset($s);
        }
    }
    $out=[];
    foreach($states as $s){
        $warnings=array_values(array_filter($s['warnings'],static fn($w)=>in_array($w['category'],$categories,true)));
        usort($warnings,static fn($a,$b)=>[$b['status']==='active',$b['official_level']??0,$b['reported_at']]<=>[$a['status']==='active',$a['official_level']??0,$a['reported_at']]);
        $required=array_values(array_filter($families,static fn($f)=>in_array($f==='VPWW56'?'landslide':'weather',$categories,true)));
        $known=!$s['uncertain']&&array_diff($required,$s['known_families'])===[];
        $partial=$partial||!$known;
        $out[]=['region'=>$s['region'],'warnings'=>$warnings,'data_status'=>$known?'retrieved':'unknown',
            'baseline_at'=>$s['baseline_at'],'all_selected_families_observed'=>$known];
    }
    return ['regions'=>$out,'partial'=>$partial];
}

/** River forecast headings are authoritative even when the body has no detail. */
function disaster_flood_report(string $xml,string $url,array $regions): ?array
{
    if(preg_match('/_(VXKO[5-8][0-9])_[0-9]{6}\.xml$/D',$url,$m)!==1||($policy=jma_xml_policy($url))===null)throw new InvalidArgumentException('Invalid flood URL.');
    $x=jma_xml_document($xml,$policy);
    foreach(['r'=>JMA_REPORT_NS,'h'=>DISASTER_HEAD_NS] as $p=>$ns)$x->registerXPathNamespace($p,$ns);
    $one=static fn($p)=>($x->xpath($p)?:[])[0]??null;
    $control=(string)$one('/r:Report/r:Control/r:Status');
    if(in_array($control,['試験','訓練'],true))return null;
    $type=(string)$one('/r:Report/h:Head/h:InfoType');
    $time=jma_timestamp((string)$one('/r:Report/h:Head/h:ReportDateTime'));
    $pub=jma_timestamp((string)$one('/r:Report/r:Control/r:DateTime'));
    $event=(string)$one('/r:Report/h:Head/h:EventID');
    $serial=(string)$one('/r:Report/h:Head/h:Serial');
    if($control!=='通常'||(string)$one('/r:Report/h:Head/h:InfoKind')!=='指定河川洪水予報'||!in_array($type,['発表','訂正','取消'],true)||$time===null||$pub===null||$event===''||strlen($event)>128)throw new RuntimeException('Invalid flood metadata.');
    $wanted=[];foreach($regions as $r)$wanted[$r['scope'].':'.$r['code']]=true;
    $context=disaster_seismic_region_context($regions);
    $map=disaster_seismic_region_map();$parents=[];
    foreach($context['cities'] as $city=>$matched)if(isset($map[$city]))$parents[$map[$city][3]]=true;
    $areas=[];$scopeMatch=false;$exact=false;
    foreach($x->xpath('/r:Report/h:Head/h:Headline/h:Information')?:[] as $n){
        $tag=(string)$n->attributes()['type'];$n->registerXPathNamespace('h',DISASTER_HEAD_NS);
        foreach($n->xpath('h:Item')?:[] as $item){
            $item->registerXPathNamespace('h',DISASTER_HEAD_NS);
            $get=static fn($p)=>($item->xpath($p)?:[])[0]??null;
            $name=disaster_seismic_text($get('h:Kind/h:Name'),512);$code=(string)$get('h:Kind/h:Code');
            foreach($item->xpath('h:Areas/h:Area')?:[] as $area){
                $a=$area->children(DISASTER_HEAD_NS);$ac=(string)$a->Code;$an=disaster_seismic_text($a->Name,512);
                if($an===null||$ac==='')continue;
                if($tag==='指定河川洪水予報（予報区域）'){
                    if($name===null||preg_match('/\A[0-9]{12}\z/D',$ac)!==1)throw new RuntimeException('Invalid flood forecast area.');
                    $state=$type==='取消'?'cancelled':(str_contains($name,'解除')?'lifted':(str_contains($name,'氾濫')?'reported':'unknown'));
                    $areas[$ac]=['code'=>$ac,'name'=>$an,'official_code'=>$code,'official_name'=>$name,'official_level'=>disaster_weather_level($name),'status'=>$state];
                }
                if($tag==='指定河川洪水予報（府県予報区等）'&&(isset($wanted['office:'.$ac])||isset($parents[$ac])))$scopeMatch=true;
                if($tag==='指定河川洪水予報（市町村等）'&&(isset($wanted['municipality:'.$ac])||isset($context['cities'][$ac])))$exact=true;
            }
        }
    }
    if($areas===[]&&$type!=='取消')throw new RuntimeException('Missing river forecast areas.');
    return ['event_id'=>$event,'serial'=>ctype_digit($serial)?(int)$serial:0,'info_type'=>$type,'reported_at'=>$time,'published_at'=>$pub,
        'source_url'=>$url,'title'=>disaster_seismic_text($one('/r:Report/h:Head/h:Title'),512),
        'headline'=>disaster_seismic_text($one('/r:Report/h:Head/h:Headline/h:Text'),4096),
        'region_match'=>$exact?'official_municipality':($scopeMatch?'office_context':'unconfirmed'),'areas'=>array_values($areas)];
}

function disaster_flood_reduce(array $reports): array
{
    $latest=[];$seen=[];$priority=['発表'=>0,'訂正'=>1,'取消'=>2];
    usort($reports,static fn($a,$b)=>[$a['reported_at'],$a['published_at'],$a['serial'],$priority[$a['info_type']],$a['source_url']]<=>[$b['reported_at'],$b['published_at'],$b['serial'],$priority[$b['info_type']],$b['source_url']]);
    foreach($reports as $r){
        if(isset($seen[$r['source_url']]))continue;$seen[$r['source_url']]=true;
        $latest[$r['event_id']]=$r;
    }
    $out=array_values($latest);
    usort($out,static fn($a,$b)=>[$b['region_match']!=='unconfirmed',$b['reported_at']]<=>[$a['region_match']!=='unconfirmed',$a['reported_at']]);
    return $out;
}

/** Bounded on-demand acquisition. Never infer nationwide completeness from a feed window. */
function disaster_weather_snapshot(array $cfg,?DisasterSource $source=null,?callable $clock=null): array
{
    $source??=new DisasterSource();$clock??='time';$now=(int)$clock();$start=microtime(true);
    $cats=array_values(array_intersect($cfg['categories'],['weather','landslide','flood']));
    $weatherCats=array_values(array_intersect($cats,['weather','landslide']));
    if($cats===[])return ['data_status'=>'not_configured','regions'=>[],'flood_reports'=>[],'sources'=>[],'complete'=>false,'limited'=>false];
    $feeds=[];$entries=[];$partial=false;$limited=false;$attempts=0;
    $load=static function($name)use($source,&$feeds,&$entries,&$partial){
        $f=$source->feed($name);$feeds[$name]=array_diff_key($f,['entries'=>true]);
        if($f['data_status']!=='retrieved'||!is_array($f['entries']))$partial=true;
        foreach($f['entries']??[] as $e)$entries[$e['url']]=$e;
    };
    // Two high-frequency feeds, long feed only to recover baseline or river history.
    if($weatherCats!==[])$load('regular.xml');
    $load('extra.xml');
    $base=null;$baseFetched=null;$baseFresh=false;$deltas=[];$flood=[];$catalogUpdated=null;
    $get=static function($e)use($source,&$attempts,&$partial,&$limited,$start){
        if(microtime(true)-$start>10||$attempts>=16){$limited=true;$partial=true;return null;}
        $attempts++;$d=$source->detail($e['url']);
        if($d['data_status']!=='retrieved'||!is_string($d['xml']))$partial=true;
        return is_string($d['xml'])?$d:null;
    };
    $sort=static function($a,$b){return [$b['updated_at'],$b['url']]<=>[$a['updated_at'],$a['url']];};
    $tryBase=static function()use(&$entries,$sort,$get,$cfg,$source,&$base,&$baseFetched,&$baseFresh,&$partial,&$catalogUpdated){
        $list=array_values(array_filter($entries,static fn($e)=>$e['code']==='VPWS50'));usort($list,$sort);
        foreach(array_slice($list,0,2) as $e){
            $d=$get($e);if($d===null)continue;
            try{$p=disaster_weather_report($d['xml'],$e['url'],$cfg['regions']);
                if($p===null||$p['info_type']==='取消'){$partial=true;continue;}
                $base=$p;$baseFetched=$d['fetched_at'];$baseFresh=$d['data_status']==='retrieved';
                if($baseFresh&&$p['info_type']!=='取消'){
                    $snapshot=['schema'=>1,'source_url'=>$p['source_url'],'reported_at'=>gmdate('c',$p['reported_at']),
                        'regions'=>array_map(static fn($r)=>[$r['scope'],$r['code'],$r['name']],$p['catalog'])];
                    try{$catalogUpdated=$source->publishRegionCatalog($snapshot);}catch(RuntimeException|JsonException){$catalogUpdated=false;}
                }
                break;
            }catch(RuntimeException|InvalidArgumentException){$partial=true;}
        }
    };
    if($weatherCats!==[]){
        $tryBase();
        if($base===null&&microtime(true)-$start<10){$load('regular_l.xml');$tryBase();}
        // Match publishing office through official hierarchy, not code prefix.
        $offices=[];$map=disaster_seismic_region_map();$ctx=disaster_seismic_region_context($cfg['regions']);
        foreach($cfg['regions'] as $r)if($r['scope']==='office')$offices[$r['code']]=true;
        foreach($ctx['cities'] as $city=>$matched)if(isset($map[$city]))$offices[$map[$city][3]]=true;
        // Unmapped configured areas must remain uncertain, not be silently discarded.
        $candidate=array_values(array_filter($entries,static function($e)use($offices,$base,$weatherCats){
            if(!isset(disaster_weather_families()[$e['code']])||!isset($offices[$e['office_code']]))return false;
            if(!in_array($e['code']==='VPWW56'?'landslide':'weather',$weatherCats,true))return false;
            return $base===null||$e['updated_at']>=$base['reported_at'];
        }));
        usort($candidate,$sort);
        // At most latest two per publishing office and family, plus a global request ceiling.
        $counts=[];
        foreach($candidate as $e){
            $key=$e['office_code'].':'.$e['code'];$counts[$key]=($counts[$key]??0)+1;
            if($counts[$key]>2){$limited=true;continue;}
            $d=$get($e);if($d===null)continue;
            try{$p=disaster_weather_report($d['xml'],$e['url'],$cfg['regions']);if($p!==null)$deltas[]=$p;}
            catch(RuntimeException|InvalidArgumentException){$partial=true;}
        }
        if($base===null||!$baseFresh||$now-$base['reported_at']>7200)$partial=true;
    }
    if(in_array('flood',$cats,true)){
        if(microtime(true)-$start<10)$load('extra_l.xml');else{$limited=true;$partial=true;}
        $list=array_values(array_filter($entries,static fn($e)=>preg_match('/^VXKO[5-8][0-9]$/D',$e['code'])===1));usort($list,$sort);
        if(count($list)>8)$limited=true;
        foreach(array_slice($list,0,8) as $e){
            $d=$get($e);if($d===null)continue;
            try{$p=disaster_flood_report($d['xml'],$e['url'],$cfg['regions']);if($p!==null)$flood[]=$p;}
            catch(RuntimeException|InvalidArgumentException){$partial=true;}
        }
    }
    $reduced=$weatherCats!==[]?disaster_weather_reduce($base,$deltas,$cfg['regions'],$weatherCats):['regions'=>[],'partial'=>false];
    $partial=$partial||$reduced['partial']||$limited;
    return ['data_status'=>$partial?'partial':'retrieved','regions'=>$reduced['regions'],'flood_reports'=>disaster_flood_reduce($flood),
        'sources'=>$feeds,'complete'=>false,'limited'=>$limited,'attempted_details'=>$attempts,
        'aggregate_at'=>$base['reported_at']??null,'aggregate_fetched_at'=>$baseFetched,'catalog_count'=>count($base['catalog']??[]),'catalog_published'=>$catalogUpdated,'categories'=>$cats];
}

function disaster_combined_snapshot(array $cfg): array
{
    require_once __DIR__.'/disaster_extra.php';
    // Shared overall deadline; each transfer is still bounded by the common HTTP timeout.
    $source=new DisasterSource(null,microtime(true)+22);
    $weather=disaster_weather_snapshot($cfg,$source);
    $seismic=disaster_seismic_snapshot($cfg,$source);
    $seismic['weather']=$weather;
    $seismic['extra']=disaster_extra_snapshot($cfg,$source);
    require_once __DIR__.'/disaster_display.php';
    $display=disaster_display_index($seismic,$cfg);
    $history=(new JmaXmlCache())->mergeDisasterHistory($cfg,$display['items']);
    $seismic['presentation']=$display+['history'=>$history,'schema'=>1,'retention_days'=>30,'history_limit'=>120];
    require_once __DIR__.'/disaster_voice.php';
    $seismic['voice']=disaster_voice_snapshot($seismic,$cfg);
    return $seismic;
}
