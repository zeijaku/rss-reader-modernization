<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/app/communication_log.php';

function comm_check(bool $condition, string $label): void
{
    if (!$condition) {
        throw new RuntimeException('FAIL: ' . $label);
    }
}

function comm_cleanup(string $path): void
{
    if (is_dir($path) && !is_link($path)) {
        foreach (scandir($path) ?: [] as $entry) {
            if ($entry !== '.' && $entry !== '..') {
                comm_cleanup($path . '/' . $entry);
            }
        }
        rmdir($path);
    } elseif (file_exists($path) || is_link($path)) {
        unlink($path);
    }
}

$root = sys_get_temp_dir() . '/rss-comm-' . bin2hex(random_bytes(8));
mkdir($root . '/var/log', 0700, true);
mkdir($root . '/app', 0700);
$directory = $root . '/var/log/communication';
try {
    $line = json_encode(['sample' => str_repeat('x', 470)], JSON_THROW_ON_ERROR) . "\n";
    for ($i = 0; $i < 30; $i++) {
        comm_check(AppCommunicationLog::append($directory, $line, 1024, 7), 'bounded rotation append');
    }
    $logs = glob($directory . '/requests-*.log') ?: [];
    comm_check(count($logs) === 7, 'only seven data files retained');
    foreach ($logs as $log) {
        comm_check(filesize($log) <= 1024, 'size cap');
        foreach (file($log) ?: [] as $record) {
            comm_check(json_decode($record, true) !== null, 'complete JSON line');
        }
        comm_check((fileperms($log) & 0777) === 0600, 'private data file');
    }
    comm_check((fileperms($directory) & 0777) === 0700, 'private directory');
    $lock = fopen($directory . '/writer.lock', 'c+b');
    comm_check($lock !== false && flock($lock, LOCK_EX), 'hold writer lock');
    try {
        $started = hrtime(true);
        comm_check(!AppCommunicationLog::append($directory, $line, 1024, 7), 'contention budget expires without blocking request');
        comm_check(hrtime(true) - $started < 100000000, 'held lock does not cause indefinite wait');
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
    $old = $directory . '/requests-6.log';
    touch($old, time() - 8 * 86400);
    comm_check(AppCommunicationLog::append($directory, "{\"ok\":true}\n", 1024, 7), 'expire old log');
    clearstatcache(true, $old);
    comm_check(!file_exists($old) || filemtime($old) >= time() - 7 * 86400, 'old file expired');
    $outside = $root . '/outside';
    file_put_contents($outside, 'unchanged');
    $active = $directory . '/requests-0.log';
    unlink($active);
    symlink($outside, $active);
    comm_check(!AppCommunicationLog::append($directory, $line, 1024, 7), 'symlink rejected');
    comm_check(file_get_contents($outside) === 'unchanged', 'outside file untouched');
    unlink($active);
    link($outside, $active);
    comm_check(!AppCommunicationLog::append($directory, $line, 1024, 7), 'hard link rejected');
    unlink($active);
    comm_check(!AppCommunicationLog::append($directory, str_repeat('x', 1025) . "\n", 10240, 7), 'oversize rejected');
    comm_check(!AppCommunicationLog::append($root . '/missing/log', $line, 1024, 7), 'unavailable directory safe');

    // Use the exact logger in an isolated runtime, not project var/log.
    comm_cleanup($directory);
    copy(dirname(__DIR__) . '/app/communication_log.php', $root . '/app/communication_log.php');
    $script = <<<'CODE'
<?php
require __DIR__ . '/app/communication_log.php';
AppCommunicationLog::start();
AppCommunicationLog::action('mail.PRIVATE_CANARY');
AppCommunicationLog::feed(['cache_status'=>'PRIVATE_CANARY','fetch'=>['status'=>503,'url'=>'PRIVATE_CANARY']]);
AppCommunicationLog::reference('123456abcdef');
http_response_code(502);
AppCommunicationLog::response(502, ['ok'=>false,'error'=>['code'=>'PRIVATE_CANARY','message'=>'PRIVATE_CANARY']]);
AppCommunicationLog::finish();
AppCommunicationLog::finish(); // a duplicate terminal callback must not create another event
AppCommunicationLog::start();
AppCommunicationLog::action('widget.search.fetch');
AppCommunicationLog::feed(['ok'=>true,'cache_status'=>'hit'], 3);
AppCommunicationLog::feed(['ok'=>false,'cache_status'=>'miss','error_type'=>'parse','fetch'=>['status'=>200]], 9);
AppCommunicationLog::transport(7, 200);
AppCommunicationLog::transport(12, 503);
AppCommunicationLog::cacheLock(5, true);
AppCommunicationLog::cacheLock(8, false);
AppCommunicationLog::feedRetryWait(false);
AppCommunicationLog::feedRetryWait(true);
http_response_code(200);
AppCommunicationLog::response(200,['ok'=>true]);
AppCommunicationLog::finish();
CODE;
    file_put_contents($root . '/fixture.php', $script);
    $env = getenv();
    $env['APP_COMM_LOG_ENABLED'] = 'true';
    $process = proc_open([PHP_BINARY, $root . '/fixture.php'], [0=>['pipe','r'],1=>['pipe','w'],2=>['pipe','w']], $pipes, null, $env);
    comm_check(is_resource($process), 'start isolated logger');
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]); fclose($pipes[2]);
    comm_check(proc_close($process) === 0 && $stdout === '' && $stderr === '', 'isolated process clean');
    $records = file($directory . '/requests-0.log') ?: [];
    comm_check(count($records) === 2, 'one terminal observation per request despite duplicate finish');
    comm_check(!str_contains($records[0], 'PRIVATE_CANARY'), 'no arbitrary secret-like fields');
    $event = json_decode($records[0], true, 512, JSON_THROW_ON_ERROR);
    comm_check($event['action'] === 'mail.other' && $event['error'] === 'other'
        && $event['cache'] === 'unknown' && $event['status'] === 502
        && $event['upstream_status'] === 503 && $event['outcome'] === 'failure'
        && $event['error_ref'] === '123456abcdef'
        && preg_match('/^[a-f0-9]{24}$/D', $event['request_id']) === 1
        && $event['elapsed_ms'] >= 0, 'fixed metadata and reference');
    $multi = json_decode($records[1], true, 512, JSON_THROW_ON_ERROR);
    comm_check($multi['request_id'] !== $event['request_id'] && $multi['action'] === 'widget.search.fetch'
        && $multi['cache'] === 'mixed' && $multi['upstream_status'] === 0
        && $multi['feed_samples'] === 2 && $multi['feed_failed'] === 1 && $multi['feed_cache_hit'] === 1
        && $multi['feed_cache_miss'] === 1 && $multi['feed_parse_failed'] === 1
        && $multi['feed_ms_total'] === 12 && $multi['feed_ms_max'] === 9
        && $multi['transport_count'] === 2 && $multi['transport_ms_total'] === 19
        && $multi['transport_ms_max'] === 12 && $multi['transport_5xx'] === 1
        && $multi['cache_lock_count'] === 2 && $multi['cache_lock_ms_total'] === 13
        && $multi['feed_cache_bypass'] === 0 && $multi['feed_retry_wait'] === 2
        && $multi['feed_lock_retry_wait'] === 1
        && $multi['cache_lock_ms_max'] === 8 && $multi['cache_lock_unavailable'] === 1,
        'multi-source metrics aggregate without exposing feed identifiers');
    comm_check(AppCommunicationLog::httpRoute('/private/path/calendar_color_api.php') === 'http.calendar_color', 'fixed direct route label');
    comm_check(AppCommunicationLog::httpRoute('/PRIVATE_CANARY.php') === null, 'unknown route omitted');
    require_once dirname(__DIR__) . '/app/common/common_func.php';
    define('APP_LOG_ENABLED', true);
    define('APP_LOG_PATH', $root . '/legacy-access.log');
    $_SERVER['REMOTE_ADDR'] = 'PRIVATE_CANARY';
    $_SERVER['REQUEST_URI'] = '/index.php?token=PRIVATE_CANARY';
    $_SERVER['HTTP_USER_AGENT'] = 'PRIVATE_CANARY';
    $_SERVER['HTTP_REFERER'] = 'PRIVATE_CANARY';
    $_SERVER['SCRIPT_NAME'] = '/private/index.php';
    $_SERVER['REQUEST_METHOD'] = 'GET';
    $_SERVER['SERVER_PROTOCOL'] = 'HTTP/1.1';
    access_log();
    $legacy = file_get_contents(APP_LOG_PATH);
    comm_check(is_string($legacy) && str_contains($legacy, 'http.dashboard')
        && !str_contains($legacy, 'PRIVATE_CANARY') && !str_contains($legacy, '/private'), 'legacy access log redacts request data');
    echo "PASS: D1 communication logger\n";
} finally {
    comm_cleanup($root);
}
