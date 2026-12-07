<?php
declare(strict_types=1);

require_once __DIR__.'/disaster_display.php';

/** D7: read-only projection of validated owner-scoped D6 evidence.
 * No external I/O, synthesis, notifications, playback or delivery tracking. */
const DISASTER_VOICE_LIMIT=24;
const DISASTER_VOICE_SUMMARY_LIMIT=4;
const DISASTER_VOICE_RECHECK_SECONDS=60;

function disaster_voice_text(mixed $value,int $limit): string
{
    if(!is_string($value)||preg_match('//u',$value)!==1)return '';
    $s=trim(preg_replace('/[\p{C}\s<>]+/u',' ',strip_tags($value))??'');
    if(mb_strlen($s,'UTF-8')>$limit)$s=mb_substr($s,0,$limit-1,'UTF-8').'…';
    return $s;
}
function disaster_voice_time(int $stamp): string
{
    return (new DateTimeImmutable('@'.$stamp))->setTimezone(new DateTimeZone('Asia/Tokyo'))->format('Y年n月j日G時i分');
}
function disaster_voice_group(string $category): string
{
    return match($category){
        'earthquake','tsunami'=>'seismic','weather','landslide','flood'=>'weather',default=>'extra',
    };
}

/** Feed health is separate from event age and report validity. No feed window
 * establishes absence of a warning. Stale source evidence is not current. */
function disaster_voice_health(array $health,int $now): array
{
    $out=[];
    foreach(['seismic','weather','extra'] as $key){
        if(!is_array($health[$key]??null))continue;
        $h=$health[$key];$sources=[];$partial=($h['limited']??false)===true||($h['status']??null)!=='retrieved';
        foreach($h['sources']??[] as $name=>$s){
            if(!in_array($name,jma_feed_names(),true)||!is_array($s))continue;
            $fetched=$s['fetched_at']??null;$stamp=$s['source_updated_at']??null;
            $status=in_array($s['data_status']??null,['retrieved','stale','unknown'],true)?$s['data_status']:'unknown';
            $ttl=str_ends_with($name,'_l.xml')?3600:60;
            if(!is_int($fetched)||$fetched<1||$fetched>$now){$fetched=null;$status='unknown';}
            elseif($status==='retrieved'&&$now-$fetched>=$ttl)$status='stale';
            if($status!=='retrieved')$partial=true;
            $sources[$name]=['data_status'=>$status,'fetched_at'=>$fetched,
                'source_updated_at'=>is_int($stamp)&&$stamp>0&&$stamp<=$now+300?$stamp:null,
                'recheck_at'=>$status==='retrieved'?$fetched+$ttl:null];
        }
        if($sources===[])$partial=true;
        $out[$key]=['data_status'=>$partial?'partial':'retrieved','limited'=>($h['limited']??false)===true,'sources'=>$sources,'complete'=>false];
    }
    return $out;
}

/** Only explicit structured fields; never derive severity from arbitrary prose.
 * D6 priority is a presentation priority, not an official alert level. */
function disaster_voice_official(array $snapshot,array $row): array
{
    $ref=$row['ref']??[];$kind=$ref['kind']??null;$index=$ref['index']??null;$report=null;
    if(!is_int($index))return [];
    if($kind==='seismic')$report=$snapshot['reports'][$index]??null;
    elseif($kind==='flood')$report=$snapshot['weather']['flood_reports'][$index]??null;
    elseif($kind==='extra')$report=$snapshot['extra']['reports'][$index]??null;
    elseif($kind==='weather'&&is_int($ref['region']??null)){
        $region=$snapshot['weather']['regions'][$ref['region']]??[];
        $report=$region['warnings'][$index]??null;
    }
    if(!is_array($report)||($report['source_url']??null)!==$row['source_url'])return [];
    $out=[];
    foreach(['event_id','official_code','official_status','advisory_code','advisory_name','max_intensity'] as $key){
        $s=disaster_voice_text($report[$key]??null,128);
        if($s!=='')$out[$key]=$s;
    }
    foreach(['official_level','occurred_at','expires_at','valid_until','fetched_at'] as $key){
        if(is_int($report[$key]??null)&&$report[$key]>0)$out[$key]=$report[$key];
    }
    foreach(['magnitude','depth_km'] as $key){
        if((is_float($report[$key]??null)||is_int($report[$key]??null))&&is_finite((float)$report[$key]))$out[$key]=$report[$key];
    }
    if($kind==='weather'&&is_array($region['region']??null)){
        $a=$region['region'];
        if(is_string($a['scope']??null)&&is_string($a['code']??null)&&disaster_valid_region_code($a['scope'],$a['code']))
            $out['area']=['scope'=>$a['scope'],'code'=>$a['code'],'name'=>disaster_voice_text($a['name']??null,100)];
    }
    if($kind==='seismic'&&($row['category']??null)==='tsunami'){
        $areas=[];
        foreach(array_slice($report['tsunami_areas']??[],0,10) as $a){
            $areas[]=['code'=>disaster_voice_text($a['code']??null,32),'name'=>disaster_voice_text($a['name']??null,100),
                'official_name'=>disaster_voice_text($a['official_name']??null,150),'status'=>disaster_voice_text($a['status']??null,32)];
        }
        $out['tsunami_areas']=$areas;$out['tsunami_area_count']=count($report['tsunami_areas']??[]);
    }
    if($kind==='flood'||($kind==='extra'&&$row['category']==='volcano')){
        $field=$kind==='flood'?'areas':'volcanoes';$entries=[];
        foreach(array_slice($report[$field]??[],0,10) as $a){
            $entries[]=['code'=>disaster_voice_text($a['code']??null,32),'name'=>disaster_voice_text($a['name']??null,100),
                'official_name'=>disaster_voice_text($a['official_name']??null,150),
                'official_code'=>disaster_voice_text($a['official_code']??null,32),
                'official_level'=>is_int($a['official_level']??$a['alert_level']??null)?($a['official_level']??$a['alert_level']):null,
                'status'=>disaster_voice_text($a['status']??$a['condition']??null,64)];
        }
        $out[$field]=$entries;$out[$field.'_count']=count($report[$field]??[]);
    }
    if($kind==='extra'&&$row['category']==='typhoon'){
        $point=$report['typhoon_points'][0]??null;
        if(is_array($point)){
            $p=[];
            foreach(['official_type','number','name','name_kana','location','intensity','direction','class','size'] as $key){
                $v=disaster_voice_text($point[$key]??null,100);if($v!=='')$p[$key]=$v;
            }
            if(is_int($point['at']??null))$p['at']=$point['at'];
            foreach(['pressure'=>'hPa','speed'=>'km/h','max_wind'=>'m/s','max_gust'=>'m/s','forecast_radius'=>'km'] as $key=>$unit){
                $m=$point[$key]??null;
                if(!is_array($m)||($m['unit']??null)!==$unit)continue;
                $v=$m['value']??null;
                $p[$key]=['value'=>(is_int($v)||is_float($v))&&is_finite((float)$v)?$v:null,'unit'=>$unit,
                    'description'=>disaster_voice_text($m['description']??null,100),'condition'=>disaster_voice_text($m['condition']??null,100)];
            }
            $out['first_typhoon_point']=$p;$out['typhoon_point_count']=count($report['typhoon_points']);
        }
    }
    return $out;
}

function disaster_voice_item(array $snapshot,array $row,array $health,int $now,bool $historical=false): ?array
{
    $record=$row;$record['last_seen_at']=$record['last_seen_at']??$now;
    if(!disaster_history_record_valid($record,$now))return null;
    $category=$row['category'];$state=$row['state'];$group=disaster_voice_group($category);
    $historical=$historical||$state==='unconfirmed';
    $official=$historical?[]:disaster_voice_official($snapshot,$row);
    $validUntil=$official['valid_until']??$official['expires_at']??null;
    $expired=$state==='expired'||($validUntil!==null&&$validUntil<=$now);
    $dataStatus=$historical?'unknown':($row['stale']?'stale':($health[$group]['data_status']??'unknown'));
    $title=disaster_voice_text($row['title'],150);$summary=disaster_voice_text($row['summary'],260);
    if($title==='')return null;
    $region=match($row['region_rank']){2=>'matched',1=>'related',default=>'unconfirmed'};
    $labels=array_values(array_filter(array_map(static fn($v)=>disaster_voice_text($v,80),$row['region_labels'])));
    $speech=disaster_voice_time($row['reported_at']).'発表の気象庁電文です。'.disaster_categories()[$category].'。';
    if($historical)$speech.='以前に取得した情報です。現在の発表状況は未確認です。解除を意味しません。';
    elseif($dataStatus!=='retrieved')$speech.='取得状態が不完全、または最新ではありません。現在の発表状況は公式情報で確認してください。';
    if($row['info_type']==='訂正')$speech.='訂正電文です。';
    if($row['info_type']==='取消'||$state==='cancelled'){
        $speech.='取消電文です。警報解除や安全を意味しません。';
        // Do not read superseded hazard descriptions as current warnings.
        $speech.=$title.'。';
    }else{
        if($state==='lifted')$speech.='対象の警報等の解除電文です。他の災害や現在の安全を意味しません。';
        elseif($expired)$speech.='電文の有効期限が経過しています。警報解除とは別です。';
        if($region==='matched')$speech.='登録地域と一致する情報です。';
        elseif($region==='related')$speech.='登録地域に関連する広域情報です。個別の対象範囲は未確認です。';
        else $speech.='登録地域との関連は未確認です。';
        $speech.=$title.'。';
        if($summary!==''&&$summary!==$title)$speech.=$summary.'。';
    }
    // Revision ID remains stable across reads; a future consumer must track
    // delivered IDs privately. Never use shared history as a delivery ledger.
    return ['event_key'=>$row['key'],'revision_id'=>$row['revision'],'deduplication_key'=>'disaster:v1:'.$row['revision'],
        'category'=>$category,'category_name'=>disaster_categories()[$category],
        'priority'=>$row['priority'],'priority_kind'=>'presentation_only','state'=>$state,'info_type'=>$row['info_type'],
        'reported_at'=>$row['reported_at'],'published_at'=>$row['published_at'],'serial'=>$row['serial'],
        'data_status'=>$dataStatus,'historical'=>$historical,'region_match'=>$region,'region_labels'=>$labels,
        'official'=>$official,'official_valid_until'=>$validUntil,'expired'=>$expired,
        'source_code'=>preg_match('/_([A-Z]{4}[0-9]{2})_[0-9]{6}\.xml$/D',$row['source_url'],$m)===1?$m[1]:null,
        'source_url'=>$row['source_url'],'title'=>$title,'summary'=>$summary,'speech_text'=>$speech,
        'automatic_delivery_allowed'=>false];
}

/** Additive versioned voice contract aligned with Weather (speech_text,
 * language) and Traffic (evaluated_at, validity, structured source health).
 * valid_until is a recheck deadline, not official alert validity. */
function disaster_voice_snapshot(array $snapshot,array $cfg,?int $now=null): array
{
    $now??=time();$p=$snapshot['presentation']??[];$h=$p['history']??[];
    $health=disaster_voice_health($p['health']??[],$now);
    $selected=array_values(array_intersect(array_keys(disaster_categories()),$cfg['categories']));
    $regions=[];$catalog=disaster_region_catalog()['regions'];
    foreach($cfg['regions'] as $a)$regions[]=['scope'=>$a['scope'],'code'=>$a['code'],'name'=>disaster_voice_text($catalog[$a['scope'].':'.$a['code']]['name']??null,100)];
    $superseded=array_fill_keys($h['superseded']??[],true);$candidates=[];
    foreach($p['items']??[] as $r){
        if(!isset($superseded[$r['revision']])&&in_array($r['category'],$selected,true))$candidates[$r['revision']]=[$r,false];
    }
    foreach($h['unconfirmed']??[] as $r){
        if(in_array($r['category'],$selected,true)&&!isset($candidates[$r['revision']]))$candidates[$r['revision']]=[$r,true];
    }
    // History is not replayed as newly issued notifications.
    $rows=[];$invalid=0;foreach($candidates as [$r,$historical]){
        $item=disaster_voice_item($snapshot,$r,$health,$now,$historical);if($item!==null)$rows[]=$item;else $invalid++;
    }
    usort($rows,static fn($a,$b)=>[$b['priority'],$b['region_match']==='matched'?2:($b['region_match']==='related'?1:0),$b['reported_at'],$b['revision_id']]<=>[$a['priority'],$a['region_match']==='matched'?2:($a['region_match']==='related'?1:0),$a['reported_at'],$a['revision_id']]);
    $count=count($rows);$items=array_slice($rows,0,DISASTER_VOICE_LIMIT);
    $partial=$invalid>0||$health===[]||($h['storage_status']??null)!=='stored'||($h['conflict']??false)||($h['truncated']??false)||$count>count($items);
    foreach($selected as $category)if(($health[disaster_voice_group($category)]['data_status']??null)!=='retrieved')$partial=true;
    foreach($items as $item)if($item['data_status']!=='retrieved')$partial=true;
    $text=disaster_voice_time($now).'時点で確認できた防災情報です。';
    if($partial)$text.='取得状態または履歴が一部未確認です。';
    $text.=$count.'件の電文情報があります。';
    if($count===0)$text.='確認できた電文がないことは、警報なしや安全を意味しません。';
    foreach(array_slice($items,0,DISASTER_VOICE_SUMMARY_LIMIT) as $r)$text.=$r['speech_text'];
    if($count>DISASTER_VOICE_SUMMARY_LIMIT)$text.='ほか'.($count-DISASTER_VOICE_SUMMARY_LIMIT).'件の電文情報があります。詳細を確認してください。';
    $text.='防災情報は補助情報です。最新の発表や避難判断は気象庁、自治体などの公式情報に従ってください。';
    $deadline=$now+DISASTER_VOICE_RECHECK_SECONDS;
    foreach($health as $g)foreach($g['sources'] as $s)if($s['recheck_at']!==null)$deadline=min($deadline,$s['recheck_at']);
    foreach($items as $r)if($r['official_valid_until']!==null&&$r['official_valid_until']>$now)$deadline=min($deadline,$r['official_valid_until']);
    return ['schema'=>1,'type'=>'disaster','language'=>'ja-JP','locale'=>'ja-JP','timezone'=>'Asia/Tokyo',
        'evaluated_at'=>$now,'valid_until'=>$deadline,'valid_until_kind'=>'recheck_deadline',
        'data_status'=>$partial?'partial':'retrieved','complete'=>false,'automatic_delivery_allowed'=>false,
        'regions'=>$regions,'categories'=>$selected,'sources'=>$health,'history_status'=>$h['storage_status']??'unavailable',
        'history_conflict'=>($h['conflict']??false)===true,'item_count'=>$count,'items_truncated'=>$count>count($items),
        'summary_truncated'=>$count>DISASTER_VOICE_SUMMARY_LIMIT,'invalid_item_count'=>$invalid,'items'=>$items,'speech_text'=>$text];
}
