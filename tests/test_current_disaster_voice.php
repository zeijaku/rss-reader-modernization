<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/common/common_conf.php';
require dirname(__DIR__).'/app/disaster_extra.php';
require dirname(__DIR__).'/app/disaster_voice.php';
function vcheck(bool $ok,string $s):void{if(!$ok)throw new RuntimeException('FAIL: '.$s);echo "PASS: $s\n";}
function vurl(string $code,int $n=0):string{return JMA_XML_BASE.'data/20261207000000_'.$n.'_'.$code.'_010000.xml';}
$now=time();$cfg=['schema'=>1,'title'=>'Private title','regions'=>[['scope'=>'municipality','code'=>'3410100']],'categories'=>array_keys(disaster_categories())];
$area=['scope'=>'municipality','code'=>'3410100','name'=>'広島市中区'];
$src=static fn($name)=>[$name=>['data_status'=>'retrieved','fetched_at'=>$now-5,'source_updated_at'=>$now-20]];
$w=['family'=>'VPWW55','category'=>'weather','official_code'=>'43','official_name'=>'レベル４大雨危険警報','official_status'=>'発表','status'=>'active','official_level'=>4,'reported_at'=>$now-40,'source_url'=>vurl('VPWS50'),'info_type'=>'発表'];
$l=array_replace($w,['family'=>'VPWW56','category'=>'landslide','official_code'=>'09','official_name'=>'レベル３土砂災害警報','official_level'=>3,'source_url'=>vurl('VPWW56')]);
$q=['category'=>'earthquake','code'=>'VXSE53','title'=>'地震情報','info_type'=>'発表','reported_at'=>$now-20,'event_id'=>'event2','source_url'=>vurl('VXSE53'),'hypocenter'=>'広島県南西部','magnitude'=>4.3,'depth_km'=>10,'max_intensity'=>'震度4','region_match'=>'municipality_observation','matched_regions'=>[$area],'data_status'=>'retrieved'];
$t=['category'=>'tsunami','code'=>'VTSE41','title'=>'津波警報・予報','info_type'=>'発表','reported_at'=>$now-30,'event_id'=>'event1','source_url'=>vurl('VTSE41'),'tsunami_areas'=>[['code'=>'570','status'=>'major_warning','name'=>'広島県','official_name'=>'大津波警報','region_context'=>true]],'prior_tsunami_areas'=>[],'region_match'=>'unconfirmed','expires_at'=>$now+20,'data_status'=>'retrieved'];
$f=['event_id'=>'river1','title'=>'太田川氾濫警報','reported_at'=>$now-20,'info_type'=>'発表','source_url'=>vurl('VXKO54'),'region_match'=>'office_context','areas'=>[['code'=>'870710000100','name'=>'太田川','official_name'=>'レベル３氾濫警報','official_level'=>3,'status'=>'reported']]];
$extra=[];
foreach([['typhoon','VPTW60','台風',''],['volcano','VFVO50','噴火警報',''],['other','VYSE50','南海トラフ地震臨時情報','巨大地震警戒']] as [$cat,$code,$title,$advisory]){
    $extra[]=['category'=>$cat,'code'=>$code,'title'=>$title,'reported_at'=>$now-50,'source_url'=>vurl($code),'identity'=>'event:'.$code,'office_code'=>'010000','info_type'=>'発表','advisory_name'=>$advisory,'advisory_code'=>$cat==='other'?'120':null,'validity'=>'reported','region_match'=>'unconfirmed','data_status'=>'retrieved',
        'volcanoes'=>$cat==='volcano'?[['code'=>'306','name'=>'火山','alert_level'=>4,'official_name'=>'レベル４']]:[],
        'typhoon_points'=>$cat==='typhoon'?[['official_type'=>'実況','at'=>$now-60,'pressure'=>['value'=>980.0,'unit'=>'hPa'],'speed'=>['value'=>null,'unit'=>'km/h','condition'=>'停滞']]]:[]];
}
$s=['reports'=>[$q,$t],'data_status'=>'retrieved','limited'=>false,'sources'=>$src('eqvol.xml'),
    'weather'=>['data_status'=>'retrieved','sources'=>$src('regular.xml'),'regions'=>[['region'=>$area,'warnings'=>[$w,$l],'data_status'=>'retrieved']],'flood_reports'=>[$f]],
    'extra'=>['data_status'=>'retrieved','sources'=>$src('extra.xml'),'reports'=>$extra]];
$make=static function(array $s,array $cfg,array $history=[],?int $at=null)use($now):array{
    $p=disaster_display_index($s,$cfg);
    $s['presentation']=$p+['history'=>disaster_history_merge($history,$p['items'],$at??$now)+['storage_status'=>'stored']];
    return $s;
};
$s=$make($s,$cfg);
$v=disaster_voice_snapshot($s,$cfg,$now);
$items=array_column($v['items'],null,'category');
vcheck($v['schema']===1&&$v['type']==='disaster'&&$v['language']==='ja-JP'&&$v['timezone']==='Asia/Tokyo','versioned Weather/Traffic compatible envelope');
vcheck(count($items)===8&&$v['item_count']===8&&$v['summary_truncated']&&!$v['items_truncated'],'eight categories and bounded summary');
vcheck(!$v['automatic_delivery_allowed']&&!$v['complete']&&!in_array(true,array_column($v['items'],'automatic_delivery_allowed'),true),'no automatic delivery or completeness promise');
vcheck($v['items'][0]['category']==='weather'&&$items['weather']['official']['official_level']===4&&$items['weather']['official']['area']['code']==='3410100'&&$items['weather']['priority_kind']==='presentation_only','priority separate from official level and scoped area');
vcheck($items['earthquake']['official']['magnitude']===4.3&&$items['earthquake']['official']['max_intensity']==='震度4','earthquake structured measurements');
vcheck($items['tsunami']['official']['tsunami_areas'][0]['status']==='major_warning'&&$items['tsunami']['region_match']==='related','tsunami area and broad region context');
vcheck($items['flood']['official']['areas'][0]['official_level']===3&&$items['volcano']['official']['volcanoes'][0]['official_level']===4,'river and volcano official levels');
vcheck($items['typhoon']['official']['first_typhoon_point']['pressure']['value']===980.0&&$items['typhoon']['official']['first_typhoon_point']['speed']['value']===null,'typhoon units and missing measurement preserved');
vcheck($items['other']['official']['advisory_name']==='巨大地震警戒'&&$items['other']['region_match']==='unconfirmed','official Nankai classification not inferred local');
vcheck($v['valid_until']===$now+20&&$v['valid_until_kind']==='recheck_deadline'&&$items['tsunami']['official_valid_until']===$now+20,'recheck deadline separate from report expiry');
vcheck($v['data_status']==='retrieved'&&str_contains($v['speech_text'],'ほか4件')&&!str_contains($v['speech_text'],'Private title'),'bounded Japanese plain summary, no private title');
vcheck(disaster_voice_snapshot($s,$cfg,$now+1)['items'][0]['deduplication_key']===$v['items'][0]['deduplication_key'],'repeat reads preserve deduplication key');
$repeat=$s;$repeat['weather']['regions'][0]['warnings'][0]['source_url']=vurl('VPWS50',9);
$repeat=$make($repeat,$cfg);
vcheck(array_column(disaster_voice_snapshot($repeat,$cfg,$now)['items'],null,'category')['weather']['deduplication_key']===$items['weather']['deduplication_key'],'unchanged aggregate republication does not create new voice revision');
$release=$s;$release['weather']['regions'][0]['warnings'][0]=array_replace($w,['status'=>'lifted','official_status'=>'解除','info_type'=>'訂正','reported_at'=>$now-1,'source_url'=>vurl('VPWW55',1)]);
$release=$make($release,$cfg,$s['presentation']['history']['records']);
$r=array_column(disaster_voice_snapshot($release,$cfg,$now)['items'],null,'category')['weather'];
vcheck($r['state']==='lifted'&&$r['info_type']==='訂正'&&$r['event_key']===$items['weather']['event_key']&&$r['revision_id']!==$items['weather']['revision_id']&&str_contains($r['speech_text'],'安全を意味しません'),'correction and explicit lift, new revision not safety');
$replay=$make($s,$cfg,$release['presentation']['history']['records']);
vcheck(!isset(array_column(disaster_voice_snapshot($replay,$cfg,$now)['items'],null,'category')['weather']),'superseded replay omitted');
$cancel=$s;$cancel['reports'][1]=array_replace($t,['info_type'=>'取消','reported_at'=>$now-1,'source_url'=>vurl('VTSE41',2)]);
$cancel=$make($cancel,$cfg,$s['presentation']['history']['records']);
$cancelRows=array_values(array_filter(disaster_voice_snapshot($cancel,$cfg,$now)['items'],fn($r)=>$r['category']==='tsunami'));
vcheck(count($cancelRows)===2&&count(array_filter($cancelRows,fn($r)=>$r['state']==='cancelled'&&str_contains($r['speech_text'],'警報解除や安全を意味しません')))===1&&count(array_filter($cancelRows,fn($r)=>$r['historical']&&$r['data_status']==='unknown'))===1,'cancellation and unresolved previous warning distinct');
$expired=disaster_voice_snapshot($s,$cfg,$now+21);
$expiredT=array_column($expired['items'],null,'category')['tsunami'];
vcheck($expiredT['expired']&&str_contains($expiredT['speech_text'],'警報解除とは別'),'expiry never treated as release');
$stale=disaster_voice_snapshot($s,$cfg,$now+60);
vcheck($stale['data_status']==='partial'&&$stale['sources']['seismic']['sources']['eqvol.xml']['data_status']==='stale','expired high feed not fresh');
$bad=$s;$bad['presentation']['health']['weather']['sources']['regular.xml']['data_status']='unknown';
$bad['presentation']['history']['storage_status']='busy';
$bad['presentation']['history']['conflict']=true;
vcheck(disaster_voice_snapshot($bad,$cfg,$now)['data_status']==='partial','source failure, history busy and conflict exposed');
$empty=$s;$empty['presentation']['items']=[];$empty['presentation']['history']['unconfirmed']=[];
$ev=disaster_voice_snapshot($empty,$cfg,$now);
vcheck($ev['item_count']===0&&str_contains($ev['speech_text'],'警報なしや安全を意味しません'),'empty evidence not clearance');
$unsafe=$s;$unsafe['presentation']['items'][0]['title']="<img src=x onerror=alert(1)>警報\x00\n";
$unsafe['presentation']['items'][0]['summary']=str_repeat('長',300);
$uv=disaster_voice_snapshot($unsafe,$cfg,$now);
vcheck(!str_contains($uv['speech_text'],'<img')&&!str_contains($uv['speech_text'],"\x00")&&mb_strlen($uv['items'][0]['summary'])<=260,'speech markup and controls removed, bounded summary');
$badUrl=$s;$badUrl['presentation']['items'][0]['source_url']='https://example.com/private';
vcheck(disaster_voice_snapshot($badUrl,$cfg,$now)['invalid_item_count']===1&&disaster_voice_snapshot($badUrl,$cfg,$now)['data_status']==='partial','unvalidated source omitted and flagged');
$many=$s;$many['presentation']['items']=[];
for($i=0;$i<40;$i++){$r=$s['presentation']['items'][0];$r['key']=hash('sha256','k'.$i);$r['revision']=hash('sha256','r'.$i);$many['presentation']['items'][]=$r;}
$mv=disaster_voice_snapshot($many,$cfg,$now);
vcheck(count($mv['items'])===24&&$mv['item_count']===40&&$mv['items_truncated']&&$mv['data_status']==='partial','bounded 24 items, count and truncation');
$selected=array_replace($cfg,['categories'=>['earthquake']]);
vcheck(disaster_voice_snapshot($s,$selected,$now)['item_count']===1,'stored category scope respected');
echo "PASS: D7 disaster voice projection, provenance, state and deduplication\n";
