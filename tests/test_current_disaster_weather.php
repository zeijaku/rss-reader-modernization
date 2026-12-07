<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/common/common_conf.php';
require dirname(__DIR__).'/app/disaster_weather.php';
function wcheck(bool $ok,string $s):void{if(!$ok)throw new RuntimeException('FAIL: '.$s);echo "PASS: $s\n";}
function wurl(string $code,int $n=0):string{return JMA_XML_BASE.'data/20261207000000_'.$n.'_'.$code.'_140000.xml';}
function wxml(string $code,string $body,int $time,string $type='発表',string $status='通常',string $event=''):string{
    $t=gmdate('c',$time);$f=str_starts_with($code,'VXKO');
    return '<Report xmlns="'.JMA_REPORT_NS.'"><Control><Title>公式電文</Title><DateTime>'.$t.'</DateTime><Status>'.$status.'</Status></Control><Head xmlns="'.DISASTER_HEAD_NS.'"><Title>公式電文</Title><ReportDateTime>'.$t.'</ReportDateTime><InfoType>'.$type.'</InfoType><EventID>'.$event.'</EventID><Serial></Serial><InfoKind>'.($f?'指定河川洪水予報':'気象警報・注意報').'</InfoKind>'.($f?$body:'').'</Head><Body xmlns="'.DISASTER_MET_NS.'">'.($f?'':$body).'</Body></Report>';
}
function wkind(string $code,string $name,string $status,string $prior=''):string{
    return '<Kind><Code>'.$code.'</Code><Name>'.$name.'</Name><Status>'.$status.'</Status>'.($prior!==''?'<LastKind><Code>'.$prior.'</Code></LastKind>':'').'</Kind>';
}
function wbody(string $k):string{return '<Warning type="気象警報・注意報（市町村等）"><Item>'.$k.'<Area><Name>横浜市北部</Name><Code>1410011</Code></Area></Item></Warning>';}
$region=[['scope'=>'municipality','code'=>'1410011']];$cats=['weather','landslide'];$now=time();
$parse=static fn($code,$n,$k,$t,$type='発表')=>disaster_weather_report(wxml($code,wbody($k),$t,$type),wurl($code,$n),$region);
$rain=$parse('VPWW55',1,wkind('33','レベル５大雨特別警報','発表'),$now);
$down=$parse('VPWW55',2,wkind('43','レベル４大雨危険警報','特別警報から危険警報','33'),$now+60);
$lift=$parse('VPWW55',3,wkind('43','レベル４大雨危険警報','解除','43'),$now+120);
$land=$parse('VPWW56',4,wkind('09','レベル３土砂災害警報','継続'),$now+70);
$r=disaster_weather_reduce(null,[$lift,$land,$rain,$down,$down],$region,$cats);
$k=array_column($r['regions'][0]['warnings'],null,'family');
wcheck($k['VPWW55']['status']==='lifted'&&$k['VPWW56']['status']==='active','release and separate landslide family, reverse and duplicate');
wcheck($r['partial']&&$r['regions'][0]['data_status']==='unknown','missing aggregate never clear');
$none=$parse('VPWW55',5,'<Kind><Status>発表警報・注意報はなし</Status></Kind>',$now+130);
$r=disaster_weather_reduce(null,[$rain,$none,$land],$region,$cats);
wcheck(count($r['regions'][0]['warnings'])===1&&$r['regions'][0]['warnings'][0]['family']==='VPWW56','explicit none affects only its family');
$base=['reported_at'=>$now+100,'rows'=>['municipality:1410011'=>['region'=>$region[0]+['name'=>'横浜市北部'],'kinds'=>[],'none'=>true,'uncertain'=>false]]];
$r=disaster_weather_reduce($base,[$rain,$down],$region,$cats);
wcheck(!$r['partial']&&$r['regions'][0]['warnings']===[],'older delta cannot resurrect snapshot');
$correct=$parse('VPWW55',6,wkind('03','レベル３大雨警報','発表'),$now+140,'訂正');
$r=disaster_weather_reduce($base,[$lift,$correct],$region,$cats);
wcheck($r['regions'][0]['warnings'][0]['official_level']===3,'new correction applied');
$cancel=$parse('VPWW55',7,'',$now+150,'取消');
$r=disaster_weather_reduce($base,[$correct,$cancel],$region,$cats);
wcheck($r['partial']&&$r['regions'][0]['warnings'][0]['status']==='active','cancellation not lift');
$unknown=$parse('VPWW55',8,wkind('03','レベル３大雨警報','未知'),$now+160);
$r=disaster_weather_reduce($base,[$correct,$unknown],$region,$cats);
wcheck($r['partial']&&$r['regions'][0]['warnings'][0]['status']==='active','unknown status preserves earlier evidence');
wcheck(disaster_weather_report(wxml('VPWW55',wbody(wkind('03','レベル３大雨警報','発表')),$now,'発表','訓練'),wurl('VPWW55'),$region)===null,'training excluded');
$head=static function($name){return '<Headline><Text>河川情報</Text><Information type="指定河川洪水予報（予報区域）"><Item><Kind><Name>'.$name.'</Name><Code>10</Code></Kind><Areas><Area><Name>太田川</Name><Code>870710000100</Code></Area></Areas></Item></Information><Information type="指定河川洪水予報（府県予報区等）"><Item><Areas><Area><Name>広島県</Name><Code>340000</Code></Area></Areas></Item></Information></Headline>';};
$hiro=[['scope'=>'municipality','code'=>'3410100']];
$f1=disaster_flood_report(wxml('VXKO54',$head('レベル３氾濫警報'),$now,'発表','通常','870710000100'),wurl('VXKO54',1),$hiro);
$f2=disaster_flood_report(wxml('VXKO54',$head('レベル２氾濫注意報解除'),$now+60,'発表','通常','870710000100'),wurl('VXKO54',2),$hiro);
wcheck($f1['region_match']==='office_context'&&$f1['areas'][0]['status']==='reported','flood header and conservative region association');
$r=disaster_flood_reduce([$f2,$f1,$f1]);
wcheck(count($r)===1&&$r[0]['areas'][0]['status']==='lifted','river explicit release, reverse and duplicate');
$dir=sys_get_temp_dir().'/d4-catalog-'.bin2hex(random_bytes(8));
$cache=new JmaXmlCache($dir);
try{
    $data=json_decode(file_get_contents(dirname(__DIR__).'/app/data/disaster_jma_regions.json'),true,8,JSON_THROW_ON_ERROR);
    $data['source_url']=wurl('VPWS50');$data['reported_at']=gmdate('c',$now-60);
    wcheck($cache->publishRegionCatalog($data),'publish validated runtime catalog');
    $read=disaster_runtime_catalog_read($dir);
    wcheck(count($read['regions'])===2386&&$read['regions']['municipality:3410100']['name']==='広島市中区','runtime catalog read with scope');
    $older=$data;$older['reported_at']=gmdate('c',$now-120);
    wcheck($cache->publishRegionCatalog($older)&&disaster_runtime_catalog_read($dir)['reported_at']===$read['reported_at'],'older catalog cannot replace newer');
    $bad=$data;$bad['regions']=array_slice($data['regions'],0,1);
    try{$cache->publishRegionCatalog($bad);throw new LogicException('invalid accepted');}catch(RuntimeException){}
    wcheck(disaster_runtime_catalog_read($dir)['reported_at']===$read['reported_at'],'incomplete catalog preserves previous');
    wcheck(($data['reported_at']===disaster_runtime_catalog_read($dir)['reported_at'])&&((fileperms($dir.'/region-catalog.json')&0777)===0600),'catalog file private');
    file_put_contents($dir.'/region-catalog.json','invalid');
    wcheck(disaster_runtime_catalog_read($dir)===null,'corrupt runtime catalog rejected');
}finally{foreach(glob($dir.'/*')?:[] as $p)@unlink($p);@rmdir($dir);}
echo "PASS: D4 warning and flood state tests\n";
