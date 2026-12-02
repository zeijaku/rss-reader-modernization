<?php
declare(strict_types=1);
// Run with php -n so a deterministic cURL stand-in can check options and
// exercise the actual production callbacks, without any network.
if (extension_loaded('curl')) { throw new RuntimeException('Run this fixture without the cURL extension (php -n).'); }
foreach (['URL','FOLLOWLOCATION','PROXY','NOPROXY','RETURNTRANSFER','CONNECTTIMEOUT_MS','TIMEOUT_MS','SSL_VERIFYPEER','SSL_VERIFYHOST',
    'USERAGENT','HTTPHEADER','HEADERFUNCTION','WRITEFUNCTION','RESOLVE','PROTOCOLS'] as $i => $name) {
    define('CURLOPT_' . $name, $i + 1);
}
define('CURLPROTO_HTTP',1); define('CURLPROTO_HTTPS',2);
define('CURLINFO_RESPONSE_CODE',1); define('CURLINFO_CONTENT_TYPE',2);
define('CURLE_OPERATION_TIMEDOUT',28); define('CURLE_SSL_CONNECT_ERROR',35);
if (!extension_loaded('curl')) {
    function curl_init() { return new stdClass(); }
    function curl_setopt_array($ch, $options) { $GLOBALS['options'] = $options; return $GLOBALS['case'] !== 'setup'; }
    function curl_close($ch) { $GLOBALS['closed']++; }
    function curl_getinfo($ch,$option) { return $option === CURLINFO_RESPONSE_CODE ? 200 : 'text/plain'; }
    function curl_errno($ch) { return $GLOBALS['case'] === 'tls' ? 35 : 0; }
    function curl_exec($ch) {
        $GLOBALS['executed']++;
        $options = $GLOBALS['options'];
        $header = $options[CURLOPT_HEADERFUNCTION];
        $write = $options[CURLOPT_WRITEFUNCTION];
        $header($ch,"HTTP/1.1 200 OK\r\n");
        if ($GLOBALS['case'] === 'headers') {
            return $header($ch, str_repeat('x',65536)) !== 0;
        }
        if ($GLOBALS['case'] === 'body') return $write($ch,str_repeat('x',65537)) !== 0;
        if ($GLOBALS['case'] === 'tls') return false;
        $write($ch,'fixture');
        return true;
    }
}
require dirname(__DIR__) . '/app/validation.php';
require dirname(__DIR__) . '/app/http_fetch.php';
function d6d_option_check(bool $ok,string $label): void {
    if (!$ok) throw new RuntimeException('FAIL: ' . $label);
    echo "PASS: {$label}\n";
}
$request = ['url'=>'https://feed.example.test/a','host'=>'feed.example.test','port'=>443,'ip'=>'93.184.216.34',
    'max_bytes'=>65536,'connect_timeout_ms'=>1000,'total_timeout_ms'=>2000,'user_agent'=>'fixture'];
foreach (['ok','setup','headers','body','tls'] as $case) {
    $GLOBALS['case'] = $case; $GLOBALS['executed'] = 0; $GLOBALS['closed'] = 0;
    $result = app_curl_single_hop($request);
    $options = $GLOBALS['options'];
    d6d_option_check($options[CURLOPT_PROXY] === '' && $options[CURLOPT_NOPROXY] === '*'
        && $options[CURLOPT_RESOLVE] === ['feed.example.test:443:93.184.216.34']
        && $options[CURLOPT_SSL_VERIFYPEER] === true && $options[CURLOPT_SSL_VERIFYHOST] === 2
        && $options[CURLOPT_FOLLOWLOCATION] === false && $options[CURLOPT_PROTOCOLS] === 3,
        'D6-D cURL explicit pin, TLS, no proxy or automatic redirects');
    $expected = match ($case) {'setup'=>'client_configuration_failed','headers','body'=>'response_too_large','tls'=>'tls_error',default=>''};
    d6d_option_check($result['error_code'] === $expected && $result['ok'] === ($case === 'ok')
        && $GLOBALS['executed'] === ($case === 'setup' ? 0 : 1) && $GLOBALS['closed'] === 1,
        'D6-D actual callback/setup control flow: ' . $case);
}
