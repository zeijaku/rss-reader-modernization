<?php

declare(strict_types=1);

// Run without a real FTP server or cURL extension; exercise the public
// diagnostics mapping and verify that secrets never reach API responses.
require_once dirname(__DIR__) . '/app/remote_file/remote_exception.php';
require_once dirname(__DIR__) . '/app/remote_file/remote_curl_transport.php';

function api_error(string $code, string $message, int $status): array
{
    return ['status' => $status, 'body' => ['ok' => false, 'error' => ['code' => $code, 'message' => $message]]];
}

require_once dirname(__DIR__) . '/app/remote_file/remote_api.php';

function diagnostic_check(bool $condition, string $label): void
{
    if (!$condition) {
        throw new RuntimeException('FAIL: ' . $label);
    }
    echo 'PASS: ' . $label . PHP_EOL;
}

$cases = [
    6 => 'hostname',
    7 => 'outbound network',
    9 => 'denied access',
    10 => 'FTP data connection',
    13 => 'FTP data connection',
    19 => 'FTP server',
    35 => 'TLS handshake',
    60 => 'TLS certificate',
    64 => 'FTPS TLS',
    67 => 'login was rejected',
    77 => 'CA certificates',
    95 => 'connection or transfer failed',
];
foreach ($cases as $errno => $expectedText) {
    $code = remote_curl_diagnostic_code($errno);
    diagnostic_check($code === 'curl_' . $errno, "cURL {$errno} survives transport");
    $response = remote_api_failure('connection.test', 42, new AppRemoteTransportException($code));
    diagnostic_check($response['status'] === 502, "cURL {$errno} maps to HTTP 502");
    diagnostic_check(($response['body']['error']['code'] ?? '') === 'remote_curl_' . $errno, "cURL {$errno} has a stable API code");
    $message = (string) ($response['body']['error']['message'] ?? '');
    diagnostic_check(str_contains($message, $expectedText) && str_contains($message, 'cURL error ' . $errno),
        "cURL {$errno} displays a useful, numbered diagnosis");
}

diagnostic_check(remote_curl_diagnostic_code(28) === 'timeout', 'Existing timeout classification remains unchanged');
diagnostic_check(remote_curl_diagnostic_code(0) === 'transport_error', 'Unknown transport failure remains generic');
diagnostic_check(remote_curl_diagnostic_code(-1) === 'transport_error', 'Invalid negative cURL number remains generic');
diagnostic_check(remote_curl_diagnostic_code(1000) === 'transport_error', 'Out-of-range cURL number remains generic');

$secret = 'password-must-not-be-disclosed';
$response = remote_api_failure('connection.test', 42,
    new AppRemoteTransportException('curl_60', "ftp://user:{$secret}@private.example/secret"));
diagnostic_check(!str_contains(json_encode($response, JSON_THROW_ON_ERROR), $secret),
    'Server exception text and credentials do not reach the API');

foreach (['curl_0', 'curl_1000', 'curl_67-extra', 'curl_-1'] as $invalid) {
    $response = remote_api_failure('connection.test', 42, new AppRemoteTransportException($invalid));
    diagnostic_check(($response['body']['error']['code'] ?? '') === 'remote_operation_failed',
        "Malformed diagnostic identifier {$invalid} remains generic");
}
echo "All current Remote Files cURL diagnostics tests passed.\n";


// No network: validate the exact transport boundary for all four protocols.
foreach (['ftp' => ['ftp',21], 'ftps' => ['ftp',21], 'sftp' => ['sftp',22], 'webdav' => ['https',443]] as $protocol => [$scheme,$port]) {
    $request = ['protocol' => $protocol, 'url' => $scheme . '://files.example.com:' . $port . '/safe/file',
        'ip' => '93.184.216.34', 'target' => ['ok'=>true,'protocol'=>$protocol,'host'=>'files.example.com','port'=>$port,'ips'=>['93.184.216.34']]];
    diagnostic_check(remote_curl_target_matches($request), "D6-C {$protocol} accepts the validated pinned endpoint");
    foreach ([
        ['url' => $scheme . '://other.example.com:' . $port . '/safe/file'],
        ['url' => $scheme . '://user:pass@files.example.com:' . $port . '/safe/file'],
        ['url' => $scheme . '://files.example.com:' . ($port + 1) . '/safe/file'],
        ['ip' => '127.0.0.1'],
        ['target' => array_replace($request['target'], ['ok'=>false])],
        ['target' => array_replace($request['target'], ['ips'=>[]])],
    ] as $change) {
        diagnostic_check(!remote_curl_target_matches(array_replace($request, $change)), "D6-C {$protocol} rejects mismatched or unvalidated endpoint");
    }
}
$literal = ['protocol'=>'webdav','url'=>'https://[2606:4700:4700::1111]:443/safe','ip'=>'2606:4700:4700::1111',
    'target'=>['ok'=>true,'protocol'=>'webdav','host'=>'2606:4700:4700::1111','port'=>443,'ips'=>['2606:4700:4700::1111']]];
diagnostic_check(remote_curl_target_matches($literal), 'D6-C literal IPv6 remains supported');
$literal['target']['ips'][] = '2606:4700:4700::1001';
$literal['ip'] = '2606:4700:4700::1001';
diagnostic_check(!remote_curl_target_matches($literal), 'D6-C IP literal cannot disagree with the pin');


// Test private workspace creation with synthetic data only.
$workspace = sys_get_temp_dir() . '/rss-d6c-' . bin2hex(random_bytes(8));
define('APP_REMOTE_TEMP_DIR', $workspace);
$path = null;
$keyPath = null;
try {
    $path = remote_temp_create_file('fixture-');
    $keyPath = remote_curl_write_private_key('synthetic-key-fixture');
    diagnostic_check(dirname($path) === realpath($workspace) && dirname($keyPath) === realpath($workspace),
        'D6-C temporary data and key files cannot fall back outside private workspace');
    clearstatcache();
    diagnostic_check((fileperms($path) & 0777) === 0600 && (fileperms($keyPath) & 0777) === 0600
        && (fileperms($workspace) & 0777) === 0700, 'D6-C private workspace and file modes');
} finally {
    if (is_string($path)) { @unlink($path); }
    if (is_string($keyPath)) { @unlink($keyPath); }
    @rmdir($workspace);
}
