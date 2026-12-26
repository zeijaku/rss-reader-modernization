<?php

declare(strict_types=1);

// Receipt lifecycle in a disposable directory. No live DB, browser, PHP session or private config.
if (PHP_SAPI !== 'cli') {
    exit(1);
}
define('INI_HASH_KEY', bin2hex(random_bytes(32)));
const SESSION_COOKIE_NAME = 'guard_test';
define('GUARD_DIR', sys_get_temp_dir() . '/rr-guard-' . bin2hex(random_bytes(12)));
require_once dirname(__DIR__) . '/app/remember_token.php';
require_once dirname(__DIR__) . '/app/persistent_login.php';
require_once dirname(__DIR__) . '/app/session_restore_guard.php';

function app_session_storage_path(): string { return GUARD_DIR; }
final class DeferredRestore extends RuntimeException {}
function app_session_defer_restore(): never { throw new DeferredRestore(); }

function guardCheck(bool $ok, string $label): void
{
    if (!$ok) {
        throw new RuntimeException('FAIL: ' . $label);
    }
    echo 'PASS: ' . $label . PHP_EOL;
}

function guardDefers(): bool
{
    try {
        $guard = SessionRestoreGuard::begin();
        $guard?->finish(false);
        return false;
    } catch (DeferredRestore) {
        return true;
    }
}

if (!mkdir(GUARD_DIR, 0700)) {
    throw new RuntimeException('Cannot create isolated test directory.');
}
try {
    $cookie = PERSISTENT_LOGIN_COOKIE_NAME;
    guardCheck(SessionRestoreGuard::begin() === null, 'opt-out has no lock or receipt');
    $_COOKIE[$cookie] = 'invalid';
    guardCheck(SessionRestoreGuard::begin() === null, 'malformed cookie stays on original rejection path');
    $selector = bin2hex(random_bytes(REMEMBER_TOKEN_SELECTOR_BYTES));
    $input = remember_token_encode($selector, bin2hex(random_bytes(REMEMBER_TOKEN_VALIDATOR_BYTES)));
    $rotated = remember_token_encode($selector, bin2hex(random_bytes(REMEMBER_TOKEN_VALIDATOR_BYTES)));
    $sid = bin2hex(random_bytes(20));
    $_COOKIE = [$cookie => $input, SESSION_COOKIE_NAME => $sid];
    guardCheck(!guardDefers() && !guardDefers(), 'unsuccessful restore does not block the next attempt');
    $first = SessionRestoreGuard::begin();
    guardCheck($first instanceof SessionRestoreGuard, 'initial request acquires the guard');
    $_COOKIE[$cookie] = $rotated;
    $first->finish(true);
    $paths = glob(GUARD_DIR . '/.restore-*');
    guardCheck(is_array($paths) && count($paths) === 1, 'one bounded private file');
    $path = $paths[0];
    $payload = file_get_contents($path);
    $records = json_decode($payload, true, 8, JSON_THROW_ON_ERROR);
    $tag = array_key_first($records);
    $expiry = $records[$tag][0];
    guardCheck($expiry > microtime(true) && $expiry <= microtime(true) + 5, 'short suppression only');
    foreach ([$selector, substr($input, 25), substr($rotated, 25), $sid, INI_HASH_KEY] as $secret) {
        if (str_contains($payload . $path, $secret)) {
            throw new RuntimeException('Private material escaped into a receipt.');
        }
    }
    guardCheck(PHP_OS_FAMILY === 'Windows' || (fileperms($path) & 0077) === 0, 'private permissions');
    guardCheck(!guardDefers(), 'rotated cookie continues to normal validation');
    $_COOKIE[$cookie] = $input;
    guardCheck(guardDefers() && guardDefers(), 'only the consumed pair is deferred');
    $later = json_decode(file_get_contents($path), true, 8, JSON_THROW_ON_ERROR);
    guardCheck($later[$tag][0] === $expiry && $later[$tag][1] === true, 'repeats cannot renew the deadline or log again');
    $_COOKIE[SESSION_COOKIE_NAME] = bin2hex(random_bytes(20));
    guardCheck(!guardDefers(), 'different session goes through existing validation');
    unset($_COOKIE[SESSION_COOKIE_NAME]);
    guardCheck(!guardDefers(), 'dropping the session cookie changes the binding');
    $_COOKIE[SESSION_COOKIE_NAME] = $sid;
    $_COOKIE[$cookie] = remember_token_encode($selector, bin2hex(random_bytes(REMEMBER_TOKEN_VALIDATOR_BYTES)));
    guardCheck(!guardDefers(), 'different validator goes through existing rejection');
    $_COOKIE[$cookie] = $input;
    file_put_contents($path, json_encode([$tag => [microtime(true)-1, false]], JSON_THROW_ON_ERROR));
    guardCheck(!guardDefers(), 'old receipt does not mask a later mismatch');
    file_put_contents($path, 'broken');
    guardCheck(!guardDefers(), 'corrupt receipt never authorizes a request');
    if (PHP_OS_FAMILY !== 'Windows') {
        unlink($path);
        $sentinel = GUARD_DIR . '/sentinel';
        file_put_contents($sentinel, 'original');
        symlink($sentinel, $path);
        guardCheck(SessionRestoreGuard::begin() === null && file_get_contents($sentinel) === 'original',
            'symlink state is not used');
    }
} finally {
    foreach (glob(GUARD_DIR . '/.restore-*') ?: [] as $file) {
        unlink($file);
    }
    if (is_file(GUARD_DIR . '/sentinel')) {
        unlink(GUARD_DIR . '/sentinel');
    }
    rmdir(GUARD_DIR);
}
