<?php
declare(strict_types=1);
require dirname(__DIR__).'/app/common/common_conf.php';
require dirname(__DIR__).'/app/disaster_extra.php';
function xcheck(bool $ok,string $s):void{if(!$ok)throw new RuntimeException('FAIL: '.$s);echo "PASS: $s\n";}
function xurl(string $code,int $n=0):string{return JMA_XML_BASE.'data/20261207000000_'.$n.'_'.$code.'_010000.xml';}
function xxml(string $title,string $kind,string $body,string $ns,int $time,string $event,string $type='発表',string $head='',string $status='通常'):string{
    $t=gmdate('c',$time);
    return '<Report xmlns="'.JMA_REPORT_NS.'"><Control><Title>'.$title.'</Title><DateTime>'.$t.'</DateTime><Status>'.$status.'</Status></Control><Head xmlns="'.DISASTER_HEAD_NS.'"><Title>'.$title.'</Title><ReportDateTime>'.$t.'</ReportDateTime><TargetDateTime>'.$t.'</TargetDateTime><InfoType>'.$type.'</InfoType><EventID>'.$event.'</EventID><Serial>1</Serial><InfoKind>'.$kind.'</InfoKind>'.$head.'</Head><Body xmlns="'.$ns.'" xmlns:e="'.DISASTER_ELEMENT_NS.'">'.$body.'</Body></Report>';
}
$now=time();$regions=[['scope'=>'municipality','code'=>'3410100']];
$target=gmdate('c',$now);
$forecast=gmdate('c',$now+10800);
$typhoonBody='<MeteorologicalInfos type="台風情報"><MeteorologicalInfo><DateTime type="実況">'.$target.'</DateTime><Item><Kind><Property><TyphoonNamePart><Name>TEST</Name><NameKana>テスト</NameKana><Number>2620</Number></TyphoonNamePart><CenterPart><e:Coordinate type="中心位置（度）" description="北緯２０度東経１３０度">+20.0+130.0/</e:Coordinate><e:Pressure unit="hPa">980</e:Pressure><e:Speed unit="km/h" description="停滞" condition="停滞"/></CenterPart><WindPart><e:WindSpeed unit="m/s" type="最大風速">35</e:WindSpeed></WindPart></Property></Kind></Item></MeteorologicalInfo><MeteorologicalInfo><DateTime type="予報　３時間後">'.$forecast.'</DateTime><Item><Kind><Property><CenterPart><ProbabilityCircle type="予報円"><e:BasePoint type="中心位置（度）">+20.5+131.0/</e:BasePoint><e:Axes><e:Axis><e:Radius type="７０パーセント確率半径" unit="km">40</e:Radius></e:Axis></e:Axes></ProbabilityCircle></CenterPart></Property></Kind></Item></MeteorologicalInfo></MeteorologicalInfos>';
$t=disaster_extra_report(xxml('台風解析・予報情報（５日予報）（Ｈ３０）','台風解析・予報情報（５日予報）',$typhoonBody,DISASTER_MET_NS,$now,'TC2620'),xurl('VPTW60'),$regions);
xcheck(count($t['typhoon_points'])===2&&$t['typhoon_points'][0]['pressure']['value']===980.0&&$t['typhoon_points'][0]['max_wind']['value']===35.0,'typhoon observation pressure and wind');
xcheck($t['typhoon_points'][0]['speed']['value']===null&&$t['typhoon_points'][0]['speed']['condition']==='停滞','conditional measurement never coerced to zero');
xcheck($t['typhoon_points'][1]['latitude']===20.5&&$t['typhoon_points'][1]['forecast_radius']['value']===40.0&&$t['typhoon_points'][1]['at']===$now+10800,'forecast center radius and timestamp');
$vhead=static fn($level,$code,$condition)=>'<Headline><Text>公式火山情報</Text><Information type="噴火警報・予報（対象火山）"><Item><Kind><Name>レベル'.$level.'</Name><Code>'.$code.'</Code><Condition>'.$condition.'</Condition></Kind><Areas codeType="火山名"><Area><Name>架空火山</Name><Code>306</Code></Area></Areas></Item></Information><Information type="噴火警報・予報（対象市町村等）"><Item><Kind><Name>火口周辺警報</Name><Code>02</Code></Kind><Areas codeType="気象・地震・火山情報／市町村等"><Area><Name>広島市中区</Name><Code>3410100</Code></Area></Areas></Item></Information></Headline>';
$vr=static fn($n,$level,$code,$condition,$time,$type='発表')=>disaster_extra_report(xxml('噴火警報・予報','噴火警報・予報','',DISASTER_VOLC_NS,$time,'306',$type,$vhead($level,$code,$condition)),xurl('VFVO50',$n),$regions);
$v1=$vr(1,'３','13','引上げ',$now);
$v2=$vr(2,'１','11','引下げ',$now+60);
xcheck($v1['volcanoes'][0]['alert_level']===3&&$v1['region_match']==='official_municipality','volcano level and exact municipality code');
$cancel=disaster_extra_report(xxml('噴火警報・予報','噴火警報・予報','<Text>取消</Text>',DISASTER_VOLC_NS,$now+90,'306','取消'),xurl('VFVO50',3),$regions);
$reduced=disaster_extra_reduce([$cancel,$v1,$v2,$v1],$now+100);
xcheck(count($reduced['reports'])===1&&$reduced['reports'][0]['validity']==='cancelled'&&$reduced['reports'][0]['previous_volcanoes'][0]['alert_level']===1,'ordered warning downgrade and cancellation, not safety');
$n=disaster_extra_report(xxml('南海トラフ地震臨時情報','南海トラフ地震に関連する情報','<EarthquakeInfo><InfoSerial><Name>巨大地震注意</Name><Code>130</Code></InfoSerial><Text>公式本文</Text></EarthquakeInfo><NextAdvisory>次回予定</NextAdvisory>',DISASTER_SEISMIC_NS,$now,'20261207000000'),xurl('VYSE50'),$regions);
xcheck($n['advisory_name']==='巨大地震注意'&&$n['advisory_code']==='130'&&str_contains($n['body_text'],'公式本文'),'official advisory classification and body');
$ash=disaster_extra_report(xxml('降灰予報（定時）','降灰予報','',DISASTER_VOLC_NS,$now+120,'306'),xurl('VFVO53'),$regions);
xcheck(count(disaster_extra_reduce([$ash,$v1],$now+120)['reports'])===2,'ash forecast does not clear eruption warning');
$expired=$n;$expired['valid_until']=$now-1;
xcheck(disaster_extra_reduce([$expired],$now)['reports'][0]['validity']==='expired','explicit expiry separate from cancellation');
xcheck(disaster_extra_report(xxml('噴火警報・予報','噴火警報・予報','',DISASTER_VOLC_NS,$now,'306','発表','','訓練'),xurl('VFVO50'),$regions)===null,'training excluded');
$source=new DisasterSource(new JmaXmlCache(sys_get_temp_dir().'/never-create-'.bin2hex(random_bytes(6)),null,static function(){throw new LogicException('unexpected I/O');}),microtime(true)-1);
xcheck($source->feed('eqvol.xml')['error_code']==='request_time_limit','global deadline blocks new I/O');
xcheck(disaster_extra_snapshot(['categories'=>['earthquake'],'regions'=>$regions],$source)['data_status']==='not_configured','disabled categories no extra fetch');
$partial=disaster_extra_snapshot(['categories'=>['typhoon','volcano','other'],'regions'=>$regions],$source);
xcheck($partial['data_status']==='partial'&&$partial['complete']===false&&$partial['reports']===[],'deadline and missing feeds never report safety');
echo "PASS: D5 supplementary disaster parser and boundaries\n";
