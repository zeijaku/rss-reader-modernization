<?php

declare(strict_types=1);
$root=dirname(__DIR__);
require $root.'/app/validation.php';
require $root.'/app/dashboard_widget.php';
require $root.'/app/information_widget.php';
require $root.'/app/disaster.php';
require $root.'/app/api.php';
require $root.'/app/api/disaster.php';

function db_table_identifier(string $name): string { return $name; }
function app_now(): string { return '2026-12-07 15:00:00'; }
function conn_db(): PDO { return $GLOBALS['disaster_test_db']; }
function check_disaster(bool $ok,string $message): void {
    if (!$ok) throw new RuntimeException('FAIL: '.$message);
    echo 'PASS: '.$message.PHP_EOL;
}
$pdo=new PDO('sqlite::memory:',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$GLOBALS['disaster_test_db']=$pdo;
$pdo->exec('CREATE TABLE dashboard_widget (
    widget_id INTEGER PRIMARY KEY AUTOINCREMENT, widget_owner INTEGER NOT NULL,
    widget_location INTEGER NOT NULL, widget_type TEXT NOT NULL, widget_reference_id INTEGER,
    widget_sort_order INTEGER NOT NULL, widget_width INTEGER NOT NULL, widget_height INTEGER NOT NULL,
    widget_style TEXT NOT NULL, widget_config TEXT, widget_flag INTEGER NOT NULL,
    widget_created_at TEXT NOT NULL, widget_updated_at TEXT NOT NULL
)');
$call=static fn($a,$o,$i=[])=>api_disaster_dispatch($a,$o,$i);
$catalog=disaster_region_catalog();
check_disaster(count($catalog['regions'])===2386 && $catalog['regions']['municipality:3410100']['name']==='広島市中区','live-derived region catalog and Hiroshima');
check_disaster(isset($catalog['regions']['office:011000'],$catalog['regions']['primary:011000']),'same numeric code remains distinct across scopes');
check_disaster($call('disaster.regions',0)['status']===401,'unauthenticated catalog denied');
$regionResponse=$call('disaster.regions',7);
check_disaster($regionResponse['status']===200,'authenticated catalog');
$h=$regionResponse['body']['data']['hierarchy'];$keys=array_merge(...array_column($h['prefectures'],'keys'));
check_disaster(count($h['prefectures'])===47&&count($keys)===2386&&count(array_unique($keys))===2386&&$h['unmapped']===[],'47 prefectures cover all 2386 scoped regions without duplicates');
check_disaster($h['prefectures'][33]['name']==='広島県'&&in_array('office:340000',$h['prefectures'][33]['keys'],true)&&$h['city_groups']['municipality:3410100']==='広島市','Hiroshima office and ward presentation');
foreach([0=>14,45=>2,46=>4] as $i=>$count)check_disaster(count(array_filter($h['prefectures'][$i]['keys'],fn($k)=>str_starts_with($k,'office:')))===$count,'multiple real offices in '.$h['prefectures'][$i]['name']);
check_disaster(in_array('municipality:0410001',$h['prefectures'][3]['keys'],true)&&$h['city_groups']['municipality:0410001']==='仙台市','official split municipality remains selectable');
$runtime=$catalog['regions'];unset($runtime['municipality:3410100']);$runtime['municipality:9999999']=['scope'=>'municipality','code'=>'9999999','name'=>'検証用未分類'];
$unknown=disaster_region_tree($runtime);
check_disaster($unknown['data_status']==='partial'&&$unknown['unmapped']===['municipality:9999999']&&!in_array('municipality:3410100',array_merge(...array_column($unknown['prefectures'],'keys')),true),'changed runtime catalog retains unknown keys and removes absent keys');
check_disaster(disaster_widget_region_labels([['scope'=>'municipality','code'=>'3410100'],['scope'=>'office','code'=>'340000']])===['広島市中区','広島県'],'normal labels hide codes');
check_disaster(str_contains(disaster_widget_region_labels([['scope'=>'municipality','code'=>'9999999']])[0],'9999999'),'retired codes remain identifiable');
$config=['schema'=>1,'title'=>'防災','regions'=>[['scope'=>'office','code'=>'011000'],['scope'=>'primary','code'=>'011000'],['scope'=>'municipality','code'=>'3410100']],'categories'=>['earthquake','weather']];
$input=['widget_location'=>'0','widget_width'=>'2','widget_height'=>'1','widget_style'=>'info','disaster_config'=>json_encode($config),'owner'=>8];
$invalids=[];
foreach (['empty'=>[], 'duplicates'=>[$config['regions'][0],$config['regions'][0]], 'oversize'=>array_fill(0,11,$config['regions'][0]), 'numeric code'=>[['scope'=>'office','code'=>11000]], 'wrong scope'=>[['scope'=>'office','code'=>'3410100']], 'unknown region'=>[['scope'=>'municipality','code'=>'9999999']], 'URL'=>[['scope'=>'office','code'=>'340000','url'=>'https://example.invalid']]] as $label=>$regions) {
    $bad=$config;$bad['regions']=$regions;$invalids[$label]=$bad;
}
foreach (['unknown category'=>['unknown'],'no category'=>[],'duplicate category'=>['weather','weather']] as $label=>$categories) {
    $bad=$config;$bad['categories']=$categories;$invalids[$label]=$bad;
}
$bad=$config;$bad['url']='https://example.invalid';$invalids['unknown config field']=$bad;
foreach($invalids as $label=>$bad) check_disaster($call('widget.disaster.create',7,array_replace($input,['disaster_config'=>json_encode($bad)]))['status']===422,'reject '.$label);
$created=$call('widget.disaster.create',7,$input);check_disaster($created['status']===201,'create valid settings');
$id=$created['body']['data']['widget_id'];$req=['widget_id'=>$id];
check_disaster($call('widget.disaster.get',7,$req)['body']['data']['config']===$config,'round trip and leading zero preservation');
$calls=0;
$probe=static function($cfg)use(&$calls){$calls++;return ['reports'=>[],'complete'=>false,'data_status'=>'retrieved','selected'=>$cfg['regions']];};
check_disaster(api_disaster_dispatch('disaster.status',8,$req,$probe)['status']===404&&$calls===0,'foreign owner status denied before network');
check_disaster(api_disaster_dispatch('disaster.status',7,$req+['force'=>'bad'],$probe)['status']===422&&$calls===0,'invalid force denied before network');
$status=api_disaster_dispatch('disaster.status',7,$req+['regions'=>[['scope'=>'office','code'=>'340000']]],$probe);
check_disaster($status['status']===200&&$status['body']['data']['selected']===$config['regions']&&$calls===1,'status uses stored owner selection only');

$row=$pdo->query('SELECT * FROM dashboard_widget WHERE widget_id='.(int)$id)->fetch();
check_disaster(dashboard_widget_normalize_row($row)['widget_config_data']===$config,'dashboard type and config');
foreach(['widget.disaster.get','widget.disaster.update','widget.disaster.delete'] as $a) check_disaster($call($a,8,$req+$input)['status']===404,'foreign owner denied '.$a);
$changed=$config;$changed['title']='変更';$changed['regions']=[['scope'=>'office','code'=>'340000']];
check_disaster($call('widget.disaster.update',7,$req+array_replace($input,['disaster_config'=>json_encode($changed)]))['status']===200,'owner update');
check_disaster($call('widget.disaster.get',7,$req)['body']['data']['config']===$changed,'saved settings');
$pdo->exec("UPDATE dashboard_widget SET widget_type='traffic' WHERE widget_id=".(int)$id);
foreach(['widget.disaster.get','widget.disaster.update','widget.disaster.delete'] as $a) check_disaster($call($a,7,$req+$input)['status']===404,'cross-type denied '.$a);
$pdo->exec("UPDATE dashboard_widget SET widget_type='disaster' WHERE widget_id=".(int)$id);
check_disaster($call('widget.disaster.delete',7,$req)['status']===200 && $call('widget.disaster.get',7,$req)['status']===404,'owner soft-delete');
check_disaster(disaster_widget_config_from_storage('{bad')===disaster_widget_defaults(),'malformed config falls back without claiming safety');
echo "PASS: Disaster Widget D1 settings\n";
