<?php

declare(strict_types=1);

// The real API facade loads validation.php and http_fetch.php transitively.
// Keep this standalone CLI fixture offline without redefining application
// functions. PHP 8 permits test doubles for disabled internal functions.
if (function_exists('dns_get_record') || function_exists('gethostbynamel') || function_exists('curl_init')) {
    $disabled = array_unique(array_merge(
        array_filter(array_map('trim', explode(',', (string) ini_get('disable_functions')))),
        ['dns_get_record', 'gethostbynamel', 'curl_init']
    ));
    $command = [PHP_BINARY, '-d', 'disable_functions=' . implode(',', $disabled), __FILE__];
    $child = proc_open($command, [0=>STDIN, 1=>STDOUT, 2=>STDERR], $pipes);
    if (!is_resource($child)) { throw new RuntimeException('Could not launch offline Weather fixture'); }
    exit(proc_close($child));
}
$GLOBALS['v115_outbound_calls'] = 0;
if (!function_exists('dns_get_record')) {
    function dns_get_record(string $hostname, int $type): array
    {
        $GLOBALS['v115_outbound_calls']++;
        return [];
    }
}
if (!function_exists('gethostbynamel')) {
    function gethostbynamel(string $hostname): array|false { return false; }
}

$cacheRoot = sys_get_temp_dir() . '/iguguru-v115-' . bin2hex(random_bytes(4));
define('APP_WEATHER_CACHE_DIR', $cacheRoot . '/weather');
define('APP_WEATHER_CACHE_TTL_SECONDS', 1800);
define('APP_WEATHER_FORECAST_URL', 'https://api.open-meteo.com/v1/forecast');
define('APP_WEATHER_GEOCODING_URL', 'https://geocoding-api.open-meteo.com/v1/search');
define('APP_HTTP_MAX_REDIRECTS', 3);
define('APP_HTTP_CONNECT_TIMEOUT_MS', 3000);
define('APP_WEATHER_TIMEOUT_MS', 5000);
define('APP_HTTP_USER_AGENT', 'test');

function dashboard_widget_decode_config(mixed $value): array
{
    if (!is_string($value) || $value === '') return [];
    try { $decoded = json_decode($value, true, 32, JSON_THROW_ON_ERROR); } catch (Throwable) { return []; }
    return is_array($decoded) && !array_is_list($decoded) ? $decoded : [];
}
function dashboard_widget_encode_config(array $config): string
{
    return json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}
function dashboard_widget_validate_location(mixed $value): ?int
{
    $v = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 3]]);
    return is_int($v) ? $v : null;
}
function dashboard_widget_validate_width(mixed $value): ?int
{
    $v = (int) $value;
    return in_array($v, [1,2,3,4], true) ? $v : null;
}
function dashboard_widget_validate_height(mixed $value): ?int
{
    $v = (int) $value;
    return in_array($v, [1,2], true) ? $v : null;
}
function db_table_identifier(string $name): string { return '`ig_' . $name . '`'; }
function app_now(): string { return '2026-08-16 00:00:00'; }

final class V115Statement extends PDOStatement
{
    public string $sql = '';
    public array $params = [];
    public mixed $row = null;
    public mixed $column = false;
    public function __construct(string $sql = '') { $this->sql = $sql; }
    public function execute(?array $params = null): bool
    {
        $this->params = $params ?? [];
        if (str_starts_with($this->sql, 'SELECT widget_id, widget_location')
            && ($this->params[':owner'] !== 7 || $this->params[':widget_id'] !== 8 || $this->params[':type'] !== 'weather')) {
            $this->row = null;
        }
        return true;
    }
    public function fetch(int $mode = PDO::FETCH_DEFAULT, int $cursorOrientation = PDO::FETCH_ORI_NEXT, int $cursorOffset = 0): mixed { return $this->row; }
    public function fetchColumn(int $column = 0): mixed { return $this->column; }
}
final class V115Pdo extends PDO
{
    public bool $transaction = false;
    public array $statements = [];
    public int $lastId = 99;
    public function __construct() {}
    public function getAttribute(int $attribute): mixed { return 'fake'; }
    public function inTransaction(): bool { return $this->transaction; }
    public function beginTransaction(): bool { $this->transaction = true; return true; }
    public function commit(): bool { $this->transaction = false; return true; }
    public function rollBack(): bool { $this->transaction = false; return true; }
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        $s = new V115Statement($query);
        if (str_starts_with($query, 'SELECT widget_id, widget_location')) {
            $s->row = [
                'widget_id'=>8,'widget_location'=>0,'widget_width'=>1,'widget_height'=>1,
                'widget_style'=>'info','widget_config'=>'{"schema":1,"title":"Weather","location_query":"広島市","location_name":"広島市 / 広島県 / 日本","latitude":34.3853,"longitude":132.4553,"timezone":"Asia/Tokyo","forecast_days":3}'
            ];
        }
        $this->statements[] = $s;
        return $s;
    }
    public function lastInsertId(?string $name = null): string|false { return (string) $this->lastId; }
}
$GLOBALS['v115_pdo'] = new V115Pdo();
function conn_db(string $type = ''): PDO { return $GLOBALS['v115_pdo']; }
function dashboard_widget_next_sort_order(PDO $pdo, int $ownerId, int $location): int { return 10; }
function dashboard_widget_lock_owned_widget(PDO $pdo, int $ownerId, int $widgetId, string $type): ?array
{
    return $ownerId === 7 && $widgetId === 8 && $type === 'weather'
        ? ['widget_id'=>$widgetId,'widget_owner'=>$ownerId,'widget_type'=>$type,'widget_flag'=>0] : null;
}

$root = dirname(__DIR__);
require $root . '/app/information_widget.php';
require $root . '/app/weather.php';
require $root . '/app/sun_moon.php';
require $root . '/app/air_quality.php';
require $root . '/app/earthquake.php';
require $root . '/app/api.php';

// Use the real dispatcher, validation and HTTP target checks with fake PDO.
// DNS attempts are counted by the offline CLI fixture above.
function dashboard_widget_validate_boolean(mixed $value): ?bool
{
    if (is_bool($value)) return $value;
    if ($value === 1 || $value === '1' || $value === 'true') return true;
    if ($value === 0 || $value === '0' || $value === 'false') return false;
    return null;
}

$pass = 0; $fail = 0;
function v115_check(bool $ok, string $name): void
{
    global $pass, $fail;
    if ($ok) { $pass++; echo "PASS: $name\n"; }
    else { $fail++; echo "FAIL: $name\n"; }
}
function v115_rrmdir(string $dir): void
{
    if (!is_dir($dir)) return;
    foreach (scandir($dir) ?: [] as $name) {
        if ($name === '.' || $name === '..') continue;
        $path = $dir . '/' . $name;
        is_dir($path) ? v115_rrmdir($path) : @unlink($path);
    }
    @rmdir($dir);
}

v115_check(information_widget_validate_location_query(' 広島市 ') === '広島市', 'shared location query trims');
v115_check(information_widget_validate_location_query('') === null, 'shared location query rejects empty');
v115_check(information_widget_validate_latitude('-90') === -90.0 && information_widget_validate_latitude('90') === 90.0, 'latitude boundaries');
v115_check(information_widget_validate_latitude(90.01) === null, 'latitude rejects overflow');
v115_check(information_widget_validate_longitude('-180') === -180.0 && information_widget_validate_longitude('180') === 180.0, 'longitude boundaries');
v115_check(information_widget_validate_longitude(180.01) === null, 'longitude rejects overflow');
v115_check(information_widget_validate_timezone('Asia/Tokyo') === 'Asia/Tokyo', 'timezone accepts Asia/Tokyo');
v115_check(information_widget_validate_timezone('../Tokyo') === null, 'timezone rejects invalid syntax');
v115_check(weather_widget_validate_location_query('広島市') === '広島市', 'Weather public validation wrapper remains compatible');

$geo = static fn(string $q): array => ['name'=>$q.' / 広島県 / 日本','latitude'=>34.3853,'longitude'=>132.4553,'timezone'=>'Asia/Tokyo'];
$weatherConfig = weather_widget_config_from_input(['weather_title'=>'Weather','weather_location'=>'広島市','weather_forecast_days'=>'3'], $geo);
$sunConfig = sun_moon_widget_config_from_input(['sun_moon_title'=>'Sun / Moon','sun_moon_location'=>'広島市'], $geo);
$airConfig = air_quality_widget_config_from_input(['air_quality_title'=>'Air Quality','air_quality_location'=>'広島市'], $geo);
v115_check(is_array($weatherConfig) && $weatherConfig['location_name']==='広島市 / 広島県 / 日本', 'Weather uses shared location');
v115_check(is_array($sunConfig) && $sunConfig['latitude']===34.3853, 'Sun Moon uses shared location');
v115_check(is_array($airConfig) && $airConfig['timezone']==='Asia/Tokyo', 'Air Quality uses shared location');

// D9: display preferences are owner-specific widget configuration, never forecast cache data.
$defaultDisplay = [
    'temperature_change'=>true,'current_details'=>false,'rain_outlook'=>true,'hourly'=>false,
    'daily_precipitation'=>false,'daily_uv'=>false,'daily_wind'=>false,
];
$settingsInput = ['weather_title'=>'Weather','weather_location'=>'広島市','weather_forecast_days'=>'3'];
v115_check($weatherConfig['display'] === $defaultDisplay, 'Weather legacy create uses compact display defaults');
$oldConfig = $weatherConfig;
unset($oldConfig['display']);
v115_check(weather_widget_config_from_storage(dashboard_widget_encode_config($oldConfig))['display'] === $defaultDisplay,
    'Weather existing stored config receives display defaults without migration');
$chosen = weather_widget_config_from_input($settingsInput + [
    'weather_show_temperature_change'=>'0','weather_show_current_details'=>'1','weather_show_rain_outlook'=>false,
    'weather_show_hourly'=>1,'weather_show_daily_precipitation'=>true,'weather_show_daily_uv'=>0,
    'weather_show_daily_wind'=>'1','weather_show_current'=>'0','weather_show_daily'=>'0',
], $geo);
$chosenDisplay = [
    'temperature_change'=>false,'current_details'=>true,'rain_outlook'=>false,'hourly'=>true,
    'daily_precipitation'=>true,'daily_uv'=>false,'daily_wind'=>true,
];
v115_check(is_array($chosen) && $chosen['display'] === $chosenDisplay,
    'Weather accepts strict boolean flags and ignores unsupported fixed-section flags');
v115_check(weather_widget_config_from_storage(dashboard_widget_encode_config($chosen))['display'] === $chosenDisplay,
    'Weather display config JSON round-trip');
$corrupt = $oldConfig + ['display'=>['hourly'=>true,'current_details'=>'1','rain_outlook'=>null,'unknown'=>true]];
v115_check(weather_widget_config_from_storage(dashboard_widget_encode_config($corrupt))['display']
    === array_replace($defaultDisplay, ['hourly'=>true]), 'Weather corrupt stored flags fall back individually and unknown keys are discarded');
foreach ([null,[],['1'],'false','on','2',2,1.0,'', '<script>'] as $invalidFlag) {
    $calls = 0;
    $invalid = weather_widget_config_from_input($settingsInput + ['weather_show_hourly'=>$invalidFlag],
        static function (string $q) use (&$calls, $geo): array { $calls++; return $geo($q); });
    v115_check($invalid === null && $calls === 0, 'Weather rejects invalid display flag before geocoding: '.json_encode($invalidFlag));
}
$noGeocode = static function (string $q): array { throw new RuntimeException('Unchanged location must not geocode'); };
$unchanged = weather_widget_config_from_input(array_replace($settingsInput, ['weather_title'=>'New title','weather_forecast_days'=>'5']),
    $noGeocode, $chosen);
v115_check($unchanged['display'] === $chosenDisplay && $unchanged['title'] === 'New title'
    && $unchanged['forecast_days'] === 5 && $unchanged['latitude'] === $chosen['latitude'],
    'Weather legacy update preserves saved display and location');
$partial = weather_widget_config_from_input($settingsInput + ['weather_show_daily_uv'=>'1'], $noGeocode, $chosen);
v115_check($partial['display'] === array_replace($chosenDisplay, ['daily_uv'=>true]),
    'Weather partial settings update preserves unspecified flags');
$moved = weather_widget_config_from_input(array_replace($settingsInput, ['weather_location'=>'福山市','weather_show_hourly'=>'0']), $geo, $chosen);
v115_check($moved['location_query'] === '福山市' && $moved['display'] === array_replace($chosenDisplay, ['hourly'=>false]),
    'Weather location change preserves unspecified display flags');
v115_check(weather_cache_path($chosen) === weather_cache_path($weatherConfig),
    'Weather display preferences do not change shared forecast cache key');
$pdo = $GLOBALS['v115_pdo'];
$widgetId = weather_widget_create(7, 0, 'info', 1, $chosen, 1);
$insert = end($pdo->statements);
v115_check($widgetId === 99 && $insert->params[':owner'] === 7 && $insert->params[':type'] === 'weather'
    && json_decode($insert->params[':config'], true)['display'] === $chosenDisplay,
    'Weather persists display flags in existing owner-scoped widget config on create');
$updated = weather_widget_update(7, 8, 'info', 1, $partial, 1);
$update = end($pdo->statements);
v115_check($updated && $update->params[':owner'] === 7 && $update->params[':widget_id'] === 8
    && $update->params[':type'] === 'weather' && str_contains($update->sql, 'widget_owner = :owner')
    && json_decode($update->params[':config'], true)['display'] === $partial['display'],
    'Weather update writes display config through existing owner-scoped record update');

$weatherTestNow = new DateTimeImmutable('2026-01-01 23:45', new DateTimeZone('Asia/Tokyo'));
$weatherResponse = [
    'current' => ['time' => '2026-01-01T00:00', 'temperature_2m' => 4.2, 'weather_code' => 1],
    'daily' => [
        'time' => ['2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03'],
        'weather_code' => [null, 1, 0, 1],
        'temperature_2m_max' => [12.5, 10.4, 10.0, 12.0],
        'temperature_2m_min' => [1.2, 3.0, 2.1, 4.0],
        'precipitation_probability_max' => [null, 10, 0, 20],
    ],
];
$forecast = weather_forecast($weatherConfig, true, static function (string $url) use ($weatherResponse): array {
    parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
    v115_check($query['past_days'] === '1' && $query['forecast_days'] === '3'
        && $query['timezone'] === 'Asia/Tokyo', 'Weather requests yesterday alongside the configured forecast');
    v115_check(explode(',', $query['current'] ?? '') === [
        'temperature_2m', 'weather_code', 'apparent_temperature', 'relative_humidity_2m',
        'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'surface_pressure', 'precipitation', 'is_day',
    ], 'Weather requests all D2 current variables');
    v115_check(($query['temperature_unit'] ?? null) === 'celsius'
        && ($query['wind_speed_unit'] ?? null) === 'ms'
        && ($query['precipitation_unit'] ?? null) === 'mm', 'Weather requests explicit units');
    v115_check(explode(',', $query['hourly'] ?? '') === [
        'temperature_2m', 'weather_code', 'precipitation_probability', 'precipitation', 'rain',
        'showers', 'snowfall', 'wind_speed_10m', 'uv_index', 'is_day',
    ], 'Weather requests all D4 hourly variables');
    v115_check(explode(',', $query['daily'] ?? '') === [
        'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max',
        'precipitation_sum', 'uv_index_max', 'wind_speed_10m_max', 'wind_gusts_10m_max',
    ], 'Weather requests all D8 daily variables');
    return ['ok' => true, 'body' => json_encode($weatherResponse, JSON_THROW_ON_ERROR)];
}, $weatherTestNow);
v115_check($forecast['temperature_change'] === ['max' => -2.1, 'min' => 1.8],
    'Weather computes location-local high and low changes across the year boundary');
v115_check(array_column($forecast['days'], 'date') === ['2026-01-01', '2026-01-02', '2026-01-03'],
    'Weather keeps three forecast days starting today');
$optionalCurrent = ['apparent_temperature', 'humidity', 'wind_speed', 'wind_direction',
    'wind_gusts', 'surface_pressure', 'precipitation', 'precipitation_interval_seconds', 'is_day'];
v115_check(array_intersect_key($forecast['current'], array_fill_keys($optionalCurrent, null))
    === array_fill_keys($optionalCurrent, null), 'Weather accepts legacy responses and keeps missing optional values null');

$extendedResponse = $weatherResponse;
$extendedResponse['current'] += [
    'apparent_temperature' => -2.34, 'relative_humidity_2m' => 62, 'wind_speed_10m' => 3.24,
    'wind_direction_10m' => 315, 'wind_gusts_10m' => 6.78, 'surface_pressure' => 1018.2,
    'precipitation' => 0.4, 'interval' => 900, 'is_day' => 1,
];
$extended = weather_forecast($weatherConfig, true, static fn(string $url): array =>
    ['ok' => true, 'body' => json_encode($extendedResponse, JSON_THROW_ON_ERROR)], $weatherTestNow);
v115_check(array_intersect_key($extended['current'], array_fill_keys($optionalCurrent, null)) === [
    'apparent_temperature' => -2.3, 'humidity' => 62.0, 'wind_speed' => 3.2, 'wind_direction' => 315.0,
    'wind_gusts' => 6.8, 'surface_pressure' => 1018.2, 'precipitation' => 0.4,
    'precipitation_interval_seconds' => 900, 'is_day' => true,
], 'Weather parses extended current conditions and accumulation interval');
v115_check($extended['current']['temperature'] === $forecast['current']['temperature']
    && $extended['current']['label'] === $forecast['current']['label']
    && $extended['current']['icon'] === $forecast['current']['icon']
    && $extended['days'] === $forecast['days']
    && $extended['temperature_change'] === $forecast['temperature_change'],
    'Weather preserves existing current and daily fields');

$zeroResponse = $extendedResponse;
$zeroResponse['current'] = array_replace($zeroResponse['current'], [
    'relative_humidity_2m' => 0, 'wind_speed_10m' => 0, 'wind_direction_10m' => 0,
    'wind_gusts_10m' => 0, 'precipitation' => 0, 'is_day' => 0,
]);
$zero = weather_parse_forecast(json_encode($zeroResponse, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check($zero['current']['humidity'] === 0.0 && $zero['current']['wind_speed'] === 0.0
    && $zero['current']['wind_direction'] === 0.0 && $zero['current']['wind_gusts'] === 0.0
    && $zero['current']['precipitation'] === 0.0 && $zero['current']['is_day'] === false,
    'Weather distinguishes valid zero and night from unknown');

$invalidResponse = $extendedResponse;
$invalidResponse['current'] = array_replace($invalidResponse['current'], [
    'apparent_temperature' => '1e999', 'relative_humidity_2m' => 101, 'wind_speed_10m' => -1,
    'wind_direction_10m' => 361, 'wind_gusts_10m' => [], 'surface_pressure' => 0,
    'precipitation' => -0.1, 'interval' => -900, 'is_day' => 0.5,
]);
$invalid = weather_parse_forecast(json_encode($invalidResponse, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check(is_array($invalid) && array_intersect_key($invalid['current'], array_fill_keys($optionalCurrent, null))
    === array_fill_keys($optionalCurrent, null), 'Weather ignores invalid optional fields without losing the forecast');
$invalidResponse['current']['is_day'] = true;
$invalid = weather_parse_forecast(json_encode($invalidResponse, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check($invalid['current']['is_day'] === null, 'Weather rejects nonnumeric day/night flag');
v115_check(weather_parse_forecast('{bad', $weatherConfig) === null, 'Weather rejects invalid JSON');
$cached = weather_forecast($weatherConfig, false, static function (string $url): array {
    throw new RuntimeException('Fresh cache must avoid a network request');
}, $weatherTestNow);
v115_check(($cached['current']['is_day'] ?? null) === true
    && ($cached['current']['wind_speed'] ?? null) === 3.2
    && ($cached['current']['precipitation_interval_seconds'] ?? null) === 900,
    'Weather extended current conditions survive cache round-trip');

v115_check($forecast['hourly'] === [], 'Weather accepts legacy API payload without hourly section');
$hourlyResponse = $extendedResponse;
$hourlyResponse['current']['time'] = '2026-01-01T23:30';
$hourlyResponse['hourly'] = [];
$hourStart = new DateTimeImmutable('2025-12-31 23:00', new DateTimeZone('Asia/Tokyo'));
for ($i = 0; $i < 80; $i++) {
    $hourlyResponse['hourly']['time'][] = $hourStart->modify("+$i hours")->format('Y-m-d\TH:i');
    foreach (['temperature_2m'=>4.2, 'weather_code'=>0, 'precipitation_probability'=>0,
        'precipitation'=>0, 'rain'=>0, 'showers'=>0, 'snowfall'=>0, 'wind_speed_10m'=>0,
        'uv_index'=>0, 'is_day'=>0] as $field => $value) {
        $hourlyResponse['hourly'][$field][] = $value;
    }
}
$hourlyResponse['hourly']['weather_code'][26] = 73;
$hourlyResponse['hourly']['precipitation_probability'][26] = 80;
$hourlyResponse['hourly']['precipitation'][26] = 2.1;
$hourlyResponse['hourly']['rain'][26] = 0.2;
$hourlyResponse['hourly']['showers'][26] = 0.1;
$hourlyResponse['hourly']['snowfall'][26] = 1.2;
$hourlyResponse['hourly']['wind_speed_10m'][26] = 3.25;
$hourlyResponse['hourly']['uv_index'][26] = 2.6;
$hourlyResponse['hourly']['is_day'][26] = 1;
$hourlyResponse['hourly']['temperature_2m'][27] = '1e999';
$hourlyResponse['hourly']['weather_code'][27] = 1.5;
$hourlyResponse['hourly']['precipitation_probability'][27] = 101;
$hourlyResponse['hourly']['precipitation'][27] = -1;
$hourlyResponse['hourly']['is_day'][27] = true;
unset($hourlyResponse['hourly']['rain'][27]);
$hourlyForecast = weather_forecast($weatherConfig, true, static fn(string $url): array =>
    ['ok' => true, 'body' => json_encode($hourlyResponse, JSON_THROW_ON_ERROR)], $weatherTestNow);
$hours = $hourlyForecast['hourly'];
v115_check(count($hours) === 48 && $hours[0]['time'] === '2026-01-02T00:00'
    && $hours[47]['time'] === '2026-01-03T23:00'
    && $hourlyForecast['current']['time'] === '2026-01-01T23:30',
    'Weather hourly window is location-local, strictly future, and bounded to 48 hours');
v115_check($hours[0]['temperature'] === 4.2 && $hours[0]['weather_code'] === 0
    && $hours[0]['precipitation_probability'] === 0 && $hours[0]['precipitation'] === 0.0
    && $hours[0]['wind_speed'] === 0.0 && $hours[0]['uv_index'] === 0.0 && $hours[0]['is_day'] === false,
    'Weather hourly parser preserves valid zero and night');
v115_check($hours[1]['weather_code'] === 73 && $hours[1]['label'] === '雪'
    && $hours[1]['icon'] === 'fas fa-snowflake' && $hours[1]['precipitation_probability'] === 80
    && $hours[1]['precipitation'] === 2.1 && $hours[1]['rain'] === 0.2 && $hours[1]['showers'] === 0.1
    && $hours[1]['snowfall'] === 1.2 && $hours[1]['wind_speed'] === 3.3 && $hours[1]['uv_index'] === 2.6
    && $hours[1]['is_day'] === true, 'Weather parses hourly quantities with snow in cm');
v115_check($hours[2]['temperature'] === null && $hours[2]['weather_code'] === null
    && $hours[2]['label'] === null && $hours[2]['icon'] === null
    && $hours[2]['precipitation_probability'] === null && $hours[2]['precipitation'] === null
    && $hours[2]['rain'] === null && $hours[2]['is_day'] === null,
    'Weather hourly malformed and missing fields remain null and do not shift indices');
v115_check($hourlyForecast['days'] === $extended['days'] && $hourlyForecast['temperature_change'] === $extended['temperature_change'],
    'Weather hourly expansion preserves daily forecast and previous-day comparison');
$hourCache = weather_forecast($weatherConfig, false, static function (string $url): array {
    throw new RuntimeException('Hourly cache must avoid a network request');
}, $weatherTestNow);
v115_check($hourCache['hourly'] == $hours && $hourCache['current']['time'] === '2026-01-01T23:30',
    'Weather hourly cache round-trip');
$hourStale = weather_forecast($weatherConfig, true, static fn(string $url): array => ['ok' => false], $weatherTestNow);
v115_check($hourStale['stale'] === true && $hourStale['hourly'] == $hours,
    'Weather hourly data retains stale flag on fetch failure');
$invalidTime = $hourlyResponse;
$invalidTime['current']['time'] = '2026-01-01T25:00';
$noHours = weather_parse_forecast(json_encode($invalidTime, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check(is_array($noHours) && $noHours['hourly'] === [] && $noHours['current']['time'] === null,
    'Weather rejects malformed reference time without losing daily forecast');
$unordered = $extendedResponse;
$unordered['current']['time'] = '2026-01-01T00:00';
$unordered['hourly'] = [
    'time'=>['2026-01-01T03:00','2026-01-01T00:00','2026-01-01T01:00','2026-01-01T01:00',
        '2026-02-30T01:00','2026-01-01T01:30','2026-01-01T02:00','2026-01-03T01:00'],
    'temperature_2m'=>[3,0,1,9,8,7,2,6], 'rain'=>'invalid column',
];
$sorted = weather_parse_forecast(json_encode($unordered, JSON_THROW_ON_ERROR), $weatherConfig)['hourly'];
v115_check(array_column($sorted, 'time') === ['2026-01-01T01:00','2026-01-01T02:00','2026-01-01T03:00']
    && array_column($sorted, 'temperature') === [1.0,2.0,3.0]
    && array_column($sorted, 'rain') === [null,null,null],
    'Weather hourly parser sorts, deduplicates and excludes invalid or out-of-window times');
// D6 rain outlook: interval ending at midnight belongs to the previous day.
v115_check($hourlyForecast['rain_outlook']['as_of'] === '2026-01-01T23:30'
    && $hourlyForecast['rain_outlook']['today']['status'] === 'low'
    && $hourlyForecast['rain_outlook']['today']['umbrella_recommended'] === false
    && $hourlyForecast['rain_outlook']['tomorrow']['status'] === 'mixed_expected'
    && $hourlyForecast['rain_outlook']['tomorrow']['start_from'] === '2026-01-02T00:00'
    && $hourlyForecast['rain_outlook']['tomorrow']['start_until'] === '2026-01-02T01:00'
    && $hourlyForecast['rain_outlook']['tomorrow']['umbrella_advice'] === 'strongly_recommended',
    'Weather rain outlook separates today and tomorrow and identifies mixed precipitation');
v115_check($hourCache['rain_outlook'] === $hourlyForecast['rain_outlook']
    && $hourStale['rain_outlook'] === $hourlyForecast['rain_outlook'] && $hourStale['stale'] === true,
    'Weather rain outlook survives cache and retains original reference on stale fallback');
v115_check($forecast['rain_outlook']['today']['status'] === 'unknown'
    && $forecast['rain_outlook']['today']['umbrella_recommended'] === null
    && $noHours['rain_outlook'] === null, 'Weather rain outlook unknown without hourly data or valid reference');
$rainReference = new DateTimeImmutable('2026-12-31 22:30', new DateTimeZone('Asia/Tokyo'));
$drySlot = ['weather_code'=>0,'precipitation_probability'=>10,'precipitation'=>0.0,'rain'=>0.0,'showers'=>0.0,'snowfall'=>0.0];
$rainSlots = [];
for ($i = 0; $i < 26; $i++) {
    $rainSlots[] = ['time'=>(new DateTimeImmutable('2026-12-31 23:00', $rainReference->getTimezone()))->modify("+$i hours")->format('Y-m-d\TH:i')] + $drySlot;
}
$dryOutlook = weather_rain_outlook($rainSlots, $rainReference);
v115_check($dryOutlook['today']['coverage_complete'] && $dryOutlook['tomorrow']['coverage_complete']
    && $dryOutlook['today']['umbrella_advice'] === 'not_needed'
    && $dryOutlook['tomorrow']['date'] === '2027-01-01', 'Weather complete dry coverage across year boundary');
foreach ([29=>'not_needed',30=>'consider',49=>'consider',50=>'recommended',69=>'recommended',70=>'strongly_recommended'] as $probability=>$advice) {
    $slots = $rainSlots;
    $slots[1]['precipitation_probability'] = $probability;
    $result = weather_rain_outlook($slots, $rainReference)['today'];
    v115_check($result['umbrella_advice'] === $advice && $result['start_from'] === null
        && $result['start_until'] === null, 'Weather probability boundary '.$probability.' does not invent onset');
}
$slots = $rainSlots;
$slots[1] = array_replace($slots[1], ['rain'=>0.1,'precipitation'=>0.1,'weather_code'=>61]);
$result = weather_rain_outlook($slots, $rainReference);
v115_check($result['today']['status'] === 'rain_expected' && $result['today']['start_from'] === '2026-12-31T23:00'
    && $result['today']['start_until'] === '2027-01-01T00:00' && $result['today']['umbrella_recommended'] === true
    && $result['tomorrow']['status'] === 'low', 'Weather midnight accumulation belongs to the previous day');
$slots[0] = array_replace($slots[0], ['showers'=>0.2,'precipitation'=>0.2,'weather_code'=>80]);
$result = weather_rain_outlook($slots, $rainReference)['today'];
v115_check($result['start_from'] === '2026-12-31T22:00' && $result['start_interval_in_progress'] === true,
    'Weather marks partially elapsed onset interval without inventing a future minute');
$slots = $rainSlots;
$slots[2] = array_replace($slots[2], ['snowfall'=>1.2,'precipitation'=>1.0,'weather_code'=>73,'precipitation_probability'=>90]);
$result = weather_rain_outlook($slots, $rainReference)['tomorrow'];
v115_check($result['status'] === 'snow_expected' && $result['start_from'] === null
    && $result['umbrella_recommended'] === null, 'Weather snow alone is not rain onset or umbrella advice');
$slots[2] = array_replace($slots[2], ['snowfall'=>null,'weather_code'=>null,'precipitation_probability'=>null]);
$result = weather_rain_outlook($slots, $rainReference)['tomorrow'];
v115_check($result['status'] === 'precipitation_expected' && $result['start_from'] === null
    && $result['umbrella_recommended'] === true, 'Weather unclassified precipitation is not asserted to be rain');
$slots = $rainSlots;
unset($slots[3]);
$result = weather_rain_outlook($slots, $rainReference)['tomorrow'];
v115_check(!$result['coverage_complete'] && $result['status'] === 'unknown'
    && $result['umbrella_recommended'] === null, 'Weather missing interval cannot imply umbrella unnecessary');
$slots = $rainSlots;
$slots[2] = array_replace($slots[2], ['rain'=>null,'showers'=>null,'precipitation'=>0.2,'weather_code'=>61]);
$result = weather_rain_outlook($slots, $rainReference)['tomorrow'];
v115_check($result['status'] === 'rain_expected' && $result['start_from'] === '2027-01-01T00:00',
    'Weather explicit rain code with measurable total can resolve missing components');
// D8-A daily fields: optional, aligned to the original date index.
$dailyKeys = array_fill_keys(['precipitation_sum','uv_index_max','uv_label','wind_speed_max','wind_gusts_max'], null);
v115_check(array_intersect_key($forecast['days'][0], $dailyKeys) === $dailyKeys,
    'Weather legacy API response keeps optional daily fields null');
$dailyResponse = $hourlyResponse;
$dailyResponse['daily'] += [
    'precipitation_sum'=>[99, 12.34, 0, -1],
    'uv_index_max'=>[99, 5.9, 0, '1e999'],
    'wind_speed_10m_max'=>[99, 4.26, 0, 201],
    'wind_gusts_10m_max'=>[99, 8.56, 0],
];
$dailyExtended = weather_forecast($weatherConfig, true, static fn(string $url): array =>
    ['ok'=>true, 'body'=>json_encode($dailyResponse, JSON_THROW_ON_ERROR)], $weatherTestNow);
v115_check(array_intersect_key($dailyExtended['days'][0], $dailyKeys) === [
    'precipitation_sum'=>12.3,'uv_index_max'=>5.9,'uv_label'=>'中程度','wind_speed_max'=>4.3,'wind_gusts_max'=>8.6,
], 'Weather daily values keep date index after yesterday exclusion and normalize units');
v115_check(array_intersect_key($dailyExtended['days'][1], $dailyKeys) === [
    'precipitation_sum'=>0.0,'uv_index_max'=>0.0,'uv_label'=>'弱い','wind_speed_max'=>0.0,'wind_gusts_max'=>0.0,
], 'Weather daily zero is valid, including UV zero');
v115_check(array_intersect_key($dailyExtended['days'][2], $dailyKeys) === $dailyKeys,
    'Weather daily invalid and missing optional values remain null');
v115_check($dailyExtended['hourly'] === $hourlyForecast['hourly']
    && $dailyExtended['rain_outlook'] === $hourlyForecast['rain_outlook']
    && $dailyExtended['temperature_change'] === $hourlyForecast['temperature_change']
    && array_map(static fn(array $day): array => array_diff_key($day, $dailyKeys), $dailyExtended['days'])
        === array_map(static fn(array $day): array => array_diff_key($day, $dailyKeys), $hourlyForecast['days']),
    'Weather daily expansion preserves prior current, hourly, rain outlook and daily contracts');
foreach ([0.0,2.9,3.0,5.9,6.0,7.9,8.0,10.9,11.0,20.0] as $uv) {
    v115_check(weather_daily_uv_label($uv) === air_quality_uv_label($uv),
        'Weather daily UV category matches Air Quality at '.$uv);
}
v115_check(weather_daily_uv_label(null) === null, 'Weather missing daily UV has no label');
$malformedDaily = $dailyResponse;
$malformedDaily['daily']['precipitation_sum'] = 'invalid column';
$malformedDaily['daily']['uv_index_max'] = [null, [], -1, null];
$malformedDaily['daily']['wind_speed_10m_max'] = null;
$malformedDaily['daily']['wind_gusts_10m_max'] = true;
$malformedForecast = weather_parse_forecast(json_encode($malformedDaily, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check(is_array($malformedForecast) && count($malformedForecast['days']) === 3
    && array_intersect_key($malformedForecast['days'][0], $dailyKeys) === $dailyKeys,
    'Weather malformed optional daily columns cannot invalidate existing forecast');
foreach ([3,5,7] as $count) {
    $daysResponse = $weatherResponse;
    $daysResponse['daily'] = [];
    $first = new DateTimeImmutable('2025-12-31', new DateTimeZone('Asia/Tokyo'));
    for ($i = 0; $i <= 7; $i++) {
        $daysResponse['daily']['time'][] = $first->modify("+$i days")->format('Y-m-d');
        foreach (['weather_code'=>0,'temperature_2m_max'=>12,'temperature_2m_min'=>4,
            'precipitation_probability_max'=>10,'precipitation_sum'=>$i,'uv_index_max'=>3,
            'wind_speed_10m_max'=>5,'wind_gusts_10m_max'=>9] as $field=>$value) {
            $daysResponse['daily'][$field][] = $value;
        }
    }
    $parsed = weather_parse_forecast(json_encode($daysResponse, JSON_THROW_ON_ERROR),
        array_replace($weatherConfig, ['forecast_days'=>$count]));
    v115_check(count($parsed['days']) === $count && $parsed['days'][0]['precipitation_sum'] === 1.0
        && $parsed['days'][$count-1]['precipitation_sum'] === (float) $count,
        'Weather preserves configured daily forecast length '.$count);
}
$dailyCache = weather_forecast($weatherConfig, false, static function (string $url): array {
    throw new RuntimeException('Extended daily fresh cache must avoid network');
}, $weatherTestNow);
$dailyStale = weather_forecast($weatherConfig, true, static fn(string $url): array => ['ok'=>false], $weatherTestNow);
v115_check($dailyCache['days'] == $dailyExtended['days'] && $dailyStale['days'] == $dailyExtended['days']
    && $dailyStale['stale'] === true, 'Weather extended daily cache round-trip and stale fallback');

// D13-A: date context is computed on read; a date change triggers one normal
// fetch even within TTL. The raw cache and original time-series remain intact.
v115_check($dailyCache['forecast_context'] === [
    'local_date'=>'2026-01-01','reference_date'=>'2026-01-01',
    'reference_source'=>'current_time','date_status'=>'same_day',
] && $dailyCache['stale'] === false, 'Weather fresh same-day context');
$midnight = new DateTimeImmutable('2026-01-01T15:00:00Z'); // Jan 2 in Tokyo
$path = weather_cache_path($weatherConfig);
$beforeMidnight = file_get_contents($path);
$calls = 0;
$rolled = weather_forecast($weatherConfig, false, static function (string $url) use (&$calls): array {
    $calls++;
    return ['ok'=>false];
}, $midnight);
v115_check($calls === 1 && $rolled['stale'] === true
    && $rolled['forecast_context']['local_date'] === '2026-01-02'
    && $rolled['forecast_context']['reference_date'] === '2026-01-01'
    && $rolled['forecast_context']['date_status'] === 'past_date'
    && $rolled['rain_outlook'] === $dailyExtended['rain_outlook']
    && $rolled['days'] == $dailyExtended['days']
    && $rolled['hourly'] == $dailyExtended['hourly']
    && file_get_contents($path) === $beforeMidnight,
    'Weather local midnight bypasses fresh TTL, retains dated stale snapshot without rewriting cache');
$nextResponse = $dailyResponse;
$nextResponse['current']['time'] = '2026-01-02T00:00';
$newDay = weather_forecast($weatherConfig, false, static function (string $url) use (&$calls, $nextResponse): array {
    $calls++;
    return ['ok'=>true,'body'=>json_encode($nextResponse, JSON_THROW_ON_ERROR)];
}, $midnight);
v115_check($calls === 2 && !$newDay['stale'] && $newDay['forecast_context']['date_status'] === 'same_day'
    && $newDay['days'][0]['date'] === '2026-01-02' && $newDay['rain_outlook']['today']['date'] === '2026-01-02',
    'Weather successful date rollover retrieves new dated forecast');
v115_check(!array_key_exists('forecast_context', weather_cache_read($weatherConfig) ?? []),
    'Weather response context does not enter shared cache');
// D13-B: voice is a derived, versioned, text-only response, not stored in cache.
$voice = $dailyCache['voice'];
v115_check($voice['schema'] === 1 && $voice['type'] === 'weather' && $voice['language'] === 'ja-JP'
    && $voice['current']['temperature_c'] === 4.2 && $voice['current']['as_of'] === '2026-01-01T23:30'
    && $voice['today']['date'] === '2026-01-01' && $voice['tomorrow']['date'] === '2026-01-02'
    && $voice['today']['rain']['umbrella_advice'] === 'not_needed'
    && $voice['tomorrow']['rain']['status'] === 'mixed_expected'
    && $voice['tomorrow']['rain']['start_from'] === '2026-01-02T00:00'
    && $voice['tomorrow']['rain']['umbrella_advice'] === 'strongly_recommended'
    && str_contains($voice['speech_text'], '2026年1月2日')
    && str_contains($voice['speech_text'], '傘の携帯を強くおすすめします'),
    'Weather voice structured current, absolute day, rain onset and umbrella advice');
v115_check($voice['tomorrow']['precipitation_probability_percent'] === 0.0
    && str_contains($voice['speech_text'], '降水確率は0パーセント'),
    'Weather voice preserves valid zero');
v115_check($rolled['voice']['stale'] && $rolled['voice']['today']['date'] === '2026-01-02'
    && $rolled['voice']['today']['rain']['umbrella_advice'] === 'unknown'
    && $rolled['voice']['today']['rain']['start_from'] === null
    && str_contains($rolled['voice']['speech_text'], '最新情報ではありません')
    && !str_contains($rolled['voice']['speech_text'], '傘は原則不要'),
    'Weather voice stale rollover never relabels yesterday or asserts old umbrella advice');
v115_check($hourStale['voice']['stale'] && $hourStale['voice']['today']['rain']['umbrella_advice'] === 'unknown',
    'Weather voice suppresses stale same-day umbrella advice');
$missingVoice = $dailyExtended;
$missingVoice['current'] = ['time'=>'2026-01-01T23:30','temperature'=>'1e999','weather_code'=>null,'label'=>'<speak>unsafe</speak>'];
$missingVoice['days'] = [['date'=>'2026-01-01','weather_code'=>0,'temperature_max'=>0,'temperature_min'=>null,'precipitation_probability'=>null]];
$missingVoice['rain_outlook']['today']['coverage_complete'] = false;
$missing = weather_forecast_response($missingVoice, $weatherConfig, $weatherTestNow)['voice'];
v115_check($missing['current']['temperature_c'] === null && $missing['current']['condition'] === null
    && $missing['today']['temperature_max_c'] === 0.0 && $missing['today']['temperature_min_c'] === null
    && $missing['today']['rain']['status'] === 'unknown' && $missing['today']['rain']['umbrella_advice'] === 'unknown'
    && $missing['tomorrow']['condition'] === null
    && str_contains($missing['speech_text'], '気温は不明') && !str_contains($missing['speech_text'], '<speak>'),
    'Weather voice missing/invalid values, incomplete rain coverage and untrusted labels');
$disabled = array_replace($weatherConfig, ['display'=>array_fill_keys(array_keys(weather_widget_display_defaults()), false)]);
v115_check(weather_forecast_response($dailyExtended, $disabled, $weatherTestNow)['voice'] === $dailyExtended['voice'],
    'Weather voice is independent of display switches');
v115_check(!array_key_exists('voice', weather_cache_read($weatherConfig) ?? []),
    'Weather voice response never persists in shared cache');
// D14-A: Santiago skips local midnight at the DST start. A valid date
// must not be rejected just because 00:00 is not a valid observation time.
$santiago = new DateTimeZone('America/Santiago');
$dstReference = new DateTimeImmutable('2026-09-06 01:00', $santiago);
$dstConfig = array_replace($weatherConfig, ['timezone'=>'America/Santiago']);
v115_check(weather_local_time('2026-09-06T00:00', $santiago) === null
    && weather_local_day('2026-09-06', $santiago)?->format('Y-m-d H:i') === '2026-09-06 01:00'
    && weather_local_day('2026-02-30', $santiago) === null,
    'Weather calendar day accepts skipped DST midnight but observation timestamps remain strict');
$dstHours = [];
for ($i = 1; $i <= 47; $i++) {
    $dstHours[] = ['time'=>$dstReference->setTimestamp($dstReference->getTimestamp() + $i * 3600)->format('Y-m-d\TH:i')] + $drySlot;
}
$dstHours[23] = array_replace($dstHours[23], ['rain'=>0.2,'precipitation'=>0.2,'weather_code'=>61]);
$dstOutlook = weather_rain_outlook($dstHours, $dstReference);
v115_check($dstOutlook['today']['date'] === '2026-09-06' && $dstOutlook['today']['coverage_complete']
    && $dstOutlook['today']['umbrella_advice'] === 'not_needed'
    && $dstOutlook['tomorrow']['coverage_complete']
    && $dstOutlook['tomorrow']['start_from'] === '2026-09-07T00:00'
    && $dstOutlook['tomorrow']['start_until'] === '2026-09-07T01:00',
    'Weather DST midnight uses actual calendar boundaries without shifting tomorrow by one hour');
$dstForecast = [
    'current'=>['time'=>'2026-09-06T01:00','temperature'=>4.2,'weather_code'=>0],
    'days'=>[
        ['date'=>'2026-09-06','weather_code'=>0,'temperature_max'=>10,'temperature_min'=>0,'precipitation_probability'=>0],
        ['date'=>'2026-09-07','weather_code'=>61,'temperature_max'=>11,'temperature_min'=>1,'precipitation_probability'=>50],
    ],
    'rain_outlook'=>$dstOutlook,'stale'=>false,
];
$dstResult = weather_forecast_response($dstForecast, $dstConfig, $dstReference);
v115_check($dstResult['voice']['today']['date'] === '2026-09-06'
    && $dstResult['voice']['tomorrow']['date'] === '2026-09-07'
    && $dstResult['voice']['tomorrow']['rain']['start_from'] === '2026-09-07T00:00'
    && $dstResult['voice']['tomorrow']['rain']['umbrella_advice'] === 'recommended',
    'Weather DST voice response preserves valid tomorrow midnight rain onset');
unset($dstForecast['current']['time'], $dstForecast['rain_outlook']);
$dstLegacy = weather_forecast_response($dstForecast, $dstConfig, $dstReference);
v115_check($dstLegacy['forecast_context']['reference_source'] === 'first_forecast_day'
    && $dstLegacy['forecast_context']['date_status'] === 'same_day'
    && !$dstLegacy['stale'] && $dstLegacy['voice']['current']['as_of'] === null
    && $dstLegacy['voice']['today']['rain']['umbrella_advice'] === 'unknown',
    'Weather DST legacy cache retains valid day without inventing time');
$future = weather_forecast_context($dailyExtended, $weatherConfig, new DateTimeImmutable('2025-12-31T12:00:00Z'));
v115_check($future['stale'] && $future['forecast_context']['date_status'] === 'future_date',
    'Weather future reference cannot be labeled fresh');
$unknown = weather_forecast_context(['current'=>['time'=>'invalid'],'days'=>[['date'=>'2026-02-30']]], $weatherConfig, $midnight);
v115_check($unknown['stale'] && $unknown['forecast_context']['reference_date'] === null
    && $unknown['forecast_context']['date_status'] === 'unknown', 'Weather unknown date is not invented');
$cacheEnvelope = json_decode((string) file_get_contents($path), true, 32, JSON_THROW_ON_ERROR);
$cacheEnvelope['cached_at'] = time() - APP_WEATHER_CACHE_TTL_SECONDS - 1;
file_put_contents($path, json_encode($cacheEnvelope, JSON_THROW_ON_ERROR));
v115_check(weather_cache_read($weatherConfig) === null && weather_cache_read($weatherConfig, true) !== null,
    'Weather fresh TTL and stale fallback remain unchanged');
$cacheEnvelope['cached_at'] = time() - 86401;
file_put_contents($path, json_encode($cacheEnvelope, JSON_THROW_ON_ERROR));
v115_check(weather_cache_read($weatherConfig, true) === null, 'Weather rejects cache older than 24 hours');
$cacheEnvelope['cached_at'] = time() + 3600;
file_put_contents($path, json_encode($cacheEnvelope, JSON_THROW_ON_ERROR));
v115_check(weather_cache_read($weatherConfig, true) === null, 'Weather rejects future cache creation time');
file_put_contents($path, '{bad');
v115_check(weather_cache_read($weatherConfig, true) === null, 'Weather rejects corrupt cache JSON');
file_put_contents($path, str_repeat('x', 131073));
v115_check(weather_cache_read($weatherConfig, true) === null, 'Weather rejects oversized cache');
// D14-B: malformed mandatory fields must not produce INF or fabricated
// zero weather codes, and missing optional probability is not a dry forecast.
foreach (['temperature_2m'=>'1e999','weather_code'=>1.5] as $field=>$badValue) {
    $badResponse = $dailyResponse;
    $badResponse['current'][$field] = $badValue;
    v115_check(weather_parse_forecast(json_encode($badResponse, JSON_THROW_ON_ERROR), $weatherConfig) === null,
        'Weather rejects malformed required current '.$field);
}
$badDaily = $dailyResponse;
$badDaily['daily']['time'][1] = '2026-02-30';
$badDaily['daily']['temperature_2m_max'][2] = '1e999';
$badDaily['daily']['precipitation_probability_max'][3] = 101;
$cleanDaily = weather_parse_forecast(json_encode($badDaily, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check(count($cleanDaily['days']) === 1 && $cleanDaily['days'][0]['date'] === '2026-01-03'
    && $cleanDaily['days'][0]['precipitation_probability'] === null
    && json_encode($cleanDaily) !== false, 'Weather skips malformed required daily values and preserves unknown probability');
$weatherResponse['daily']['temperature_2m_min'][0] = null;
$forecast = weather_parse_forecast(json_encode($weatherResponse, JSON_THROW_ON_ERROR), $weatherConfig);
v115_check(is_array($forecast) && $forecast['temperature_change'] === null && count($forecast['days']) === 3,
    'Weather retains forecast when yesterday is missing temperatures');

v115_check(air_quality_aqi_label(0)==='良好' && air_quality_aqi_label(50)==='良好', 'US AQI good boundary');
v115_check(air_quality_aqi_label(51)==='普通' && air_quality_aqi_label(100)==='普通', 'US AQI moderate boundary');
v115_check(air_quality_aqi_label(101)==='敏感な人は注意' && air_quality_aqi_label(150)==='敏感な人は注意', 'US AQI sensitive boundary');
v115_check(air_quality_aqi_label(151)==='健康に悪い' && air_quality_aqi_label(200)==='健康に悪い', 'US AQI unhealthy boundary');
v115_check(air_quality_aqi_label(201)==='非常に悪い' && air_quality_aqi_label(300)==='非常に悪い', 'US AQI very unhealthy boundary');
v115_check(air_quality_aqi_label(301)==='危険', 'US AQI hazardous boundary');
v115_check(air_quality_uv_label(2.9)==='弱い' && air_quality_uv_label(3.0)==='中程度', 'UV low/moderate boundary');
v115_check(air_quality_uv_label(6.0)==='強い' && air_quality_uv_label(8.0)==='非常に強い' && air_quality_uv_label(11.0)==='極端に強い', 'UV high boundaries');

$airBody = json_encode(['current'=>['time'=>'2026-08-16T00:00','us_aqi'=>42,'pm2_5'=>8.04,'pm10'=>15.06,'uv_index'=>7.0]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$airParsed = air_quality_parse_current((string) $airBody, $airConfig);
v115_check(is_array($airParsed) && $airParsed['us_aqi']===42 && $airParsed['pm2_5']===8.0 && $airParsed['pm10']===15.1 && $airParsed['uv_label']==='強い', 'Air Quality current parser');
v115_check(air_quality_parse_current('{bad', $airConfig) === null, 'Air Quality invalid JSON rejected');

$tz = new DateTimeZone('Asia/Tokyo');
$sunCurrent = sun_moon_current($sunConfig, (new DateTimeImmutable('2026-08-15 12:00:00', $tz))->getTimestamp());
v115_check(is_string($sunCurrent['sunrise'] ?? null) && is_string($sunCurrent['sunset'] ?? null), 'Sun Moon sunrise and sunset calculate');
v115_check(isset($sunCurrent['moon']['age_days']) && is_numeric($sunCurrent['moon']['age_days']), 'Sun Moon moon age calculates');
v115_check(isset($sunCurrent['moon']['next_full_moon_at']) && is_string($sunCurrent['moon']['next_full_moon_at']), 'Sun Moon next full moon calculates');

v115_check(earthquake_normalize_intensity('5-') === '震度5弱' && earthquake_normalize_intensity('6+') === '震度6強', 'Earthquake intensity normalization');
v115_check(earthquake_validate_jma_detail_url('https://www.data.jma.go.jp/developer/xml/data/20260815000000_0_VXSE53_000000.xml') !== null, 'Earthquake accepts official JMA detail URL');
v115_check(earthquake_validate_jma_detail_url('https://example.com/developer/xml/data/a.xml') === null, 'Earthquake rejects foreign host');
v115_check(earthquake_xml_is_safe('<Report><Head><Title>test</Title></Head></Report>'), 'Earthquake accepts safe XML');
v115_check(!earthquake_xml_is_safe('<!DOCTYPE x [<!ENTITY y SYSTEM "file:///etc/passwd">]><x>&y;</x>'), 'Earthquake rejects DTD/ENTITY XML');

@mkdir(APP_WEATHER_CACHE_DIR, 0750, true);
$weatherPayload = ['location_name'=>'広島市','timezone'=>'Asia/Tokyo','current'=>['temperature'=>30.1,'weather_code'=>1,'label'=>'晴れ','icon'=>'fas fa-sun'],'days'=>[['date'=>'2026-08-15','weather_code'=>1,'label'=>'晴れ','icon'=>'fas fa-sun','temperature_max'=>34.0,'temperature_min'=>25.0,'precipitation_probability'=>10]],'updated_at'=>'2026-08-15T14:30:00Z','stale'=>false];
weather_cache_write($weatherConfig, $weatherPayload);
v115_check((weather_cache_read($weatherConfig, false)['current']['temperature'] ?? null) === 30.1, 'Weather shared cache remains readable');
$legacyCached = weather_forecast($weatherConfig, false, static function (string $url): array {
    throw new RuntimeException('Legacy fresh cache must remain usable');
}, new DateTimeImmutable('2026-08-15T14:45:00Z'));
v115_check($legacyCached['current']['temperature'] === 30.1 && !isset($legacyCached['current']['humidity'])
    && !isset($legacyCached['hourly']) && !isset($legacyCached['rain_outlook'])
    && !array_key_exists('uv_index_max', $legacyCached['days'][0])
    && $legacyCached['forecast_context']['reference_source'] === 'first_forecast_day'
    && $legacyCached['forecast_context']['date_status'] === 'same_day',
    'Weather reads a legacy fresh cache without fabricating new values');
$legacyVoice = $legacyCached['voice'];
v115_check($legacyVoice['current']['as_of'] === null && $legacyVoice['current']['temperature_c'] === 30.1
    && $legacyVoice['tomorrow']['condition'] === null && $legacyVoice['today']['rain']['umbrella_advice'] === 'unknown'
    && str_contains($legacyVoice['speech_text'], '取得時点の天気は'),
    'Weather voice legacy cache does not invent observation time or missing forecast');
$legacyStale = weather_forecast($weatherConfig, true, static fn(string $url): array => ['ok' => false]);
v115_check($legacyStale['stale'] === true && $legacyStale['current']['temperature'] === 30.1
    && !isset($legacyStale['current']['precipitation']), 'Weather preserves legacy cache fallback on fetch failure');
// Exercise the actual API dispatcher, including authorization before any
// cache/network access. Use a current dated cache so the success path is offline.
$apiDate = new DateTimeImmutable('now', new DateTimeZone('Asia/Tokyo'));
$apiPayload = $weatherPayload;
$apiPayload['current']['time'] = $apiDate->format('Y-m-d\TH:i');
$apiPayload['days'][0]['date'] = $apiDate->format('Y-m-d');
weather_cache_write($weatherConfig, $apiPayload);
$readsBefore = count($pdo->statements);
$ownerResult = api_dispatch('weather.forecast', 7, ['widget_id'=>'8','force'=>'0']);
$ownedRead = end($pdo->statements);
v115_check($ownerResult['status'] === 200 && $ownerResult['body']['data']['forecast']['voice']['schema'] === 1
    && $ownerResult['body']['data']['forecast']['current']['temperature'] === 30.1
    && count($pdo->statements) === $readsBefore + 1 && $GLOBALS['v115_outbound_calls'] === 0
    && $ownedRead->params === [':widget_id'=>8,':owner'=>7,':type'=>'weather']
    && str_contains($ownedRead->sql, 'widget_owner = :owner AND widget_type = :type AND widget_flag = 0'),
    'Weather real API owner read returns existing forecast and voice with scoped SQL and no outbound call');
$apiSettings = $settingsInput + ['widget_id'=>'8','widget_location'=>'0','widget_style'=>'info','widget_width'=>'1','widget_height'=>'1'];
$deniedRead = api_dispatch('weather.forecast', 9, ['widget_id'=>'8','force'=>'1','owner'=>7]);
$deniedUpdate = api_dispatch('widget.weather.update', 9, $apiSettings + ['weather_show_hourly'=>'1']);
$deniedDelete = api_dispatch('widget.weather.delete', 9, ['widget_id'=>'8']);
v115_check($deniedRead['status'] === 404 && $deniedUpdate['status'] === 404 && $deniedDelete['status'] === 404
    && !isset($deniedRead['body']['data']) && $GLOBALS['v115_outbound_calls'] === 0,
    'Weather real API handlers reject other owner read, update and delete before network');
$beforeInvalid = count($pdo->statements);
v115_check(api_dispatch('weather.forecast', 0, ['widget_id'=>'8'])['status'] === 401
    && api_dispatch('weather.forecast', 7, ['widget_id'=>'0'])['status'] === 422
    && api_dispatch('weather.forecast', 7, ['widget_id'=>'8','force'=>['1']])['status'] === 422
    && api_dispatch('widget.weather.create', 7, $apiSettings + ['weather_show_hourly'=>'on'])['status'] === 422
    && count($pdo->statements) === $beforeInvalid && $GLOBALS['v115_outbound_calls'] === 0,
    'Weather dispatcher rejects unauthenticated and invalid requests before DB or outbound I/O');
$badUpdate = api_dispatch('widget.weather.update', 7, $apiSettings + ['weather_show_hourly'=>'on']);
v115_check($badUpdate['status'] === 422 && count($pdo->statements) === $beforeInvalid + 1
    && $GLOBALS['v115_outbound_calls'] === 0, 'Weather invalid display update stops after scoped read');
$goodUpdate = api_dispatch('widget.weather.update', 7, $apiSettings + ['weather_show_hourly'=>'1']);
$written = end($pdo->statements);
v115_check($goodUpdate['status'] === 200 && json_decode($written->params[':config'], true)['display']['hourly'] === true
    && $GLOBALS['v115_outbound_calls'] === 0, 'Weather valid settings update preserves no-geocode path');
$badCache = $apiPayload;
$badCache['days'] = [null];
weather_cache_write($weatherConfig, $badCache);
v115_check(weather_cache_read($weatherConfig, true) === null, 'Weather rejects structurally corrupt cache');
$failedRead = api_dispatch('weather.forecast', 7, ['widget_id'=>'8']);
v115_check($failedRead['status'] === 503 && $failedRead['body']['error']['code'] === 'weather_fetch_failed'
    && !isset($failedRead['body']['data']) && $GLOBALS['v115_outbound_calls'] === 1,
    'Weather malformed cache and failed fetch return existing 503 contract without forecast data');
$airPayload = ['location_name'=>'広島市','timezone'=>'Asia/Tokyo','observed_at'=>'2026-08-16T00:00','us_aqi'=>42,'aqi_label'=>'良好','pm2_5'=>8.0,'pm10'=>15.1,'uv_index'=>7.0,'uv_label'=>'強い','updated_at'=>'2026-08-15T15:00:00Z','stale'=>false];
air_quality_cache_write($airConfig, $airPayload);
v115_check((air_quality_cache_read($airConfig, false)['us_aqi'] ?? null) === 42, 'Air Quality shared cache remains readable');

v115_rrmdir($cacheRoot);
echo "SUMMARY PASS=$pass FAIL=$fail\n";
exit($fail === 0 ? 0 : 1);
