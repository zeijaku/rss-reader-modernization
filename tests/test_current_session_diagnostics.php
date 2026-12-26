<?php
declare(strict_types=1);

// Run in an isolated process. No production PDO, browser state or account is used.
if (PHP_SAPI !== 'cli') {
    exit(1);
}
ob_start();
putenv('APP_ENV=testing');
putenv('DB_DRIVER=sqlite');
putenv('DB_SQLITE_PATH=:memory:');
putenv('DB_TABLE_PREFIX=ig_');
putenv('APP_HASH_KEY=' . bin2hex(random_bytes(32)));
$root = dirname(__DIR__);
foreach (['common/common_conf', 'common/common_db', 'auth_session_registry', 'auth_audit_log',
          'remember_token', 'view/account_security'] as $file) {
    require_once $root . '/app/' . $file . '.php';
}
function app_html(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
function diagCheck(bool $ok, string $message): void
{
    if (!$ok) {
        throw new RuntimeException('FAIL: ' . $message);
    }
    echo 'PASS: ' . $message . PHP_EOL;
}
diagCheck(APP_ENV === 'testing' && DB_DRIVER === 'sqlite' && DB_SQLITE_PATH === ':memory:', 'test database only');
$db = conn_db();
foreach ([
    'CREATE TABLE ig_user_info (user_id INTEGER PRIMARY KEY, user_flag INTEGER)',
    'INSERT INTO ig_user_info VALUES (7,0), (8,0)',
    'CREATE TABLE ig_remember_token (remember_token_id INTEGER PRIMARY KEY, remember_token_user_id INTEGER,
        remember_token_selector TEXT UNIQUE, remember_token_validator_hash TEXT, remember_token_created_at TEXT,
        remember_token_expires_at TEXT, remember_token_last_used_at TEXT, remember_token_second_factor_verified_at TEXT)',
    'CREATE TABLE ig_auth_audit_log (auth_audit_log_id INTEGER PRIMARY KEY, auth_audit_log_user_id INTEGER,
        auth_audit_log_identity_hash TEXT, auth_audit_log_event TEXT, auth_audit_log_result TEXT, auth_audit_log_method TEXT,
        auth_audit_log_client_label TEXT, auth_audit_log_ip_hash TEXT, auth_audit_log_created_at TEXT)',
] as $sql) {
    $db->prepare($sql)->execute();
}
$_SERVER['HTTP_USER_AGENT'] = 'TestAgent/Secret Marker Firefox/100.0 Windows';
$_SERVER['REMOTE_ADDR'] = '192.0.2.1';
$now = time();
$secrets = ['Secret Marker', '192.0.2.1'];
foreach ([5, 6] as $gap) {
    $issued = remember_token_issue(7, $now - 60, true);
    $value = $issued['cookie_value'];
    $material = remember_token_parse($value);
    $secrets[] = $material['selector'];
    $secrets[] = $material['validator'];
    $secrets[] = remember_token_hash_validator($material['validator']);
    $rotated = remember_token_validate_and_rotate($value, $now - $gap);
    diagCheck($rotated['ok'] && $rotated['expires_at'] === $issued['expires_at'], 'fixed token expiry preserved');
    $failed = remember_token_validate_and_rotate($value, $now);
    diagCheck($failed === ['ok' => false, 'reason' => 'invalid_token'], 'same public rejection for both ages');
    diagCheck(!remember_token_validate_and_rotate($rotated['cookie_value'], $now)['ok'], 'revocation remains enforced');
}
$old = remember_token_issue(7, $now - REMEMBER_TOKEN_TTL_SECONDS - 1, true);
diagCheck(remember_token_validate_and_rotate($old['cookie_value'], $now)['reason'] === 'expired', 'expiry preserved');
diagCheck(!remember_token_validate_and_rotate('invalid')['ok'], 'malformed input rejected and unbound');
diagCheck(!auth_audit_log_record('session_diag', 'failure', 7, null, 'free-text'), 'reason allowlist');
diagCheck(!auth_audit_log_record('session_diag', 'failure', null, null, 'token_expired'), 'positive subject required');
auth_audit_session_note(0, 'token_expired');
auth_audit_session_note(7, 'free-text');
auth_audit_session_note(7, 'cookie_unusable'); // Suppressed because expiry is already known.
auth_audit_session_note(8, 'cookie_unusable'); // An unrelated subject still gets a fallback.
auth_audit_session_note(8, 'factor_required');
for ($i = 0; $i < 20; $i++) {
    auth_audit_log_record('login', 'success', 7, null, 'remember');
}
http_response_code(401);
register_shutdown_function(static function () use ($db, $secrets): void {
    $items = auth_audit_log_list(7, 100, true);
    diagCheck(array_column($items, 'method') === ['token_expired', 'token_mismatch', 'token_recent_mismatch'],
        'recent at five seconds, ordinary at six, no duplicate for a missing row');
    diagCheck(array_unique(array_column($items, 'event')) === ['session_diag_401'], 'observed response code');
    diagCheck(count(auth_audit_log_list(7)) === 20, 'normal log keeps all twenty slots');
    diagCheck(array_column(auth_audit_log_list(8, 10, true), 'method') === ['factor_required', 'cookie_unusable']
        && auth_audit_log_list(8) === [] && auth_audit_log_list(9, 10, true) === [], 'owner isolation');
    $stmt = $db->prepare("SELECT * FROM ig_auth_audit_log WHERE auth_audit_log_event <> 'login'");
    $stmt->execute();
    $raw = $stmt->fetchAll(PDO::FETCH_ASSOC);
    diagCheck(count($raw) === 5 && !array_filter(array_column($raw, 'auth_audit_log_identity_hash'))
        && !array_filter(array_column($raw, 'auth_audit_log_ip_hash')), 'no anonymous or identifying rows');
    $stored = json_encode($raw, JSON_THROW_ON_ERROR);
    foreach ($secrets as $secret) {
        if (str_contains($stored, $secret)) {
            throw new RuntimeException('FAIL: unexpected private data');
        }
    }
    foreach (AUTH_AUDIT_DIAGNOSTIC_REASONS as $key => $result) {
        if (strlen($key) > 32 || account_security_diagnostic_label($key) === '') {
            throw new RuntimeException('FAIL: missing label or unsupported DB width');
        }
    }
    $items[0]['client_label'] = '<script>marker</script>';
    ob_start();
    account_security_diagnostics_render($items);
    $html = (string) ob_get_clean();
    diagCheck(str_contains($html, '競合の可能性') && str_contains($html, 'HTTP 401')
        && str_contains($html, '&lt;script&gt;') && !str_contains($html, '<script>'), 'escaped owner UI');
    for ($i=0; $i<12; $i++) {
        auth_audit_log_record('session_diag', 'success', 7, null, 'idle_timeout');
    }
    diagCheck(count(auth_audit_log_list(7, 100, true)) === 10 && count(auth_audit_log_list(7)) === 20, 'separate bounds');
    diagCheck(http_response_code() === 401, 'diagnosis does not change request status');
});
