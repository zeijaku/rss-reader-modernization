<?php
declare(strict_types=1);
// Isolated HTTP test only: populate the actual JMA cache format without network access.
$root=$argv[1]??'';
if(getenv('APP_ENV')!=='testing'||!is_dir($root.'/app')||file_exists($root.'/var/cache/jma'))throw new RuntimeException('Test requires isolated unused cache.');
require $root.'/app/common/common_conf.php';
require $root.'/app/disaster_seismic.php';
$now=time();$t=gmdate('c',$now);
$url=JMA_XML_BASE.'data/'.gmdate('YmdHis',$now).'_0_VXSE53_010000.xml';
$feed='<feed xmlns="'.JMA_ATOM_NS.'"><updated>'.$t.'</updated><entry><title>震源・震度に関する情報</title><updated>'.$t.'</updated><link href="'.$url.'"/></entry></feed>';
$xml='<Report xmlns="'.JMA_REPORT_NS.'"><Control><Title>震源・震度に関する情報</Title><DateTime>'.$t.'</DateTime><Status>通常</Status></Control>'.
'<Head xmlns="'.DISASTER_HEAD_NS.'"><Title>震源・震度に関する情報</Title><ReportDateTime>'.$t.'</ReportDateTime><EventID>fixture-d8</EventID><InfoType>発表</InfoType><Serial>1</Serial><Headline><Text>検証専用電文</Text></Headline></Head>'.
'<Body xmlns="'.DISASTER_SEISMIC_NS.'" xmlns:e="'.DISASTER_ELEMENT_NS.'"><Earthquake><OriginTime>'.$t.'</OriginTime><Hypocenter><Area><Name>広島県南西部</Name><e:Coordinate description="深さ１０ｋｍ">+34.4+132.4-10000/</e:Coordinate></Area></Hypocenter><e:Magnitude>4.3</e:Magnitude></Earthquake><Intensity><Observation><MaxInt>4</MaxInt><Pref><Code>34</Code><Area><Code>592</Code><Name>広島県南西部</Name><MaxInt>4</MaxInt><City><Code>3410100</Code><Name>広島中区</Name><MaxInt>4</MaxInt></City></Area></Pref></Observation></Intensity></Body></Report>';
$cache=new JmaXmlCache($root.'/var/cache/jma',null,static fn($u)=>['ok'=>true,'status'=>200,'body'=>$u===$url?$xml:$feed]);
foreach([JMA_XML_BASE.'feed/eqvol.xml',JMA_XML_BASE.'feed/eqvol_l.xml',$url] as $u)if($cache->get($u)['state']!=='refreshed')throw new RuntimeException('Cache seed failed.');
echo "PASS: isolated synthetic earthquake feed and detail cache\n";
