<?php
declare(strict_types=1);

// No real provider, DNS, credentials or production state.
$root = dirname(__DIR__);
putenv('APP_ENV=testing');
putenv('APP_HASH_KEY=' . str_repeat('a', 64));
require_once $root . '/app/common/common_conf.php';
require_once $root . '/app/validation.php';
require_once $root . '/app/http_fetch.php';
require_once $root . '/app/weather.php';
require_once $root . '/app/air_quality.php';
require_once $root . '/app/earthquake.php';
require_once $root . '/app/holiday.php';
require_once $root . '/app/x_widget.php';
require_once $root . '/app/calendar_ics.php';

function d6d_check(bool $ok, string $label): void {
    if (!$ok) throw new RuntimeException('FAIL: ' . $label);
    echo "PASS: {$label}\n";
}
$resolved = [];
$requests = [];
$resolver = static function (string $host) use (&$resolved): array {
    $resolved[] = $host;
    return ['93.184.216.34'];
};
$reset = static function () use (&$requests, &$resolved): void { $requests = []; $resolved = []; };
$mock = static function (int $status, string $body = '', string $location = '') use (&$requests): Closure {
    return static function (array $request) use (&$requests, $status, $body, $location): array {
        $requests[] = $request;
        d6d_check(app_curl_request_target_valid($request), 'D6-D adapter supplies matching pinned transport target');
        return ['ok'=>true,'status'=>$status,'body'=>$body,'location'=>$location,
            'error_code'=>'','error_message'=>''];
    };
};
$never = static function (): array { throw new LogicException('Unexpected network path'); };
foreach ([WEATHER_FORECAST_HOST, WEATHER_GEOCODING_HOST, AIR_QUALITY_HOST] as $host) {
    $reset();
    $url = 'https://' . $host . '/v1/fixture';
    $response = weather_safe_fetch($url, $host, $resolver, $mock(200, '{}'));
    d6d_check($response['ok'] && count($requests) === 1 && $requests[0]['max_bytes'] === 262144,
        'D6-D weather/geocoder/AQI bounded HTTPS response');
    $reset();
    $result = weather_safe_fetch($url, $host, $resolver, $mock(302, '', 'https://other.example.test/'));
    d6d_check(!$result['ok'] && count($requests) === 1 && count($resolved) === 1,
        'D6-D weather/geocoder/AQI cross-host redirect rejected before resolution');
    $reset();
    $result = weather_safe_fetch($url, $host, $resolver, $mock(302, '', 'http://' . $host . '/v1/fixture'));
    d6d_check(!$result['ok'] && count($requests) === 1 && count($resolved) === 1,
        'D6-D weather/geocoder/AQI downgrade rejected before DNS');
    $result = weather_safe_fetch($url, $host, static fn(): array => ['93.184.216.34','127.0.0.1'], $never);
    d6d_check(!$result['ok'], 'D6-D weather/geocoder/AQI mixed DNS rejected');
}
$reset();
$result = earthquake_safe_fetch(EARTHQUAKE_JMA_FEED_URL, $resolver, $mock(200, '<feed/>'));
d6d_check($result['ok'] && count($requests) === 1 && $requests[0]['max_bytes'] === 1048576,
    'D6-D JMA fixed feed accepted');
$result = earthquake_safe_fetch('https://' . EARTHQUAKE_JMA_HOST . '/other.xml', $never, $never);
d6d_check(!$result['ok'], 'D6-D JMA unrelated path rejected before DNS');
$reset();
$result = earthquake_safe_fetch(EARTHQUAKE_JMA_FEED_URL, $resolver, $mock(302,'','https://other.example.test/'));
d6d_check(!$result['ok'] && count($requests) === 1, 'D6-D JMA does not follow redirects');

$reset();
$result = japanese_holiday_safe_fetch('https://holidays.example.test/data.csv', $resolver, $mock(200,'date,name'));
d6d_check($result['ok'] && count($requests) === 1 && $requests[0]['max_bytes'] === APP_HOLIDAY_CSV_MAX_BYTES,
    'D6-D operator-configured HTTPS holiday source retained');
$result = japanese_holiday_safe_fetch('http://holidays.example.test/data.csv', $never, $never);
d6d_check(!$result['ok'] && $result['error_code'] === 'https_required', 'D6-D holiday plaintext refused before DNS');

$reset();
$ics = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";
$secret = 'opaque-calendar-test-token';
$url = 'https://calendar.example.test/private.ics?key=' . $secret;
$result = calendar_ics_fetch($url, $resolver, $mock(200,$ics));
d6d_check($result['ok'] && $requests[0]['url'] === $url && !isset($requests[0]['authorization_bearer']),
    'D6-D ICS query token preserved for its intended URL only');
$reset();
$result = calendar_ics_fetch($url, $resolver, $mock(302,'','http://other.example.test/'));
d6d_check(!$result['ok'] && $result['error_code'] === 'insecure_redirect'
    && count($requests) === 1 && count($resolved) === 1
    && !str_contains(json_encode($result, JSON_THROW_ON_ERROR), $secret),
    'D6-D ICS downgrade refused before DNS and no token in failure');
$reset();
$redirect = static function (array $request) use (&$requests, $ics): array {
    $requests[] = $request;
    return count($requests) === 1
        ? ['ok'=>true,'status'=>302,'location'=>'https://cdn.example.test/calendar.ics','body'=>'']
        : ['ok'=>true,'status'=>200,'body'=>$ics];
};
$result = calendar_ics_fetch($url, $resolver, $redirect);
d6d_check($result['ok'] && count($requests) === 2 && !str_contains($requests[1]['url'],$secret)
    && !isset($requests[1]['authorization_bearer']), 'D6-D ICS explicit HTTPS redirect does not implicitly forward query credentials');

$reset();
$token = 'fixture-bearer-not-a-real-credential';
$xurl = 'https://' . X_API_HOST . '/2/users/123/tweets';
$result = x_api_safe_fetch($xurl, $token, $resolver, $mock(302,'','https://other.example.test/'));
d6d_check(count($requests) === 1 && $requests[0]['authorization_bearer'] === $token && $result['status'] === 302,
    'D6-D X bearer sent only to fixed HTTPS host; no redirect followed');
$result = x_api_safe_fetch('https://other.example.test/', $token, $never, $never);
d6d_check(!$result['ok'], 'D6-D X rejects arbitrary destination before DNS');
$result = x_api_safe_fetch($xurl, "token\r\nsecret", $never, $never);
d6d_check(!$result['ok'], 'D6-D X rejects injected credential before DNS');
$result = x_api_safe_fetch($xurl, $token, $resolver,
    static fn(): array => ['ok'=>false,'error_code'=>'transport_error','error_message'=>$token]);
d6d_check(!$result['ok'] && !str_contains(json_encode($result, JSON_THROW_ON_ERROR), $token),
    'D6-D X transport failure does not disclose bearer');
