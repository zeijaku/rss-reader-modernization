<?php

declare(strict_types=1);

define('APP_HTTP_CONNECT_TIMEOUT_MS', 1500);
define('APP_HTTP_USER_AGENT', 'Traffic-Test/1.0');
require dirname(__DIR__) . '/app/traffic_fetch.php';

function traffic_http_check(bool $ok, string $name): void
{
    if (!$ok) {
        throw new RuntimeException('FAIL: ' . $name);
    }
    echo "PASS: $name\n";
}

$host = 'ajt-mobusta-gtfs.mcapps.jp';
$dns = [];
$calls = [];
$resolver = static function (string $hostname) use (&$dns): array {
    $dns[] = $hostname;
    return ['8.8.8.8', '2001:4860:4860::8888'];
};
$transport = static function (array $request) use (&$calls): array {
    $calls[] = $request;
    $zip = str_ends_with($request['url'], '.zip');
    return ['ok'=>true, 'status'=>200, 'body'=>$zip ? "PK\x03\x04fixture" : "\x0a\x03\x0a\x01x",
        'content_type'=>'application/octet-stream', 'etag'=>'"test"', 'last_modified'=>'Fri, 04 Dec 2026 10:00:00 GMT'];
};
foreach (['static'=>32, 'trip_updates'=>8, 'alerts'=>2] as $kind=>$limit) {
    $result = traffic_fetch_feed('hiroden', $kind, $resolver, $transport);
    $req = end($calls);
    traffic_http_check($result['ok'] && $req['url'] === traffic_provider_feed_url('hiroden', $kind)
        && $req['host'] === $host && $req['port'] === 443 && $req['ip'] === '8.8.8.8'
        && $req['max_bytes'] === $limit*1024*1024 && $req['connect_timeout_ms'] === 1500
        && $req['total_timeout_ms'] === 5000 && $req['user_agent'] === 'Traffic-Test/1.0'
        && $req['request_headers'] === [] && !isset($req['authorization_bearer'])
        && app_curl_request_target_valid($req) && $result['etag'] === '"test"', 'fixed endpoint, pin, policy and headers: ' . $kind);
}
traffic_http_check(count($dns) === 3 && count($calls) === 3 && array_unique($dns) === [$host], 'one resolution and one transport per fetch');
foreach ([['jr_west','static'], ['unknown','alerts'], ['https://localhost/','static'], ['hiroden','../alerts'], [[], 'static'], ['hiroden', []]] as [$provider,$kind]) {
    traffic_http_check(traffic_fetch_feed($provider,$kind,$resolver,$transport)['error_code'] === 'unsupported_feed', 'unregistered endpoint denied');
}
traffic_http_check(count($dns) === 3 && count($calls) === 3, 'unsupported endpoint never resolves or connects');
foreach ([['127.0.0.1'], ['169.254.169.254'], ['8.8.8.8','10.0.0.1'], ['::1'], ['::ffff:127.0.0.1'], []] as $ips) {
    $r = traffic_fetch_feed('hiroden','alerts',static fn($h) => $ips,$transport);
    traffic_http_check(!$r['ok'] && in_array($r['error_code'], ['dns_failed','non_public_address'],true), 'private/mixed/empty DNS rejected');
}
traffic_http_check(count($calls) === 3, 'blocked DNS never connects');
foreach ([301,302,303,307,308] as $status) {
    $n = 0;
    $r = traffic_fetch_feed('hiroden','alerts',$resolver,static function($req) use (&$n,$status) {
        $n++;
        return ['ok'=>true,'status'=>$status,'location'=>'https://127.0.0.1/secret','body'=>'secret'];
    });
    traffic_http_check(!$r['ok'] && $r['error_code'] === 'redirect_not_allowed' && $r['body'] === '' && $n === 1, 'redirect rejected without follow: ' . $status);
}
foreach ([
    ['ok'=>true,'status'=>429,'body'=>'secret','retry_after'=>'120'],
    ['ok'=>true,'status'=>503,'body'=>'secret'],
    ['ok'=>true,'status'=>206,'body'=>'partial'],
    ['ok'=>false,'status'=>0,'error_code'=>'timeout','body'=>'partial'],
    ['ok'=>false,'status'=>0,'error_code'=>'tls_error'],
    ['ok'=>false,'status'=>200,'error_code'=>'response_too_large'],
    ['ok'=>false,'status'=>0,'error_code'=>'secret diagnostic'],
    ['ok'=>true,'status'=>200,'body'=>''],
    ['ok'=>true,'status'=>200,'body'=>'<html>failure</html>'],
    ['ok'=>true,'status'=>200,'body'=>'{}','content_type'=>'application/json; charset=utf-8'],
    ['ok'=>true,'status'=>200,'body'=>str_repeat('x', 2*1024*1024+1)],
] as $i=>$response) {
    $r = traffic_fetch_feed('hiroden','alerts',$resolver,static fn($req) => $response);
    traffic_http_check(!$r['ok'] && $r['body'] === '' && !str_contains($r['error_code'],'secret'), 'fail closed without body: ' . $i);
    if ($i === 0) {
        traffic_http_check($r['retry_after'] === '120','bounded Retry-After retained');
    }
}
$r = traffic_fetch_feed('hiroden','static',$resolver,static fn($req) => ['ok'=>true,'status'=>200,'body'=>'not zip']);
traffic_http_check(!$r['ok'] && $r['error_code'] === 'invalid_body', 'static ZIP signature required');
$r = traffic_fetch_feed('hiroden','alerts',$resolver,static function($req) { throw new RuntimeException('secret'); });
traffic_http_check(!$r['ok'] && $r['error_code'] === 'transport_error', 'transport exception sanitized');
echo "PASS: Traffic fixed HTTPS transport policy\n";
