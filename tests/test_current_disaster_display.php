<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/common/common_conf.php';
require dirname(__DIR__).'/app/disaster_extra.php';
require dirname(__DIR__).'/app/disaster_display.php';
function d6check(bool $ok,string $s):void{if(!$ok)throw new RuntimeException('FAIL: '.$s);echo "PASS: $s\n";}
function d6url(string $code,int $n=0):string{return JMA_XML_BASE.'data/20261207000000_'.$n.'_'.$code.'_010000.xml';}
$now=time();$cfg=['schema'=>1,'title'=>'Private title','regions'=>[['scope'=>'municipality','code'=>'3410100'],['scope'=>'office','code'=>'340000']],'categories'=>array_keys(disaster_categories())];
$region=['scope'=>'municipality','code'=>'3410100','name'=>'広島市中区'];
$w=['family'=>'VPWW55','category'=>'weather','official_code'=>'43','official_name'=>'レベル４大雨危険警報','official_status'=>'発表','status'=>'active','official_level'=>4,'reported_at'=>$now-100,'source_url'=>d6url('VPWS50'),'info_type'=>'発表'];
$land=$w;$land['category']='landslide';$land['family']='VPWW56';$land['official_name']='レベル３土砂災害警報';$land['official_level']=3;$land['source_url']=d6url('VPWW56');
$report=['category'=>'tsunami','code'=>'VTSE41','title'=>'津波警報・予報','info_type'=>'発表','reported_at'=>$now-60,'event_id'=>'event1','source_url'=>d6url('VTSE41'),'tsunami_areas'=>[['status'=>'major_warning','name'=>'全国区域','official_name'=>'大津波警報','region_context'=>false]],'prior_tsunami_areas'=>[],'region_match'=>'unconfirmed','data_status'=>'retrieved'];
$q=['category'=>'earthquake','code'=>'VXSE53','title'=>'地震情報','info_type'=>'発表','reported_at'=>$now-20,'event_id'=>'event2','source_url'=>d6url('VXSE53'),'hypocenter'=>'広島県南西部','magnitude'=>4.3,'max_intensity'=>'震度4','region_match'=>'municipality_observation','matched_regions'=>[$region]];
$f=['event_id'=>'river1','title'=>'太田川氾濫警報','reported_at'=>$now-20,'info_type'=>'発表','source_url'=>d6url('VXKO54'),'region_match'=>'office_context','areas'=>[['name'=>'太田川','official_name'=>'レベル３氾濫警報','official_level'=>3,'status'=>'reported']]];
$extra=[];
foreach([['typhoon','VPTW60','台風',''],['volcano','VFVO50','噴火警報',''],['other','VYSE50','南海トラフ地震臨時情報','巨大地震警戒']] as [$cat,$code,$title,$advisory]){
    $extra[]=['category'=>$cat,'code'=>$code,'title'=>$title,'reported_at'=>$now-50,'source_url'=>d6url($code),'identity'=>'event:'.$code,'office_code'=>'010000','info_type'=>'発表','advisory_name'=>$advisory,'validity'=>'reported','region_match'=>'unconfirmed','volcanoes'=>$cat==='volcano'?[['name'=>'火山','alert_level'=>4,'official_name'=>'レベル４']]:[]];
}
$snapshot=['reports'=>[$q,$report],'data_status'=>'retrieved','limited'=>false,'sources'=>[],
    'weather'=>['data_status'=>'retrieved','regions'=>[['region'=>$region,'warnings'=>[$w,$land],'data_status'=>'retrieved']],'flood_reports'=>[$f]],
    'extra'=>['data_status'=>'retrieved','reports'=>$extra]];
$p=disaster_display_index($snapshot,$cfg);$items=$p['items'];
d6check(count($items)===8&&count(array_unique(array_column($items,'category')))===8,'all eight categories normalized');
d6check($items[0]['category']==='weather'&&$items[0]['priority']===4&&$items[0]['region_rank']===2,'priority then regional relevance');
d6check(count(array_filter($items,fn($r)=>$r['category']==='tsunami'&&$r['priority']===4&&$r['region_rank']===0))===1,'unmatched tsunami retained as important');
d6check(count(disaster_display_index($snapshot,array_replace($cfg,['categories'=>['weather']]))['items'])===1,'selected categories only');
$weather=array_values(array_filter($items,fn($r)=>$r['category']==='weather'))[0];
$repeat=$snapshot;$repeat['weather']['regions'][0]['warnings'][0]['source_url']=d6url('VPWS50',1);
$repeated=array_values(array_filter(disaster_display_index($repeat,$cfg)['items'],fn($r)=>$r['category']==='weather'))[0];
d6check($weather['revision']===$repeated['revision'],'repeated aggregate same warning is one revision');
$newPublication=$repeated;$newPublication['published_at']=$weather['published_at']+30;
$sameState=disaster_history_merge([],[$newPublication],$now);
d6check(disaster_history_merge($sameState['records'],[$weather],$now+60)['superseded']===[],'same warning revision remains visible across repeated aggregate publications');
$history=disaster_history_merge([],[$weather,$repeated],$now);
d6check(count($history['records'])===1&&$history['unconfirmed']===[],'history deduplicates repeated evidence');
$missing=disaster_history_merge($history['records'],[],$now+60);
d6check(count($missing['unconfirmed'])===1&&$missing['unconfirmed'][0]['state']==='unconfirmed'&&$missing['unconfirmed'][0]['stale'],'missing report retains unresolved warning, not clearance');
$release=$snapshot;$release['weather']['regions'][0]['warnings'][0]=array_replace($w,['status'=>'lifted','official_status'=>'解除','reported_at'=>$now+60,'source_url'=>d6url('VPWW55',1)]);
$lift=array_values(array_filter(disaster_display_index($release,$cfg)['items'],fn($r)=>$r['category']==='weather'))[0];
d6check($lift['key']===$weather['key']&&$lift['state']==='lifted'&&$lift['revision']!==$weather['revision'],'explicit release shares warning identity, new revision');
$released=disaster_history_merge($history['records'],[$lift],$now+60);
d6check(count($released['records'])===2&&$released['unconfirmed']===[],'explicit newer release supersedes earlier warning');
$oldReplay=disaster_history_merge($released['records'],[$weather],$now+120);
d6check($oldReplay['superseded']===[$weather['revision']]&&$oldReplay['unconfirmed']===[],'older replay after release cannot become current');
$sameTimeLift=$lift;$sameTimeLift['reported_at']=$weather['reported_at'];$sameTimeLift['published_at']=$weather['published_at']+60;$sameTimeLift['info_type']='訂正';$sameTimeLift['revision']=hash('sha256','sameTimeLift');
$same=disaster_history_merge($history['records'],[$sameTimeLift],$now+60);
d6check($same['unconfirmed']===[]&&disaster_history_merge($same['records'],[$weather],$now+120)['superseded']===[$weather['revision']],'same report time newer official correction supersedes stale replay');
$ambiguous=$sameTimeLift;$ambiguous['published_at']=$weather['published_at'];$ambiguous['info_type']=$weather['info_type'];$ambiguous['revision']=hash('sha256','ambiguous');
$conflict=disaster_history_merge($history['records'],[$ambiguous],$now+60);
d6check($conflict['conflict']&&count($conflict['unconfirmed'])===1,'equal official order conflicting evidence is not a clearance');
$cancel=$lift;$cancel['state']='cancelled';$cancel['revision']=hash('sha256','cancel');
$canceled=disaster_history_merge($history['records'],[$cancel],$now+60);
d6check(count($canceled['unconfirmed'])===1,'cancellation never implies warning lifted');
$reverse=$cfg;$reverse['regions']=array_reverse($cfg['regions']);$reverse['categories']=array_reverse($cfg['categories']);$reverse['title']='Different title';
d6check(disaster_history_key($cfg)===disaster_history_key($reverse),'canonical history identity without private title');
$other=array_replace($cfg,['regions'=>[['scope'=>'office','code'=>'130000']]]);
d6check(disaster_history_key($cfg)!==disaster_history_key($other),'different region selection isolated');
$dir=sys_get_temp_dir().'/d6-history-'.bin2hex(random_bytes(8));$clock=$now;
$cache=new JmaXmlCache($dir,static function()use(&$clock){return $clock;},static function(){throw new LogicException('history must not fetch');});
try{
    $saved=$cache->mergeDisasterHistory($cfg,[$weather]);
    d6check($saved['storage_status']==='stored'&&count($saved['records'])===1,'private history persisted');
    $file=$dir.'/history-'.disaster_history_key($cfg).'.json';
    d6check((fileperms($file)&0777)===0600&&(fileperms($dir)&0777)===0700&&!str_contains(file_get_contents($file),'Private title'),'private mode and no title');
    $clock+=60;$next=$cache->mergeDisasterHistory($reverse,[]);
    d6check(count($next['unconfirmed'])===1,'history survives new request and reversed config');
    d6check($cache->mergeDisasterHistory($other,[])['records']===[],'different selection cannot load previous history');
    $lock=fopen($dir.'/history.lock','c+b');flock($lock,LOCK_EX);
    $busy=$cache->mergeDisasterHistory($cfg,[]);
    flock($lock,LOCK_UN);fclose($lock);
    d6check($busy['storage_status']==='busy'&&count($busy['unconfirmed'])===1,'busy history lock reads prior evidence');
    file_put_contents($file,'corrupt');$rebuilt=$cache->mergeDisasterHistory($cfg,[$weather]);
    d6check($rebuilt['storage_status']==='rebuilt'&&count($rebuilt['records'])===1,'corrupt history rebuilt and disclosed');
    $clock=$now+DISASTER_HISTORY_TTL+1;
    d6check($cache->mergeDisasterHistory($cfg,[])['records']===[],'history expires after 30 days');
}finally{foreach(glob($dir.'/*')?:[] as $f)@unlink($f);@rmdir($dir);}
$many=[];for($i=0;$i<150;$i++){
    $r=$weather;$r['key']=hash('sha256','key'.$i);$r['revision']=hash('sha256','rev'.$i);$r['reported_at']=$now-$i;$many[]=$r;
}
$bounded=disaster_history_merge([],$many,$now);
d6check(count($bounded['records'])===120&&$bounded['truncated'],'bounded 120 record retention');
echo "PASS: D6 display index, history and privacy boundaries\n";
