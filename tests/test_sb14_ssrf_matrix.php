<?php

declare(strict_types=1);

$root = dirname(__DIR__);
putenv('APP_ENV=testing');
putenv('APP_HASH_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');
putenv('APP_HTTP_MAX_REDIRECTS=3');
require $root . '/app/common/common_conf.php';
require $root . '/app/validation.php';
require $root . '/app/http_fetch.php';

$tests = 0;
$failures = [];
function sb14_ssrf_check(bool $condition, string $message): void
{
    global $tests, $failures;
    $tests++;
    echo ($condition ? 'PASS' : 'FAIL') . ': ' . $message . PHP_EOL;
    if (!$condition) {
        $failures[] = $message;
    }
}

foreach ([
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.31.255.255',
    '192.0.0.1',
    '192.0.2.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '239.255.255.255',
    '240.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '64:ff9b::1',
    '100::1',
    '2001:db8::1',
    '2002::1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
] as $ip) {
    sb14_ssrf_check(!app_is_public_ip($ip), "special/non-global address rejected: {$ip}");
}

foreach (['8.8.8.8', '1.1.1.1', '93.184.216.34', '2001:4860:4860::8888', '2606:4700:4700::1111'] as $ip) {
    sb14_ssrf_check(app_is_public_ip($ip), "representative globally-routable address accepted: {$ip}");
}

sb14_ssrf_check(app_ip_in_cidr('192.0.2.255', '192.0.2.0/24'), 'CIDR helper includes upper IPv4 boundary');
sb14_ssrf_check(!app_ip_in_cidr('192.0.3.0', '192.0.2.0/24'), 'CIDR helper excludes adjacent IPv4 network');
sb14_ssrf_check(app_ip_in_cidr('fdff:ffff::1', 'fc00::/7'), 'CIDR helper handles IPv6 ULA range');
sb14_ssrf_check(!app_ip_in_cidr('2001:4860::1', 'fc00::/7'), 'CIDR helper excludes public IPv6 from ULA');
sb14_ssrf_check(!app_ip_in_cidr('not-an-ip', '10.0.0.0/8'), 'CIDR helper rejects malformed IP');
sb14_ssrf_check(!app_ip_in_cidr('8.8.8.8', '10.0.0.0/999'), 'CIDR helper rejects invalid prefix length');

$publicResolver = static fn(string $host): array => ['93.184.216.34'];
$serverError = static fn(array $request): array => [
    'ok' => true,
    'status' => 500,
    'body' => 'internal error',
    'location' => null,
    'error_code' => '',
    'error_message' => '',
];
$result = app_safe_http_fetch('https://feed.example/error', $publicResolver, $serverError);
sb14_ssrf_check(($result['ok'] ?? true) === false && ($result['error_code'] ?? '') === 'http_status' && ($result['status'] ?? 0) === 500, 'HTTP 500 upstream response fails closed');

$privateRedirect = static fn(array $request): array => [
    'ok' => true,
    'status' => 302,
    'body' => '',
    'location' => 'http://169.254.169.254/latest/meta-data/',
    'error_code' => '',
    'error_message' => '',
];
$resolver = static function (string $host): array {
    return $host === 'feed.example' ? ['93.184.216.34'] : ['169.254.169.254'];
};
$result = app_safe_http_fetch('https://feed.example/start', $resolver, $privateRedirect);
sb14_ssrf_check(($result['ok'] ?? true) === false && ($result['error_code'] ?? '') === 'non_public_address', 'redirect to cloud metadata/link-local address is rejected before second fetch');

// Ambiguous numeric hosts must fail before DNS and transport.
foreach (['127.1', '2130706433', '0177.0.0.1', '0x7f000001', '0x7f.0.0.1'] as $host) {
    $never = static function (): array { throw new LogicException('Unexpected resolution or transport'); };
    $result = app_safe_http_fetch('http://' . $host . '/', $never, $never);
    sb14_ssrf_check(!$result['ok'] && $result['error_code'] === 'invalid_url', 'D6-D rejects ambiguous IP notation before DNS');
}
foreach (['::127.0.0.1', 'fec0::1', '3fff::1', '5f00::1'] as $ip) {
    sb14_ssrf_check(!app_is_public_ip($ip), 'D6-D IPv6 non-global/documentation address rejected');
}
$req = ['url'=>'https://feed.example/a', 'host'=>'feed.example', 'port'=>443, 'ip'=>'93.184.216.34'];
sb14_ssrf_check(app_curl_request_target_valid($req), 'D6-D HTTP transport accepts a matching public target');
foreach ([
    ['url'=>'https://other.example/a'], ['port'=>80], ['ip'=>'127.0.0.1'],
    ['url'=>'https://user:pass@feed.example/a'], ['url'=>'https://feed.example:444/a','port'=>444],
    ['authorization_bearer'=>'fixture-token'],
] as $delta) {
    sb14_ssrf_check(!app_curl_request_target_valid(array_replace($req, $delta)), 'D6-D final transport rejects mismatched target or unexpected bearer');
}
$xreq = ['url'=>'https://api.x.com/2/users/by/username/fixture','host'=>'api.x.com','port'=>443,'ip'=>'93.184.216.34','authorization_bearer'=>'fixture-token'];
sb14_ssrf_check(app_curl_request_target_valid($xreq), 'D6-D bearer allowed only for exact HTTPS X endpoint');
sb14_ssrf_check(!app_curl_request_target_valid(array_replace($xreq,['authorization_bearer'=>"token\r\nsecret"])), 'D6-D malformed bearer refused');
$calls = 0;
$multi = static fn(): array => ['93.184.216.34','93.184.216.35','93.184.216.36','93.184.216.37'];
foreach (['tls_error'=>1,'client_configuration_failed'=>1,'timeout'=>2] as $error => $expected) {
    $calls = 0;
    $mock = static function () use (&$calls, $error): array { $calls++; return ['ok'=>false,'error_code'=>$error]; };
    $result = app_safe_http_fetch('https://feed.example/a', $multi, $mock, [], ['retry_public_ips'=>true]);
    sb14_ssrf_check(!$result['ok'] && $calls === $expected, 'D6-D bounded failover and no retry of security failures: ' . $error);
}
$big = app_safe_http_fetch('https://feed.example/a', $publicResolver,
    static fn(): array => ['ok'=>true,'status'=>200,'body'=>str_repeat('a',65537)], [], ['max_bytes'=>65536]);
sb14_ssrf_check(!$big['ok'] && $big['error_code'] === 'response_too_large', 'D6-D transport-independent response body limit');

if ($failures !== []) {
    fwrite(STDERR, sprintf("%d/%d SB-14 SSRF matrix checks failed.\n", count($failures), $tests));
    exit(1);
}

echo "All {$tests} SB-14 SSRF matrix checks passed.\n";
