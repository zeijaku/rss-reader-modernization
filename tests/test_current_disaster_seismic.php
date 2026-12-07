<?php

declare(strict_types=1);
$root=dirname(__DIR__);
require $root.'/app/common/common_conf.php';
require $root.'/app/disaster_seismic.php';

function seismic_check(bool $ok,string $label): void
{
    if(!$ok)throw new RuntimeException('FAIL: '.$label);
    echo "PASS: $label\n";
}
function seismic_fixture(string $title,string $event,string $type,int $time,string $body,string $status='通常',string $serial=''): string
{
    $t=gmdate('c',$time);
    return '<Report xmlns="'.JMA_REPORT_NS.'"><Control><Title>'.$title.'</Title><DateTime>'.$t.'</DateTime><Status>'.$status.'</Status></Control>'.
        '<Head xmlns="'.DISASTER_HEAD_NS.'"><Title>'.$title.'</Title><ReportDateTime>'.$t.'</ReportDateTime><TargetDateTime>'.$t.'</TargetDateTime>'.
        '<EventID>'.$event.'</EventID><InfoType>'.$type.'</InfoType><Serial>'.$serial.'</Serial><Headline><Text>公式電文</Text></Headline></Head>'.
        '<Body xmlns="'.DISASTER_SEISMIC_NS.'" xmlns:e="'.DISASTER_ELEMENT_NS.'">'.$body.'</Body></Report>';
}
function seismic_quake_body(string $int='4'): string
{
    return '<Earthquake><OriginTime>2026-12-07T00:00:00+09:00</OriginTime><Hypocenter><Area><Name>広島県南西部</Name><e:Coordinate description="深さ１０ｋｍ">+34.4+132.4-10000/</e:Coordinate></Area></Hypocenter><e:Magnitude>4.3</e:Magnitude></Earthquake>'.
        '<Intensity><Observation><MaxInt>4</MaxInt><Pref><Code>34</Code><Area><Code>592</Code><Name>広島県南西部</Name><MaxInt>4</MaxInt>'.
        '<City><Code>3410100</Code><Name>広島中区</Name><MaxInt>'.$int.'</MaxInt></City><City><Code>3420200</Code><Name>呉市</Name><MaxInt>3</MaxInt></City></Area></Pref></Observation></Intensity>';
}
function seismic_tsunami_item(string $code,string $kind,string $name,string $label,string $prev='00'): string
{
    return '<Item><Area><Name>'.$name.'</Name><Code>'.$code.'</Code></Area><Category><Kind><Name>'.$label.'</Name><Code>'.$kind.'</Code></Kind><LastKind><Code>'.$prev.'</Code></LastKind></Category>'.
        '<FirstHeight><Condition>津波到達中と推測</Condition></FirstHeight><MaxHeight><e:TsunamiHeight unit="m" condition="不明" description="巨大">NaN</e:TsunamiHeight></MaxHeight></Item>';
}
function seismic_tsunami_body(string $items): string {return '<Tsunami><Forecast>'.$items.'</Forecast></Tsunami>';}
function seismic_url(string $code,int $n): string {return JMA_XML_BASE.'data/20261207000000_'.$n.'_'.$code.'_010000.xml';}
$now=time();$event='20261207000000';$event2='20261207001000';
$municipality=[['scope'=>'municipality','code'=>'3410100']];
$office=[['scope'=>'office','code'=>'340000']];
$group=[['scope'=>'group','code'=>'340011']];
$map=disaster_seismic_region_map();
seismic_check(count($map)>=1700&&$map['3410100']===['3410100','340011','340010','340000',['592'],['570']],'official Hiroshima code crosswalk');
$q1=disaster_parse_seismic(seismic_fixture('震源・震度に関する情報',$event,'発表',$now,seismic_quake_body()),seismic_url('VXSE53',1));
$q2=disaster_parse_seismic(seismic_fixture('震源・震度に関する情報',$event,'訂正',$now+60,seismic_quake_body('3'),'通常','2'),seismic_url('VXSE53',2));
$q3=disaster_parse_seismic(seismic_fixture('震源・震度に関する情報',$event,'取消',$now+120,'<Text>情報を取り消します</Text>','通常','2'),seismic_url('VXSE53',3));
seismic_check($q1['magnitude']===4.3&&$q1['depth_km']===10&&$q1['max_intensity']==='震度4','quake elements parsed');
$a=disaster_seismic_reduce([$q2,$q1,$q1],$municipality);
seismic_check(count($a['reports'])===1&&$a['reports'][0]['info_type']==='訂正'&&$a['reports'][0]['local_observations'][0]['max_intensity']==='震度3','correction and duplicate order');
seismic_check(count($a['reports'][0]['local_observations'])===1&&count($a['reports'][0]['regional_observations'])===1,'exact municipality observation and distinct regional context');
foreach([$office,$group,[['scope'=>'primary','code'=>'340010']]] as $region){
    $a=disaster_seismic_reduce([$q1],$region);
    seismic_check(count($a['reports'][0]['local_observations'])===2,'official parent scope matches observed cities');
}
$a=disaster_seismic_reduce([$q3,$q1,$q2],$municipality);
seismic_check($a['reports'][0]['info_type']==='取消'&&$a['reports'][0]['local_observations']===[]&&$a['reports'][0]['body_text']==='情報を取り消します','cancellation separate from lift');
$training=disaster_parse_seismic(seismic_fixture('震源・震度に関する情報',$event,'発表',$now,seismic_quake_body(),'訓練'),seismic_url('VXSE53',4));
seismic_check($training===null,'training excluded');
$warn=seismic_tsunami_item('570','53','広島県','大津波警報：発表').seismic_tsunami_item('210','51','岩手県','津波警報');
$t1=disaster_parse_seismic(seismic_fixture('津波警報・注意報・予報a',$event,'発表',$now,seismic_tsunami_body($warn)),seismic_url('VTSE41',5));
$t2=disaster_parse_seismic(seismic_fixture('津波警報・注意報・予報a',$event.' '.$event2,'発表',$now+60,seismic_tsunami_body(seismic_tsunami_item('570','62','広島県','津波注意報','53'))),seismic_url('VTSE41',6));
$t3=disaster_parse_seismic(seismic_fixture('津波警報・注意報・予報a',$event2,'発表',$now+120,seismic_tsunami_body(seismic_tsunami_item('570','60','広島県','津波注意報解除','62'))),seismic_url('VTSE41',7));
$t4=disaster_parse_seismic(seismic_fixture('津波警報・注意報・予報a',$event2,'取消',$now+180,'<Text>取消</Text>'),seismic_url('VTSE41',8));
seismic_check($t1['tsunami_areas'][0]['height_m']===null&&$t1['tsunami_areas'][0]['height_description']==='巨大','official descriptive height preserved without invented numeric height');
$a=disaster_seismic_reduce([$t2,$t1],$municipality);
seismic_check(count($a['reports'])===1&&$a['reports'][0]['tsunami_areas'][0]['status']==='advisory'&&$a['reports'][0]['tsunami_areas'][0]['region_context']===true,'linked multi-event downgrade and coarse tsunami context');
seismic_check(count($a['reports'][0]['prior_tsunami_areas'])===1&&$a['reports'][0]['prior_tsunami_areas'][0]['code']==='210','omitted prior warning not implicitly lifted');
$a=disaster_seismic_reduce([$t3,$t1,$t2],$municipality);
seismic_check($a['reports'][0]['tsunami_areas'][0]['status']==='lifted'&&$a===disaster_seismic_reduce([$t2,$t3,$t1,$t2],$municipality),'explicit lift and reverse/duplicate replay');
$a=disaster_seismic_reduce([$t4,$t1,$t3,$t2],$municipality);
seismic_check($a['reports'][0]['info_type']==='取消'&&$a['reports'][0]['tsunami_areas']===[],'tsunami cancellation is not clearance');
seismic_check(disaster_tsunami_kind('72')==='forecast'&&disaster_tsunami_kind('00')==='no_tsunami_reported'&&disaster_tsunami_kind('99')==='unknown','forecast and unknown distinct');
$dir=sys_get_temp_dir().'/seismic-test-'.bin2hex(random_bytes(8));$calls=0;
$fetch=static function($url)use(&$calls,$now,$event,$warn){
    $calls++;
    if(str_contains($url,'/feed/')){
        $t=gmdate('c',$now);$entry='<entry><title>津波警報・注意報・予報</title><updated>'.$t.'</updated><link href="'.seismic_url('VTSE41',5).'"/></entry>';
        $body='<feed xmlns="'.JMA_ATOM_NS.'"><updated>'.$t.'</updated>'.$entry.'</feed>';
    }else $body=seismic_fixture('津波警報・注意報・予報a',$event,'発表',$now,seismic_tsunami_body($warn));
    return ['ok'=>true,'status'=>200,'body'=>$body];
};
try {
    $cache=new JmaXmlCache($dir,static fn()=>$now,$fetch);
    $config=['categories'=>['tsunami'],'regions'=>$municipality];
    $snapshot=disaster_seismic_snapshot($config,new DisasterSource($cache),static fn()=>$now);
    seismic_check($snapshot['data_status']==='retrieved'&&count($snapshot['reports'])===1&&$snapshot['complete']===false&&$calls===3,'shared high/long dedup and bounded status without safety claim');
    seismic_check(disaster_seismic_snapshot($config,new DisasterSource($cache),static fn()=>$now)===$snapshot||$calls===3,'cache reuse');
    seismic_check(disaster_seismic_snapshot(['categories'=>['weather'],'regions'=>$municipality],new DisasterSource($cache),static fn()=>$now)['data_status']==='not_configured'&&$calls===3,'no seismic I/O when unselected');
}finally{foreach(glob($dir.'/*')?:[] as $p)@unlink($p);@rmdir($dir);}
echo "PASS: D3 seismic parsing, revision and source snapshot\n";
