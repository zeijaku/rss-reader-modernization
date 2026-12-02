<?php

declare(strict_types=1);

/** @return array{status:int,body:array<string,mixed>} */
function api_account_session_revoke(int $userId, array $input): array
{
    $sessionId = api_positive_int($input, 'session_id');
    if ($sessionId === null) {
        return api_validation_error('Sessionを確認してください。');
    }

    $error = api_account_session_password_error($userId, $input);
    if ($error !== null) {
        return $error;
    }

    try {
        $result = auth_session_registry_revoke_one($userId, $sessionId);
        if (($result['ok'] ?? false) === true) {
            auth_audit_log_record('session_revoke', 'success', $userId, null, 'single');
            return api_success(['session_id' => $sessionId]);
        }

        return match ((string) ($result['reason'] ?? '')) {
            'current_session' => api_error('current_session', '現在使用中のSessionはこの画面からLogout出来ません。通常のLogoutを使用してください。', 409),
            'current_unknown' => api_error('session_unavailable', '現在のSessionを確認出来ませんでした。', 409),
            default => api_error('session_not_found', '対象Sessionは既にLogout済みか、有効期限が切れています。', 404),
        };
    } catch (Throwable $exception) {
        error_log('Account Session revoke failed: ' . $exception::class);
        return api_error('session_revoke_failed', 'SessionをLogout出来ませんでした。', 503);
    }
}

/** @return array{status:int,body:array<string,mixed>} */
function api_account_session_revoke_others(int $userId, array $input): array
{
    $error = api_account_session_password_error($userId, $input);
    if ($error !== null) {
        return $error;
    }

    try {
        $count = auth_session_registry_revoke_others($userId);
        auth_audit_log_record('session_revoke_others', 'success', $userId, null, 'others');
        return api_success(['revoked' => max(0, $count)]);
    } catch (Throwable $exception) {
        error_log('Account Session revoke others failed: ' . $exception::class);
        return api_error('session_revoke_failed', '他のSessionをLogout出来ませんでした。', 503);
    }
}

/**
 * Revoking another browser is security-sensitive. Verify one fresh factor
 * (the current password) before any owner-scoped registry mutation.
 */
function api_account_session_password_error(int $userId, array $input): ?array
{
    $password = api_string($input, 'current_password');
    if (!account_settings_current_password_is_valid($password)) {
        return api_error('current_password_invalid', '現在のパスワードを確認してください。', 403);
    }
    try {
        $rate = api_account_settings_rate_status($userId);
        if ($rate['blocked']) {
            return api_error('account_settings_throttled', '試行回数が多いため、しばらく待ってから再度お試しください。', 429);
        }
        if (!auth_step_up_verify_password($userId, $password)) {
            api_account_settings_record_failure($userId);
            return api_error('current_password_invalid', '現在のパスワードを確認してください。', 403);
        }
        api_account_settings_record_success($userId);
        return null;
    } catch (Throwable $exception) {
        error_log('Account Session reauthentication failed: ' . $exception::class);
        return api_error('session_revoke_failed', '本人確認を完了出来ませんでした。', 503);
    }
}

/** @return array{status:int,body:array<string,mixed>} */
function api_account_session_dispatch(string $action, int $userId, array $input): array
{
    return match ($action) {
        'account.session.revoke' => api_account_session_revoke($userId, $input),
        'account.session.revoke_others' => api_account_session_revoke_others($userId, $input),
        default => api_error('unknown_action', 'Unknown API action.', 400),
    };
}
