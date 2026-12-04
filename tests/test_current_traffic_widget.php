<?php

declare(strict_types=1);

$root = dirname(__DIR__);
require $root . '/app/validation.php';
require $root . '/app/dashboard_widget.php';
require $root . '/app/information_widget.php';
require $root . '/app/traffic.php';

function db_table_identifier(string $name): string { return $name; }
function app_now(): string { return '2026-12-04 18:00:00'; }
function conn_db(): PDO { return $GLOBALS['traffic_test_db']; }

$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$GLOBALS['traffic_test_db'] = $pdo;
$pdo->exec('CREATE TABLE dashboard_widget (
    widget_id INTEGER PRIMARY KEY AUTOINCREMENT, widget_owner INTEGER NOT NULL,
    widget_location INTEGER NOT NULL, widget_type TEXT NOT NULL, widget_reference_id INTEGER,
    widget_sort_order INTEGER NOT NULL, widget_width INTEGER NOT NULL, widget_height INTEGER NOT NULL,
    widget_style TEXT NOT NULL, widget_config TEXT, widget_flag INTEGER NOT NULL,
    widget_created_at TEXT NOT NULL, widget_updated_at TEXT NOT NULL
)');

function traffic_check(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException('FAIL: ' . $message);
    }
    echo "PASS: $message\n";
}

$config = [
    'schema' => 1, 'title' => '通勤',
    'routes' => [
        ['provider_id' => 'hiroden', 'agency_id' => 'A1', 'route_id' => '001'],
        ['provider_id' => 'hiroden', 'agency_id' => 'A2', 'route_id' => '001'],
        ['provider_id' => 'hirobus', 'agency_id' => 'A1', 'route_id' => '001'],
    ],
    'display' => ['compact' => '1'],
];
$valid = traffic_widget_normalize_config($config);
traffic_check($valid !== null && $valid['display']['compact'] === true && $valid['display']['show_official_links'] === true, 'display defaults and normalization');
traffic_check($valid['routes'] === $config['routes'], 'provider and agency scoped opaque route IDs preserve leading zeros');
traffic_check(dashboard_widget_validate_type('traffic') === 'traffic' && information_widget_validate_type('traffic') === 'traffic', 'traffic type registered');
traffic_check(traffic_widget_config_from_storage(dashboard_widget_encode_config($valid)) === $valid, 'config round-trip');
traffic_check(traffic_widget_config_from_storage('{bad') === traffic_widget_defaults(), 'corrupt config safely falls back');
$bad = $config;
$bad['routes'][] = $bad['routes'][0];
traffic_check(traffic_widget_normalize_config($bad) === null, 'duplicate route rejected');
$bad = $config;
$bad['routes'] = [];
traffic_check(traffic_widget_normalize_config($bad) === null, 'empty routes rejected');
$bad = $config;
$bad['routes'] = array_map(static fn(int $i): array => ['provider_id'=>'p','agency_id'=>'a','route_id'=>(string)$i], range(1, 11));
traffic_check(traffic_widget_normalize_config($bad) === null, 'eleven routes rejected');
array_pop($bad['routes']);
traffic_check(traffic_widget_normalize_config($bad) !== null, 'ten routes accepted');
$bad = $config;
$bad['routes'][0]['url'] = 'https://example.invalid';
traffic_check(traffic_widget_normalize_config($bad) === null, 'route URL field rejected');
$bad = $config;
$bad['routes'][0]['provider_id'] = 'https://example.invalid';
traffic_check(traffic_widget_normalize_config($bad) === null, 'provider URL rejected');
$bad = $config;
$bad['routes'][0]['route_id'] = "a\0b";
traffic_check(traffic_widget_normalize_config($bad) === null, 'control characters rejected');
$bad = $config;
$bad['display']['compact'] = 'invalid';
traffic_check(traffic_widget_normalize_config($bad) === null, 'invalid flag rejected');
$bad = $config;
$bad['schema'] = 2;
traffic_check(traffic_widget_normalize_config($bad) === null, 'unknown schema rejected');
$bad = $config;
$bad['routes'] = array_map(static fn(int $i): array => ['provider_id'=>'p','agency_id'=>str_repeat('"',96),'route_id'=>str_repeat('"',94).$i], range(10,19));
traffic_check(traffic_widget_normalize_config($bad) === null, 'escaped JSON size limit enforced');

$id = traffic_widget_create(7, 0, 'info', 1, $config);
$id2 = traffic_widget_create(7, 0, 'info', 2, $config);
traffic_check($id !== $id2 && traffic_widget_owned_config(7, $id) === $valid, 'multiple widgets and owner read');
$row = $pdo->query('SELECT * FROM dashboard_widget WHERE widget_id = ' . $id)->fetch();
traffic_check(dashboard_widget_normalize_row($row)['widget_config_data'] === $valid, 'dashboard config normalization');
traffic_check(traffic_widget_owned_config(8, $id) === null, 'other owner read denied');
$changed = $config;
$changed['title'] = '外出';
traffic_check(!traffic_widget_update(8, $id, 'info', 1, $changed), 'other owner update denied');
traffic_check(!traffic_widget_delete(8, $id), 'other owner delete denied');
traffic_check(traffic_widget_owned_config(7, $id) === $valid, 'denied changes preserve config');
$pdo->exec("UPDATE dashboard_widget SET widget_type='weather' WHERE widget_id=$id2");
traffic_check(traffic_widget_owned_config(7, $id2) === null && !traffic_widget_update(7,$id2,'info',1,$changed) && !traffic_widget_delete(7,$id2), 'cross-type read/update/delete denied');
traffic_check(traffic_widget_update(7, $id, 'info', 2, $changed, 2), 'owner update');
traffic_check(traffic_widget_owned_config(7, $id)['title'] === '外出', 'updated config stored');
traffic_check(traffic_widget_delete(7, $id) && traffic_widget_owned_config(7, $id) === null, 'owner soft delete');
traffic_check(!traffic_widget_delete(7, $id) && !traffic_widget_update(7, $id, 'info', 1, $changed), 'deleted row cannot be changed');
try {
    traffic_widget_create(7, 0, 'info', 1, $bad);
    throw new RuntimeException('Invalid create accepted');
} catch (InvalidArgumentException) {
    echo "PASS: invalid create rejected\n";
}

$providers = traffic_providers();
traffic_check(count($providers) === 6, 'initial registered provider catalog');
foreach (['hiroden'=>8, 'hirobus'=>9, 'hirokotsu'=>10] as $providerId=>$feedId) {
    $p = traffic_provider($providerId);
    traffic_check($p['kind'] === 'gtfs' && $p['license'] === 'CC0-1.0'
        && $p['fixed_agency_id'] === null && $p['fixed_routes'] === [], 'GTFS provider metadata: ' . $providerId);
    traffic_check(traffic_provider_feed_url($providerId, 'static') === "https://ajt-mobusta-gtfs.mcapps.jp/static/$feedId/current_data.zip"
        && traffic_provider_feed_url($providerId, 'trip_updates') === "https://ajt-mobusta-gtfs.mcapps.jp/realtime/$feedId/trip_updates.bin"
        && traffic_provider_feed_url($providerId, 'alerts') === "https://ajt-mobusta-gtfs.mcapps.jp/realtime/$feedId/alerts.bin", 'fixed feed URLs: ' . $providerId);
}
foreach (['jr_west', 'hiroden_tram', 'astram'] as $providerId) {
    $p = traffic_provider($providerId);
    traffic_check($p['kind'] === 'link_only' && $p['feeds'] === [] && str_starts_with($p['official_url'], 'https://'), 'link-only metadata: ' . $providerId);
    foreach (['static', 'trip_updates', 'alerts'] as $kind) {
        traffic_check(traffic_provider_feed_url($providerId, $kind) === null, 'no machine feed for link-only: ' . $providerId . '/' . $kind);
    }
    foreach (array_keys($p['fixed_routes']) as $routeId) {
        traffic_check(traffic_provider_accepts_route(['provider_id'=>$providerId, 'agency_id'=>$p['fixed_agency_id'], 'route_id'=>$routeId]), 'registered fixed route: ' . $routeId);
    }
}
traffic_check(traffic_provider_feed_url('https://localhost/', 'static') === null
    && traffic_provider_feed_url('hiroden', '../static') === null
    && traffic_provider_feed_url([], 'static') === null
    && traffic_provider_feed_url('hiroden', []) === null, 'invalid provider or feed cannot resolve URL');
traffic_check(!traffic_provider_accepts_route(['provider_id'=>'jr_west','agency_id'=>'wrong','route_id'=>'kure'])
    && !traffic_provider_accepts_route(['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'unknown']), 'invalid fixed route or agency rejected');
$unknown = $config;
$unknown['routes'][0]['provider_id'] = 'unknown';
traffic_check(traffic_widget_config_from_storage(dashboard_widget_encode_config($unknown))['routes'][0]['provider_id'] === 'unknown', 'retired provider selection preserved on storage read');
try {
    traffic_widget_create(7, 0, 'info', 1, $unknown);
    throw new RuntimeException('Unknown provider accepted');
} catch (InvalidArgumentException) {
    echo "PASS: unknown provider create denied\n";
}
try {
    traffic_widget_update(7, $id2, 'info', 1, $unknown);
    throw new RuntimeException('Unknown provider update accepted');
} catch (InvalidArgumentException) {
    echo "PASS: unknown provider update denied\n";
}
$rail = $config;
$rail['routes'] = [['provider_id'=>'jr_west','agency_id'=>'jr_west','route_id'=>'kure']];
$railId = traffic_widget_create(7, 0, 'info', 1, $rail);
traffic_check(traffic_widget_owned_config(7, $railId)['routes'] === $rail['routes'], 'fixed railway selection persists');

echo "PASS: Traffic Widget foundation and providers\n";
