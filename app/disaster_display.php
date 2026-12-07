<?php
declare(strict_types=1);

/** D6: display priorities, not a new official hazard-level scale. Keep official
 * category/level/status verbatim. Never turn missing information into clearance. */
function disaster_display_text(mixed $v,int $limit=300): string
{
    if(!is_string($v))return '';
    return mb_substr(trim($v),0,$limit,'UTF-8');
}
function disaster_display_rank(string $name,?int $level=null): int
{
    if($level!==null&&$level>=2&&$level<=5)return $level>=4?4:($level===3?3:2);
    if(str_contains($name,'特別警報')||str_contains($name,'危険警報'))return 4;
    if(str_contains($name,'警報'))return 3;
    if(str_contains($name,'注意報')||str_contains($name,'注意情報'))return 2;
    return 1;
}
function disaster_display_region_rank(string $match): int
{
    return match($match){'official_municipality','municipality_observation'=>2,'office_context','official_area_context','earthquake_area_context'=>1,default=>0};
}
function disaster_display_sort(array $rows): array
{
    usort($rows,static fn($a,$b)=>[$b['priority'],$b['region_rank'],$b['reported_at'],$b['revision']]<=>[$a['priority'],$a['region_rank'],$a['reported_at'],$a['revision']]);
    return $rows;
}
function disaster_display_item(string $category,string $identity,array $r,string $title,string $summary,int $rank,int $local,string $state,array $ref,array $regions=[]): ?array
{
    $url=$r['source_url']??null;$stamp=$r['reported_at']??null;
    if(!is_string($url)||(jma_xml_policy($url)['kind']??null)!=='detail'||!is_int($stamp)||$stamp<1||$title==='')return null;
    $title=disaster_display_text($title,180);$summary=disaster_display_text($summary,500);
    $key=hash('sha256',$category."\0".$identity);
    // Repeated aggregate snapshots with the same official warning state and issue
    // time are one revision, not a new history entry every hour.
    $rev=hash('sha256',json_encode([$key,$stamp,$title,$summary,$rank,$state,$r['info_type']??'発表',
        $r['official_code']??null,$r['serial']??null,$ref['kind']==='weather'?null:$url],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE));
    return ['key'=>$key,'revision'=>$rev,'category'=>$category,'title'=>$title,'summary'=>$summary,
        'priority'=>$rank,'region_rank'=>$local,'state'=>$state,'reported_at'=>$stamp,'published_at'=>is_int($r['published_at']??null)?$r['published_at']:$stamp,
        'serial'=>is_int($r['serial']??null)?$r['serial']:0,'info_type'=>in_array($r['info_type']??null,['発表','訂正','取消'],true)?$r['info_type']:'発表','source_url'=>$url,
        'region_labels'=>array_slice(array_values(array_unique(array_filter(array_map(static fn($v)=>disaster_display_text($v,100),$regions)))),0,10),
        'stale'=>($r['data_status']??'retrieved')!=='retrieved','ref'=>$ref];
}
/** Normalize already validated API reports into a compact unified display index.
 * Keep details in the original response, addressed by server-generated indices. */
function disaster_display_index(array $snapshot,array $cfg): array
{
    $rows=[];$selected=$cfg['categories'];$catalog=disaster_region_catalog()['regions'];
    $label=static fn($r)=>$catalog[($r['scope']??'').':'.($r['code']??'')]['name']??($r['name']??$r['code']??'地域不明');
    $add=static function(?array $r)use(&$rows,$selected){if($r!==null&&in_array($r['category'],$selected,true))$rows[]=$r;};
    foreach($snapshot['reports']??[] as $i=>$r){
        $category=$r['category']==='tsunami_observation'?'tsunami':$r['category'];
        $cancel=($r['info_type']??'')==='取消';$rank=1;$state=$cancel?'cancelled':'reported';
        $labels=[];$local=disaster_display_region_rank($r['region_match']??'');$summary='';
        if($category==='earthquake'){
            $summary=implode(' / ',array_filter([$r['hypocenter']??null,isset($r['magnitude'])?'M'.$r['magnitude']:null,$r['max_intensity']??null,$r['depth_text']??null]));
            $intensity=$r['max_intensity']??'';
            $rank=match($intensity){'震度7','震度6強','震度6弱'=>4,'震度5強','震度5弱'=>3,'震度4'=>2,default=>1};
            foreach($r['matched_regions']??[] as $a)$labels[]=$label($a);
        }elseif($r['category']==='tsunami'){
            $areas=$r['tsunami_areas']??[];$prior=$r['prior_tsunami_areas']??[];
            $parts=[];$ranks=['major_warning'=>4,'warning'=>3,'advisory'=>2];$lifted=0;
            foreach($areas as $a){
                $rank=max($rank,$ranks[$a['status']]??1);
                if(isset($ranks[$a['status']]))$parts[]=$a['name'].'：'.($a['official_name']??'');
                if($a['status']==='lifted')$lifted++;
                if(!empty($a['region_context'])){$local=max(1,$local);$labels[]=$a['name'];}
            }
            foreach($prior as $a){$rank=max($rank,$ranks[$a['status']]??1);if(!empty($a['region_context'])){$local=max(1,$local);$labels[]=$a['name'];}}
            if($rank>1&&!$cancel)$state=$parts!==[]?'warning_reported':'unconfirmed';
            elseif($areas!==[]&&$lifted===count($areas)&&!$cancel)$state='lifted';
            $summary=implode(' / ',array_slice($parts,0,3));if(count($parts)>3)$summary.=' 他'.(count($parts)-3).'区域';
            if($prior!==[])$summary.=' / 以前の警報区域・状態未確認';
        }
        if($summary==='')$summary=$r['headline']??'';
        // Do not collapse different earthquake telegram families; same event may have distinct observations.
        $identity=($r['code']??'').':'.($r['event_id']??$r['source_url']??'');
        $add(disaster_display_item($category,$identity,$r,$r['title']??$r['code']??'地震・津波情報',$summary,$cancel?1:$rank,$local,$state,['kind'=>'seismic','index'=>$i],$labels));
    }
    $weather=$snapshot['weather']??[];
    foreach($weather['regions']??[] as $i=>$region){
        $area=$region['region'];$name=$label($area);
        foreach($region['warnings']??[] as $j=>$w){
            $family=$w['family']??'unknown';$code=$w['official_code']??'';$title=$w['official_name']??'種別不明';
            // Warning level changes within a family are revisions; unrelated wind
            // and miscellaneous warnings retain separate identities.
            $slot=in_array($family,['VPWW55','VPWW56','VPWW57','VPWW59','VPWW60'],true)?$family:($family==='VPWW58'?$family.':'.(str_contains($title,'雪')?'snow_wind':'wind'):$family.':'.$code);
            $state=match($w['status']??'unknown'){'active'=>'warning_reported','lifted'=>'lifted',default=>'unconfirmed'};
            $rank=$state==='lifted'?1:disaster_display_rank($title,$w['official_level']??null);
            $w['data_status']=($region['data_status']??'unknown')==='retrieved'&&($weather['data_status']??'unknown')==='retrieved'?'retrieved':'partial';
            $add(disaster_display_item($w['category'],$area['scope'].':'.$area['code'].':'.$slot,$w,$title,$name.'：'.($w['official_status']??'状態不明').(!empty($w['full_status'])?' / '.$w['full_status']:''),$rank,2,$state,['kind'=>'weather','region'=>$i,'index'=>$j],[$name]));
        }
    }
    foreach($weather['flood_reports']??[] as $i=>$r){
        $rank=1;$allLifted=!empty($r['areas']);$summary=[];
        foreach($r['areas']??[] as $a){
            if($a['status']!=='lifted'){$allLifted=false;$rank=max($rank,disaster_display_rank($a['official_name']??'',$a['official_level']??null));}
            $summary[]=($a['name']??'').'：'.($a['official_name']??'');
        }
        $state=($r['info_type']??'')==='取消'?'cancelled':($allLifted?'lifted':($rank>1?'warning_reported':'reported'));
        $r['data_status']=$weather['data_status']??'unknown';
        $add(disaster_display_item('flood',$r['event_id']??$r['source_url']??'',$r,$r['title']??'指定河川洪水予報',implode(' / ',array_slice($summary,0,3))?:($r['headline']??''),$state==='cancelled'?1:$rank,disaster_display_region_rank($r['region_match']??''),$state,['kind'=>'flood','index'=>$i]));
    }
    foreach($snapshot['extra']['reports']??[] as $i=>$r){
        $rank=1;$state='reported';$summary=$r['headline']??'';$labels=[];
        if($r['category']==='volcano'){
            $parts=[];
            foreach($r['volcanoes']??[] as $v){
                $parts[]=$v['name'].'：'.($v['official_name']??'');
                $level=$v['alert_level']??null;
                if($r['code']==='VFVO50'){
                    $rank=max($rank,($level!==null?($level>=4?4:($level===3?3:($level===2?2:1))):disaster_display_rank($v['official_name']??'')));
                }
            }
            if($r['code']==='VFVO56')$rank=3;
            if($parts!==[])$summary=implode(' / ',array_slice($parts,0,3)).(count($parts)>3?' 他'.(count($parts)-3).'件':'');
            foreach($r['local_areas']??[] as $a)$labels[]=$a['name'];
        }elseif($r['category']==='typhoon'){
            $p=$r['typhoon_points'][0]??[];
            $summary=implode(' / ',array_filter([$p['official_type']??null,$p['location']??$p['position_description']??null,$p['intensity']??null,isset($p['pressure']['value'])?$p['pressure']['value'].' hPa':null]))?:$summary;
            $rank=2; // track information is not a local warning
        }else{
            $name=$r['advisory_name']??'';
            $rank=match($name){'巨大地震警戒'=>4,'巨大地震注意'=>3,'調査中'=>2,default=>1};
            if(in_array($r['code']??'',['VPBS50','VPHW50','VPHW51','VPOA50','VYSE60'],true))$rank=max(2,$rank);
            if($name!=='')$summary=$name.' / '.$summary;
        }
        if(($r['info_type']??'')==='取消'){$state='cancelled';$rank=1;}
        elseif(($r['validity']??'')==='expired')$state='expired';
        elseif($rank>=3||($r['category']==='volcano'&&($r['code']??'')==='VFVO50'&&$rank>=2))$state='warning_reported';
        $key=($r['category']==='typhoon'?'typhoon':($r['code']??'')).':'.($r['office_code']??'').':'.($r['identity']??$r['source_url']??'');
        $add(disaster_display_item($r['category'],$key,$r,$r['title']??$r['official_title']??'防災情報',$summary,$rank,disaster_display_region_rank($r['region_match']??''),$state,['kind'=>'extra','index'=>$i],$labels));
    }
    // Deduplicate identical revisions across sources without collapsing different scoped regions.
    $unique=[];foreach($rows as $r){if(!isset($unique[$r['revision']])||($unique[$r['revision']]['stale']&&!$r['stale']))$unique[$r['revision']]=$r;}
    $health=[];foreach(['seismic'=>$snapshot,'weather'=>$weather,'extra'=>$snapshot['extra']??[]] as $key=>$value){
        if(($value['data_status']??'not_configured')==='not_configured')continue;
        $health[$key]=['status'=>$value['data_status']??'unknown','limited'=>(bool)($value['limited']??false),'sources'=>$value['sources']??[]];
    }
    return ['items'=>disaster_display_sort(array_values($unique)),'health'=>$health];
}

/** Cache identity uses only the normalized public-data selection, never owner,
 * title, session ID or a caller-provided filename. Order does not matter. */
function disaster_history_key(array $cfg): string
{
    $regions=array_map(static fn($r)=>$r['scope'].':'.$r['code'],$cfg['regions']);sort($regions,SORT_STRING);
    $cats=$cfg['categories'];sort($cats,SORT_STRING);
    return hash('sha256',json_encode([$regions,$cats],JSON_THROW_ON_ERROR));
}
const DISASTER_HISTORY_TTL=2592000;
const DISASTER_HISTORY_LIMIT=120;
/** Validate compact persisted records. No refs or raw XML are persisted. */
function disaster_history_record_valid(array $r,int $now): bool
{
    foreach(['key','revision'] as $k)if(!is_string($r[$k]??null)||preg_match('/\A[a-f0-9]{64}\z/D',$r[$k])!==1)return false;
    if(!is_string($r['category']??null)||!isset(disaster_categories()[$r['category']])||!is_string($r['title']??null)||strlen($r['title'])>720
        ||!is_string($r['summary']??null)||strlen($r['summary'])>2000||!is_int($r['priority']??null)||$r['priority']<1||$r['priority']>4
        ||!is_int($r['region_rank']??null)||$r['region_rank']<0||$r['region_rank']>2
        ||!in_array($r['state']??null,['reported','warning_reported','unconfirmed','lifted','cancelled','expired'],true)
        ||!is_int($r['reported_at']??null)||$r['reported_at']<1||$r['reported_at']>$now+300
        ||!is_int($r['published_at']??null)||$r['published_at']<1||$r['published_at']>$now+300
        ||!is_int($r['serial']??null)||$r['serial']<0||$r['serial']>999999999||!in_array($r['info_type']??null,['発表','訂正','取消'],true)
        ||!is_int($r['last_seen_at']??null)||$r['last_seen_at']<1||$r['last_seen_at']>$now+300
        ||!is_bool($r['stale']??null)||!is_array($r['region_labels']??null)||count($r['region_labels'])>10
        ||(jma_xml_policy($r['source_url']??null)['kind']??null)!=='detail')return false;
    foreach($r['region_labels'] as $l)if(!is_string($l)||strlen($l)>400)return false;
    return true;
}

/** Order by official evidence, never by when the user happened to refresh. */
function disaster_history_order(array $r): array
{
    return [$r['reported_at'],$r['published_at'],$r['serial'],['発表'=>0,'訂正'=>1,'取消'=>2][$r['info_type']]];
}

/** History is acquired evidence, not an authoritative active-alert database.
 * An old warning that disappears from the feed remains explicitly unconfirmed.
 * Explicit newer lifts supersede it; cancellations never mean safety. */
function disaster_history_merge(array $old,array $items,int $now): array
{
    $records=[];$current=[];$truncated=false;
    foreach($old as $r)if(is_array($r)&&disaster_history_record_valid($r,$now)&&$r['reported_at']>=$now-DISASTER_HISTORY_TTL)$records[$r['revision']]=$r;
    foreach($items as $r){
        $current[$r['revision']]=true;$record=$r;unset($record['ref']);
        $record['last_seen_at']=$now;
        if(disaster_history_record_valid($record,$now)&&$record['reported_at']>=$now-DISASTER_HISTORY_TTL){
            $existing=$records[$record['revision']]??null;
            if($existing===null||disaster_history_order($record)>=disaster_history_order($existing))$records[$record['revision']]=$record;
            else $records[$record['revision']]['last_seen_at']=$now;
        }
    }
    // Latest evidence and latest prior warning for each identity. A cancellation
    // does not imply that the warning is lifted; retain prior warning as unknown.
    $ordered=array_values($records);
    usort($ordered,static fn($a,$b)=>[disaster_history_order($b),$b['revision']]<=>[disaster_history_order($a),$a['revision']]);
    $latest=[];$warnings=[];$conflict=false;
    foreach($ordered as $r){
        if(isset($latest[$r['key']])&&disaster_history_order($r)===disaster_history_order($latest[$r['key']])&&$r['revision']!==$latest[$r['key']]['revision'])$conflict=true;
        $latest[$r['key']]??=$r;
        if($r['state']==='warning_reported'||($r['state']==='unconfirmed'&&$r['priority']>=2))$warnings[$r['key']]??=$r;
    }
    $superseded=[];
    foreach($items as $r){
        $l=$latest[$r['key']]??null;
        if($l!==null&&$l['revision']!==$r['revision']&&disaster_history_order($l)>disaster_history_order($r))$superseded[]=$r['revision'];
    }
    $unconfirmed=[];
    foreach($warnings as $key=>$r){
        $l=$latest[$key];
        // Only a newer explicit lift or warning revision supersedes earlier warning.
        if($l['revision']!==$r['revision']&&$l['state']==='lifted'&&disaster_history_order($l)>disaster_history_order($r))continue;
        if(isset($current[$r['revision']])&&$l['revision']===$r['revision'])continue;
        $r['state']='unconfirmed';$r['stale']=true;$unconfirmed[]=$r;
    }
    $unconfirmed=disaster_display_sort($unconfirmed);
    // Preserve unresolved evidence ahead of routine historical records under the cap.
    $keep=[];foreach($unconfirmed as $r)$keep[$r['revision']]=$records[$r['revision']];
    foreach($ordered as $r)$keep[$r['revision']]??=$r;
    if(count($keep)>DISASTER_HISTORY_LIMIT)$truncated=true;
    $keep=array_slice($keep,0,DISASTER_HISTORY_LIMIT,true);
    $history=array_values($keep);
    usort($history,static fn($a,$b)=>[$b['reported_at'],$b['revision']]<=>[$a['reported_at'],$a['revision']]);
    return ['records'=>$history,'unconfirmed'=>array_slice($unconfirmed,0,DISASTER_HISTORY_LIMIT),'truncated'=>$truncated,'superseded'=>array_values(array_unique($superseded)),'conflict'=>$conflict];
}
