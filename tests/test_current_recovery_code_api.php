<?php

declare(strict_types=1);

final class AppTotpException extends RuntimeException {}

const AUTH_RECOVERY_CODE_COUNT = 10;
$GLOBALS['totp_status'] = ['configured' => true, 'enabled' => true];
$GLOBALS['verify_result'] = true;
$GLOBALS['verify_throw'] = null;
$GLOBALS['replace_result'] = ['ok' => true, 'codes' => []];
$GLOBALS['replace_calls'] = 0;
$GLOBALS['password_blocked'] = false;
$GLOBALS['password_throw'] = false;
$GLOBALS['password_failures'] = 0;
$GLOBALS['password_successes'] = 0;
$GLOBALS['factor_calls'] = 0;
$GLOBALS['begin_calls'] = 0;
$GLOBALS['provision_calls'] = 0;
$GLOBALS['enable_calls'] = 0;
$GLOBALS['audit_events'] = [];
$GLOBALS['throttle'] = ['blocked' => false, 'retry_after' => 0];
$GLOBALS['failures'] = 0;
$GLOBALS['successes'] = 0;
$_SERVER['REMOTE_ADDR'] = '198.51.100.77';

$sampleCodes = [];
for ($i = 0; $i < 10; $i++) {
    $sampleCodes[] = 'ABCD-EFGH-JKLM-' . str_pad((string) (2345 + $i), 4, '2', STR_PAD_LEFT);
}
// Keep every character inside the Recovery Code alphabet.
$sampleCodes = [
    'ABCD-EFGH-JKLM-NPQR', 'BCDE-FGHJ-KLMN-PQRS', 'CDEF-GHJK-LMNP-QRST',
    'DEFG-HJKL-MNPQ-RSTU', 'EFGH-JKLM-NPQR-STUV', 'FGHJ-KLMN-PQRS-TUVW',
    'GHJK-LMNP-QRST-UVWX', 'HJKL-MNPQ-RSTU-VWXY', 'JKLM-NPQR-STUV-WXYZ',
    'KLMN-PQRS-TUVW-XYZ2',
];
$sampleCodes = array_map(static fn(string $code): string => $code . '-2345-6789', $sampleCodes);
$GLOBALS['replace_result']['codes'] = $sampleCodes;

function api_success(array $data = [], int $status = 200): array { return ['status' => $status, 'body' => ['ok' => true, 'data' => $data]]; }
function api_error(string $code, string $message, int $status): array { return ['status' => $status, 'body' => ['ok' => false, 'error' => ['code' => $code, 'message' => $message]]]; }
function api_validation_error(string $message): array { return api_error('validation_error', $message, 422); }
function account_settings_current_password_is_valid(string $password): bool { return $password !== ''; }
function api_account_settings_rate_status(int $userId): array { return ['blocked' => $GLOBALS['password_blocked']]; }
function auth_step_up_verify_password(int $userId, string $password): bool {
    if ($GLOBALS['password_throw']) { throw new RuntimeException('fixture-private-detail'); }
    return $userId === 1 && $password === 'fixture-current';
}
function api_account_settings_record_failure(int $userId): void { $GLOBALS['password_failures']++; }
function api_account_settings_record_success(int $userId): void { $GLOBALS['password_successes']++; }
function auth_totp_status(int $userId): array { return $GLOBALS['totp_status']; }
function auth_totp_begin_enrollment(int $userId): array { $GLOBALS['begin_calls']++; return ['ok' => true]; }
function auth_totp_pending_provisioning(int $userId): array { $GLOBALS['provision_calls']++; return ['ok' => true, 'secret' => str_repeat('A', 32), 'otpauth_uri' => 'otpauth://totp/test']; }
function auth_totp_enable_with_code(int $userId, string $code): array { $GLOBALS['enable_calls']++; return $code === '123456' ? ['ok' => true] : ['ok' => false, 'reason' => 'invalid_code']; }
function auth_totp_verify_enabled_code(int $userId, string $code): bool
{
    $GLOBALS['factor_calls']++;
    if ($GLOBALS['verify_throw'] instanceof Throwable) { throw $GLOBALS['verify_throw']; }
    return (bool) $GLOBALS['verify_result'];
}
function auth_totp_record(int $userId): array { return ['auth_totp_secret' => 'fixture-encrypted-envelope']; }
function auth_recovery_code_replace(int $userId, int $count, ?string $expectedEnrollment): array {
    if ($count !== AUTH_RECOVERY_CODE_COUNT || $expectedEnrollment !== hash('sha256', 'fixture-encrypted-envelope')) {
        throw new RuntimeException('issuance must bind verified enrollment');
    }
    $GLOBALS['replace_calls']++;
    return $GLOBALS['replace_result'];
}
function auth_2fa_throttle_status(int $userId, string $ipAddress): array { return $GLOBALS['throttle']; }
function auth_2fa_throttle_record_failure(int $userId, string $ipAddress): void { $GLOBALS['failures']++; }
function auth_2fa_throttle_record_success(int $userId, string $ipAddress): void { $GLOBALS['successes']++; }
function remember_token_revoke_user(int $userId): int { return 0; }
function persistent_login_clear_cookie(): bool { return true; }

// V1.32-H adds Security Activity side effects. These earlier focused fixtures
// remain scoped to their factor/Step-up API behavior; the H/current tests
// assert the audit-log contract itself.
function auth_audit_log_record(string $event, string $result, ?int $userId = null, mixed $identity = null, ?string $method = null): bool { $GLOBALS['audit_events'][] = [$event, $result, $userId, $identity, $method]; return true; }

require_once dirname(__DIR__) . '/app/api/account_totp.php';

$failed = 0;
$check = static function (bool $condition, string $message) use (&$failed): void {
    echo ($condition ? 'PASS' : 'FAIL') . ': ' . $message . PHP_EOL;
    if (!$condition) { $failed++; }
};

$response = api_account_totp_recovery_generate(0, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 401, 'Recovery Code generation requires an authenticated user');

$response = api_account_totp_recovery_generate(1, ['code' => '12345', 'current_password' => 'fixture-current']);
$check($response['status'] === 422 && ($response['body']['error']['code'] ?? '') === 'validation_error', 'generation requires exactly six TOTP digits');
$check($GLOBALS['failures'] === 0 && $GLOBALS['replace_calls'] === 0, 'format failure does not consume a factor bucket or replace codes');

$GLOBALS['totp_status'] = ['configured' => false, 'enabled' => false];
$response = api_account_totp_recovery_generate(1, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 409 && ($response['body']['error']['code'] ?? '') === 'totp_not_enabled', 'Recovery Codes cannot be generated before 2FA is enabled');

$GLOBALS['totp_status'] = ['configured' => true, 'enabled' => true];
$response = api_account_totp_recovery_generate(1, ['code' => '123456']);
$check($response['status'] === 403 && $GLOBALS['factor_calls'] === 0 && $GLOBALS['replace_calls'] === 0, 'missing password cannot consume TOTP or replace codes');
$response = api_account_totp_recovery_generate(1, ['code' => '123456', 'current_password' => 'fixture-wrong']);
$check($response['status'] === 403 && $GLOBALS['password_failures'] === 1 && $GLOBALS['factor_calls'] === 0 && $GLOBALS['replace_calls'] === 0, 'wrong password is throttled separately before TOTP verification');
$GLOBALS['password_blocked'] = true;
$response = api_account_totp_recovery_generate(1, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 429 && $GLOBALS['factor_calls'] === 0 && $GLOBALS['replace_calls'] === 0, 'password admission denial prevents factor consumption and replacement');
$GLOBALS['password_blocked'] = false;
$GLOBALS['password_throw'] = true;
$response = api_account_totp_recovery_generate(1, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 503 && !str_contains(json_encode($response), 'fixture-private-detail') && $GLOBALS['factor_calls'] === 0 && $GLOBALS['replace_calls'] === 0, 'password verification outage fails closed without exposing details');
$GLOBALS['password_throw'] = false;
$GLOBALS['throttle'] = ['blocked' => true, 'retry_after' => 120];
$response = api_account_totp_recovery_generate(1, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 429 && ($response['body']['error']['code'] ?? '') === 'totp_throttled', 'generation obeys the existing second-factor rate limit');

$GLOBALS['throttle'] = ['blocked' => false, 'retry_after' => 0];
$GLOBALS['verify_result'] = false;
$response = api_account_totp_recovery_generate(1, ['code' => '111111', 'current_password' => 'fixture-current']);
$encoded = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$check($response['status'] === 403 && ($response['body']['error']['code'] ?? '') === 'totp_code_invalid', 'wrong Authenticator code is rejected');
$check($GLOBALS['failures'] === 1 && $GLOBALS['replace_calls'] === 0, 'wrong Authenticator code records a failure and does not replace Recovery Codes');
$check(is_string($encoded) && !str_contains($encoded, '111111'), 'wrong Authenticator code is never reflected in the API response');

$GLOBALS['verify_result'] = true;
$response = api_account_totp_recovery_generate(1, ['code' => '654321', 'current_password' => 'fixture-current']);
$body = $response['body']['data'] ?? [];
$encoded = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$check($response['status'] === 200 && ($body['state'] ?? '') === 'enabled', 'valid Authenticator code generates a Recovery Code set');
$check(is_array($body['recovery_codes'] ?? null) && count($body['recovery_codes']) === 10 && ($body['remaining'] ?? null) === 10, 'generation returns ten plaintext codes exactly once');
$check($GLOBALS['replace_calls'] === 1 && $GLOBALS['successes'] === 1, 'successful generation replaces the set once and clears the factor failure bucket');
$check(is_string($encoded) && !str_contains($encoded, '654321'), 'successful response never reflects the Authenticator code');

$response = api_account_totp_dispatch('account.totp.recovery.generate', 1, ['code' => '654321', 'current_password' => 'fixture-current']);
$check($response['status'] === 200, 'TOTP dispatcher routes Recovery Code generation');

$GLOBALS['verify_throw'] = new AppTotpException('private-secret-detail');
$response = api_account_totp_recovery_generate(1, ['code' => '222222', 'current_password' => 'fixture-current']);
$encoded = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$check($response['status'] === 503 && is_string($encoded) && !str_contains($encoded, 'private-secret-detail') && !str_contains($encoded, '222222'), 'TOTP verification failure stays generic and does not expose sensitive input');

// Enrollment operations must prove the current account password independently.
$GLOBALS['totp_status'] = ['configured' => false, 'enabled' => false];
$response = api_account_totp_dispatch('account.totp.begin', 1, []);
$check($response['status'] === 403 && $GLOBALS['begin_calls'] === 0, 'enrollment without password cannot create pending state');
$response = api_account_totp_dispatch('account.totp.begin', 1, ['current_password' => 'fixture-wrong']);
$check($response['status'] === 403 && $GLOBALS['begin_calls'] === 0, 'wrong password cannot create enrollment');
$response = api_account_totp_dispatch('account.totp.begin', 1, ['current_password' => 'fixture-current']);
$check($response['status'] === 200 && $GLOBALS['begin_calls'] === 1 && !isset($response['body']['data']['secret']), 'verified begin creates pending state without disclosing secret');

$GLOBALS['totp_status'] = ['configured' => true, 'enabled' => false];
$response = api_account_totp_dispatch('account.totp.provisioning', 1, []);
$check($response['status'] === 403 && $GLOBALS['provision_calls'] === 0, 'pending QR requires fresh password even after begin');
$response = api_account_totp_dispatch('account.totp.provisioning', 2, ['current_password' => 'fixture-current']);
$check($response['status'] === 403 && $GLOBALS['provision_calls'] === 0, 'another account password cannot disclose pending secret');
$response = api_account_totp_dispatch('account.totp.provisioning', 1, ['current_password' => 'fixture-current']);
$check($response['status'] === 200 && $GLOBALS['provision_calls'] === 1 && isset($response['body']['data']['secret']), 'verified owner can resume pending QR');
$response = api_account_totp_dispatch('account.totp.confirm', 1, ['code' => '123456']);
$check($response['status'] === 403 && $GLOBALS['enable_calls'] === 0, 'new TOTP alone cannot enable account MFA');
$GLOBALS['password_blocked'] = true;
$response = api_account_totp_dispatch('account.totp.confirm', 1, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 429 && $GLOBALS['enable_calls'] === 0, 'password throttle blocks confirmation before factor verification');
$GLOBALS['password_blocked'] = false;
$response = api_account_totp_dispatch('account.totp.confirm', 1, ['code' => '111111', 'current_password' => 'fixture-current']);
$check($response['status'] === 403, 'wrong new TOTP cannot enable MFA even with valid password');
$response = api_account_totp_dispatch('account.totp.confirm', 1, ['code' => '123456', 'current_password' => 'fixture-current']);
$check($response['status'] === 200 && ($response['body']['data']['state'] ?? '') === 'enabled', 'valid password and new TOTP enable MFA');

$audit = $GLOBALS['audit_events'];
$check(in_array(['totp_begin', 'failure', 1, null, 'password'], $audit, true), 'admitted wrong enrollment password audited');
$check(in_array(['totp_begin', 'success', 1, null, 'password'], $audit, true), 'verified enrollment start audited');
$check(in_array(['totp_provisioning', 'failure', 2, null, 'password'], $audit, true), 'wrong provisioning password audited to actual requester');
$check(in_array(['totp_provisioning', 'success', 1, null, 'password'], $audit, true), 'verified provisioning audited without secret');
$check(in_array(['recovery_codes_generate', 'failure', 1, null, 'password'], $audit, true), 'wrong recovery password audited before factor check');
$check(in_array(['totp_enable', 'failure', 1, null, 'password+totp'], $audit, true), 'invalid factor audited separately');
$check(in_array(['totp_enable', 'success', 1, null, 'password+totp'], $audit, true), 'successful MFA confirmation audited');
$check(count(array_filter($audit, static fn(array $e): bool => $e[0] === 'totp_begin' && $e[1] === 'failure')) === 1, 'missing password does not amplify persistent audit writes');
$encodedAudit = json_encode($audit);
$check(!str_contains($encodedAudit, 'fixture-current') && !str_contains($encodedAudit, 'fixture-wrong') && !str_contains($encodedAudit, '123456') && !str_contains($encodedAudit, str_repeat('A', 32)), 'audit contains no password factor or provisioning material');
exit($failed === 0 ? 0 : 1);
