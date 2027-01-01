<?php

declare(strict_types=1);

require __DIR__ . '/test_current_traffic_cache.php';
require_once dirname(__DIR__) . '/app/dashboard_widget.php';
require_once dirname(__DIR__) . '/app/information_widget.php';
require_once dirname(__DIR__) . '/app/api/traffic.php';
// Match the isolated rate-limit test; do not bootstrap database/services.
define('APP_API_RATE_LIMIT_ENABLED', true);
define('APP_API_RATE_WINDOW', 60);
define('APP_API_RATE_TOTAL_MAX', 600);
define('APP_API_RATE_NETWORK_MAX', 120);
require_once dirname(__DIR__) . '/app/api_rate_limit.php';

function api_success(array $data=[],int $status=200): array { return ['status'=>$status,'body'=>['ok'=>true,'data'=>$data]]; }
function api_error(string $code,string $message,int $status): array { return ['status'=>$status,'body'=>['ok'=>false,'error'=>['code'=>$code,'message'=>$message]]]; }
function api_validation_error(string $message): array { return api_error('validation_error',$message,422); }
function api_positive_int(array $input,string $key): ?int { return app_validate_positive_int($input[$key] ?? null); }
function db_table_identifier(string $name): string { return $name; }
function app_now(): string { return '2026-12-03 12:00:00'; }
function conn_db(): PDO { return $GLOBALS['traffic_api_db']; }

$pdo = new PDO('sqlite::memory:',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$GLOBALS['traffic_api_db'] = $pdo;
$pdo->exec('CREATE TABLE dashboard_widget (
    widget_id INTEGER PRIMARY KEY AUTOINCREMENT, widget_owner INTEGER NOT NULL,
    widget_location INTEGER NOT NULL, widget_type TEXT NOT NULL, widget_reference_id INTEGER,
    widget_sort_order INTEGER NOT NULL, widget_width INTEGER NOT NULL, widget_height INTEGER NOT NULL,
    widget_style TEXT NOT NULL, widget_config TEXT, widget_flag INTEGER NOT NULL,
    widget_created_at TEXT NOT NULL, widget_updated_at TEXT NOT NULL
)');
$now = (new DateTimeImmutable('2026-12-03 12:00:00',new DateTimeZone('Asia/Tokyo')))->getTimestamp();
$dir = sys_get_temp_dir().'/traffic-api-'.bin2hex(random_bytes(8));
$calls = 0; $fail = false;
$clock = static function () use (&$now): int { return $now; };
$fetch = static function ($provider,$kind) use (&$calls,&$now,&$fail,$catalogFiles): array {
    $calls++;
    if ($fail) { return ['ok'=>false,'status'=>503]; }
    return ['ok'=>true,'body'=>match($kind) {
        'static'=>gtfs_zip_fixture($catalogFiles),
        'trip_updates'=>status_trip($now,120),
        'alerts'=>status_header($now),
    }];
};
$cache = new TrafficFeedCache($dir,$clock,$fetch);
$call = static fn($action,$owner,$input=[])=>api_traffic_dispatch($action,$owner,$input,$cache,$clock);
try {
    rt_check($call('traffic.providers',0)['status']===401 && $calls===0,'unauthenticated API denied before I/O');
    $p = $call('traffic.providers',7)['body']['data']['providers'];
    rt_check(count($p)===6 && !isset($p[0]['feeds']) && $calls===0,'public registry only');
    rt_check($call('traffic.routes',7,['provider_id'=>'https://localhost'])['status']===422 && $calls===0,'arbitrary provider denied');
    rt_check($call('traffic.routes',7,['provider_id'=>'jr_west'])['body']['data']['total']===4 && $calls===0,'link-only catalog no fetch');
    $list = $call('traffic.routes',7,['provider_id'=>'hiroden']);
    rt_check($list['status']===200 && $list['body']['data']['total']===2 && $calls===1,'static catalog and route list');
    rt_check($call('traffic.routes',7,['provider_id'=>'hiroden','page'=>2])['body']['data']['routes']===[] && $calls===1,'bounded pagination');
    $cfg = ['schema'=>1,'title'=>'通勤','routes'=>[['provider_id'=>'hiroden','agency_id'=>'001','route_id'=>'001'],['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure']]];
    $input = ['widget_location'=>'0','widget_style'=>'info','widget_width'=>'2','widget_height'=>'1','traffic_config'=>json_encode($cfg,JSON_THROW_ON_ERROR),'user_id'=>8];
    $bad = $cfg; $bad['routes'][0]['agency_id'] = '002';
    rt_check($call('widget.traffic.create',7,array_replace($input,['traffic_config'=>json_encode($bad)]))['status']===422,'reject route and agency mismatch');
    $bad = $cfg; $bad['routes'][1]['provider_id'] = 'unknown';
    rt_check($call('widget.traffic.create',7,array_replace($input,['traffic_config'=>json_encode($bad)]))['status']===422 && $calls===1,'all registry validated first');
    $created = $call('widget.traffic.create',7,$input);
    rt_check($created['status']===201,'owner create valid catalog selections');
    $id = $created['body']['data']['widget_id']; $req = ['widget_id'=>$id];
    rt_check($call('widget.traffic.get',7,$req)['body']['data']['config']['routes']===$cfg['routes'],'owned settings read');
    foreach (['widget.traffic.get','widget.traffic.update','widget.traffic.delete','traffic.status'] as $action) {
        rt_check($call($action,8,$req+$input)['status']===404 && $calls===1,'foreign owner denied before I/O: '.$action);
    }
    $snap = $call('traffic.status',7,$req+['provider_id'=>'hirobus','routes'=>['ignored']]);
    $data = $snap['body']['data'];
    rt_check($snap['status']===200 && count($data['routes'])===2 && $data['routes'][0]['status']==='delayed' && $data['routes'][1]['data_status']==='not_provided' && $calls===3,'stored selection only, GTFS and rail');
    rt_check($data['providers'][0]['cache']['trip_updates']['state']==='refreshed' && $data['providers'][0]['sources']['trip_updates']['state']==='fresh' && !isset($data['providers'][0]['cache']['trip_updates']['body']),'cache and freshness distinct; no raw body');
    rt_check(!isset($data['voice']),'default status response unchanged');
    rt_check($call('traffic.status',8,$req+['include_voice'=>'1'])['status']===404 && $calls===3,'voice remains owner scoped');
    rt_check($call('traffic.status',7,$req+['include_voice'=>'bad'])['status']===422 && $calls===3,'invalid voice flag rejected before I/O');
    $spoken = $call('traffic.status',7,$req+['include_voice'=>'1','routes'=>['ignored']])['body']['data']['voice'];
    rt_check(count($spoken['routes'])===2 && $spoken['routes'][0]['route_id']==='001' && $spoken['routes'][0]['max_delay_minutes']===2 && $spoken['routes'][1]['data_status']==='not_provided' && $calls===3,'voice uses stored selection and existing snapshot without extra fetch');
    rt_check($call('traffic.status',7,$req+['force'=>'1'])['status']===200 && $calls===3,'force respects cache interval');
    rt_check($call('traffic.status',7,$req+['force'=>'bad'])['status']===422 && $calls===3,'invalid force');
    $now+=91; $fail=true;
    $data=$call('traffic.status',7,$req)['body']['data'];
    rt_check($data['routes'][0]['status']==='unknown' && $data['providers'][0]['sources']['trip_updates']['state']==='stale' && $data['providers'][0]['cache']['trip_updates']['state']==='refresh_failed','stale fallback never live');
    $cfg['title']='変更'; $input['traffic_config']=json_encode($cfg);
    $before=$calls; $now+=86401;
    rt_check($call('widget.traffic.update',7,$req+$input)['status']===200 && $calls===$before,'display-only owner update avoids upstream catalog refresh');
    $changed=$cfg; $changed['routes'][0]['route_id']='invalid';
    rt_check($call('widget.traffic.update',7,$req+array_replace($input,['traffic_config'=>json_encode($changed)]))['status']!==200 && $calls>$before,'changed selection still validates against catalog');
    $pdo->exec("UPDATE dashboard_widget SET widget_type='weather' WHERE widget_id=".(int)$id);
    rt_check($call('traffic.status',7,$req)['status']===404 && $call('widget.traffic.delete',7,$req)['status']===404,'cross-type denied');
    $pdo->exec("UPDATE dashboard_widget SET widget_type='traffic' WHERE widget_id=".(int)$id);
    rt_check($call('widget.traffic.delete',7,$req)['status']===200 && $call('traffic.status',7,$req)['status']===404,'soft-deleted widget denied');
    foreach (['traffic.routes','traffic.status','widget.traffic.create','widget.traffic.update'] as $action) {
        rt_check(api_rate_limit_is_network_action($action),'network bucket: '.$action);
    }
    rt_check(!api_rate_limit_is_network_action('widget.traffic.delete') && !api_rate_limit_is_network_action('widget.traffic.get'),'local actions use total bucket only');
    // Fixture-only rail path uses the same owner-scoped dispatcher and cache.
    $railCfg=['schema'=>1,'title'=>'鉄道','routes'=>[
        ['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure'],
        ['provider_id'=>'hiroden_tram','agency_id'=>'hiroden_tram','route_id'=>'city'],
        ['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'geibi']]];
    $railInput=array_replace($input,['traffic_config'=>json_encode($railCfg,JSON_THROW_ON_ERROR)]);
    $created=$call('widget.traffic.create',7,$railInput);
    rt_check($created['status']===201,'fixed rail routes selectable without I/O');
    $railReq=['widget_id'=>$created['body']['data']['widget_id'],'include_voice'=>'1'];
    $railCalls=0; $railPhase='incident';
    $railFetch=static function($provider,$kind) use (&$railCalls,&$railPhase): array {
        $railCalls++;
        if ($railPhase==='failed' && $kind==='rail_status') { return ['ok'=>false,'status'=>503]; }
        if ($provider==='hiroden_tram' && $railPhase==='cleared') {
            return ['ok'=>true,'body'=>'<p class="unkou-normal">2026/12/3 12:00<br>現在お知らせする情報はありません。</p>'];
        }
        $body=match ([$provider,$kind]) {
            ['jr_west','rail_master']=>'{"lines":{"kure":{"name":"呉線","range":"三原～広島"}}}',
            ['jr_west','rail_status']=>$railPhase==='cleared' ? '{"lines":{},"express":{}}'
                : '{"lines":{"kure":{"status":"一部列車運休","section":{"from":"A","to":"B"}}},"express":{}}',
            ['hiroden_tram','rail_status']=>traffic_rail_publication_enabled('hiroden_tram')
                ? '<table><tr><th>2026/12/3 8:00 更新 遅延電車運行案内</th></tr><tr><td>路線番号</td><td>2</td></tr><tr><td>区間</td><td>全区間</td></tr></table>'
                : '<table><tr><th>電車運行案内</th></tr><tr><td>路線番号</td><td>2</td></tr></table>',
            default=>throw new RuntimeException('Unexpected feed'),
        };
        return ['ok'=>true,'body'=>$body];
    };
    $railCache=new TrafficFeedCache($dir,$clock,$railFetch);
    $railCall=static fn($owner,$request,$enabled=false)=>api_traffic_dispatch('traffic.status',$owner,$request,$railCache,$clock,$enabled);
    $disabled=$railCall(7,$railReq+['railCandidateTest'=>true,'force'=>'1']);
    rt_check($disabled['status']===200 && $railCalls===0 && $disabled['body']['data']['routes'][0]['data_status']==='not_provided','request cannot enable candidate mode');
    rt_check($railCall(8,$railReq,true)['status']===404 && $railCalls===0,'candidate path respects owner boundary');
    $railData=$railCall(7,$railReq,true)['body']['data'];
    rt_check($railCalls===3 && array_column($railData['routes'],'route_id')===['kure','city','geibi']
        && array_unique(array_column($railData['routes'],'status'))===['unknown'],'fixture rail groups fetched once and selection order retained');
    rt_check($railData['providers'][0]['sources']['rail_status']['state']==='missing_timestamp'
        && $railData['providers'][0]['cache']['rail_status']['cached_at']===$now
        && !str_contains(json_encode($railData,JSON_THROW_ON_ERROR),'body')
        && $railData['voice']['valid_until']===null,'rail retrieval metadata only and voice unknown');
    rt_check(($railData['routes'][0]['rail_report']['status']??null)==='partial_cancellation'
        && $railData['routes'][0]['rail_report']['current_verified']===false
        && !isset($railData['routes'][1]['rail_report']) && !isset($railData['routes'][2]['rail_report'])
        && !isset($disabled['body']['data']['routes'][0]['rail_report']),'verified publication exposed only by internal candidate API and only to matching route');
    $railCall(7,$railReq+['force'=>'1'],true);
    rt_check($railCalls===3,'candidate force and voice reuse shared cache');
    $railPhase='cleared';
    $now+=899;
    $still=$railCall(7,$railReq+['force'=>'1'],true)['body']['data'];
    rt_check($railCalls===3 && $still['routes'][0]['rail_report']['status']==='partial_cancellation','force does not bypass 900-second shared refresh');
    $now++;
    $clear=$railCall(7,$railReq,true)['body']['data'];
    rt_check($railCalls===5 && ($clear['routes'][0]['rail_report']['status']??null)==='not_listed'
        && $clear['routes'][0]['status']==='unknown' && !isset($clear['routes'][2]['rail_report'])
        && $clear['voice']['routes'][0]['status']==='unknown','successful replacement removes incident and exposes literal absence only');
    rt_check($clear['routes'][1]['rail_report']['status']==='not_listed'
        && $clear['routes'][1]['rail_report']['scope']==='all_trams' && $clear['voice']['routes'][1]['status']==='unknown',
        'Hiroden dated no-notice publication replaces unknown without changing voice');
    $railPhase='failed'; $now+=900;
    $failed=$railCall(7,$railReq,true)['body']['data'];
    rt_check($railCalls===7 && !isset($failed['routes'][0]['rail_report'])
        && $failed['routes'][0]['status']==='unknown','refresh failure does not preserve an absence claim');
    $limited=$railCall(7,$railReq+['force'=>'1'],true)['body']['data'];
    rt_check($railCalls===7,'failed refresh honors shared retry gate');
    rt_check(!isset($failed['routes'][1]['rail_report']) && !isset($limited['routes'][1]['rail_report'])
        && !isset($limited['providers'][0]['sources']['rail_status']['failure_kind'])
        && $limited['providers'][1]['cache']['rail_status']['state']==='backoff'
        && $limited['providers'][1]['sources']['rail_status']['failure_kind']==='fetch',
        'shared gate removes old tram publication and limits failure detail to the tram');
    // Other current regression scripts include this file as a fixture.
    // Only the dedicated activation test process may change constants.
    if (defined('TRAFFIC_TEST_ACTIVATION') && in_array(TRAFFIC_TEST_ACTIVATION,['jr_west','hiroden_tram'],true)) {
        // Explicit server opt-in, never an HTTP field. This process uses a
        // temporary directory and injected transport; no live requests occur.
        $jrEnabled=TRAFFIC_TEST_ACTIVATION==='jr_west';
        define('APP_TRAFFIC_JR_PUBLICATION_ENABLED',$jrEnabled);
        define('APP_TRAFFIC_HIRODEN_TRAM_PUBLICATION_ENABLED',!$jrEnabled);
        $railPhase='incident';
        $before=$railCalls;
        $pub=$call('traffic.providers',7,[])['body']['data']['providers'];
        $kinds=array_column($pub,'kind','provider_id');
        rt_check($kinds['jr_west']===($jrEnabled?'rail_publication':'link_only') && $kinds['hiroden_tram']===($jrEnabled?'link_only':'rail_publication')
            && $kinds['hiroden']==='gtfs' && $kinds['astram']==='link_only','server opt-in advertises only authorized operator');
        rt_check($railCall(8,$railReq)['status']===404 && $railCalls===$before,'foreign owner still cannot fetch authorized publication');
        $live=$railCall(7,$railReq)['body']['data'];
        $expectedCalls=$jrEnabled?2:1;
        rt_check($railCalls===$before+$expectedCalls && !isset($live['routes'][2]['rail_report'])
            && $live['voice']['routes'][0]['status']==='unknown'
            && ($jrEnabled
                ? (($live['routes'][0]['rail_report']['status']??null)==='partial_cancellation' && $live['routes'][1]['data_status']==='not_provided')
                : ($live['routes'][0]['data_status']==='not_provided' && ($live['routes'][1]['rail_report']['status']??null)==='delayed')),
            'authorized production path uses separate shared cache and no disabled provider');
        $railCall(7,$railReq+['force'=>'1']);
        rt_check($railCalls===$before+$expectedCalls,'authorized manual refresh reuses shared cache');
        rt_check(count(glob($dir.'/publication-jr_west-*.bin'))===($jrEnabled?2:0)
            && count(glob($dir.'/publication-hiroden_tram-*.bin'))===($jrEnabled?0:1),'publication cache namespace independent from candidate and disabled provider');
    }
    echo "PASS: Traffic API owner boundary and cache integration\n";
} finally {
    foreach (glob($dir.'/*') ?: [] as $f) { unlink($f); }
    if (is_dir($dir)) { rmdir($dir); }
}
