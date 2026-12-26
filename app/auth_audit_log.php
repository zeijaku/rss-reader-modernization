<?php

declare(strict_types=1);

const AUTH_AUDIT_LOG_LIST_LIMIT = 20;
const AUTH_AUDIT_DIAGNOSTIC_LIMIT = 10;
const AUTH_AUDIT_DIAGNOSTIC_EVENTS = ['session_diag', 'session_diag_401', 'session_diag_403'];

// Closed reason vocabulary. No request data, identifiers or free text in the reason.
// The result describes the operation, never a separate password/2FA assertion.
const AUTH_AUDIT_DIAGNOSTIC_REASONS = [
    'idle_timeout' => 'success',
    'absolute_timeout' => 'success',
    'idle_and_absolute' => 'success',
    'session_incomplete' => 'failure',
    'registry_expired' => 'success',
    'registry_revoked' => 'failure',
    'registry_missing' => 'failure',
    'registry_rejected' => 'failure',
    'pending_expired' => 'failure',
    'cookie_absent' => 'failure',
    'cookie_unusable' => 'failure',
    'session_absent' => 'success',
    'factor_required' => 'success',
    'token_updated' => 'success',
    'restore_deferred' => 'success',
    'token_record_invalid' => 'failure',
    'token_expired' => 'failure',
    'token_mismatch' => 'failure',
    'token_recent_mismatch' => 'failure',
    'rotation_failed' => 'failure',
    'cookie_issue_failed' => 'failure',
    'cookie_update_failed' => 'failure',
    'issue_failed' => 'failure',
    'restore_failed' => 'failure',
];

/**
 * Account-bound observations only. Defer I/O until the response status is known.
 * Never inspect the session at shutdown, join an open transaction, or throw into auth.
 */
function auth_audit_session_note(int $subjectId, string $reason): void
{
    if ($subjectId <= 0 || !isset(AUTH_AUDIT_DIAGNOSTIC_REASONS[$reason])) {
        return;
    }
    // A known expired session can report a failed restore. Do not duplicate
    // a more specific finding or infer who owns an unrecognized cookie.
    static $explained = [];
    if ($reason === 'cookie_unusable' && isset($explained[$subjectId])) {
        return;
    }
    if (in_array($reason, ['token_expired', 'token_record_invalid', 'token_mismatch',
        'token_recent_mismatch', 'rotation_failed', 'restore_failed'], true)) {
        $explained[$subjectId] = true;
    }
    try {
        register_shutdown_function(static function () use ($subjectId, $reason): void {
            try {
                if (conn_db()->inTransaction()) {
                    return;
                }
                $event = match (http_response_code()) {
                    401 => 'session_diag_401',
                    403 => 'session_diag_403',
                    default => 'session_diag',
                };
                auth_audit_log_record($event, AUTH_AUDIT_DIAGNOSTIC_REASONS[$reason], $subjectId, null, $reason);
            } catch (Throwable) {
                auth_audit_log_report_write_failure();
            }
        });
    } catch (Throwable) {
        auth_audit_log_report_write_failure();
    }
}

/** @return list<string> */
function auth_audit_log_allowed_events(): array
{
    return [
        'login',
        'logout',
        'two_factor',
        'recovery_code',
        'totp_begin',
        'totp_provisioning',
        'totp_enable',
        'totp_disable',
        'recovery_codes_generate',
        'password_change',
        'email_change',
        'session_revoke',
        'session_revoke_others',
        'step_up',
        ...AUTH_AUDIT_DIAGNOSTIC_EVENTS,
    ];
}

/** @return list<string> */
function auth_audit_log_allowed_methods(): array
{
    return [
        'password',
        'remember',
        'totp',
        'recovery',
        'password+totp',
        'password+recovery',
        'remember+totp',
        'remember+recovery',
        'single',
        'others',
    ];
}

function auth_audit_log_identity_hash(?string $email): ?string
{
    if (!is_string($email) || !auth_email_is_valid($email)) {
        return null;
    }
    $identity = auth_identity_key($email);
    return preg_match('/\A[a-f0-9]{64}\z/D', $identity) === 1 ? $identity : null;
}

function auth_audit_log_client_label(?string $userAgent = null): string
{
    if (function_exists('auth_session_registry_client_label')) {
        return auth_session_registry_client_label($userAgent);
    }
    return 'Browser / 端末';
}

/** Store only a keyed digest of REMOTE_ADDR. Raw IP addresses never enter the audit table. */
function auth_audit_log_ip_hash(?string $ipAddress = null): ?string
{
    $ipAddress ??= isset($_SERVER['REMOTE_ADDR']) && is_string($_SERVER['REMOTE_ADDR'])
        ? $_SERVER['REMOTE_ADDR']
        : '';
    $ipAddress = trim($ipAddress);
    if ($ipAddress === '' || filter_var($ipAddress, FILTER_VALIDATE_IP) === false) {
        return null;
    }
    return hash_hmac('sha256', 'auth-audit-ip:v1:' . $ipAddress, (string) INI_HASH_KEY);
}

/** Report one fixed diagnostic per request without leaking event/identity/exception details. */
function auth_audit_log_report_write_failure(): void
{
    static $reported = false;
    if ($reported) {
        return;
    }
    $reported = true;
    // A failing diagnostic sink must never break the primary action.
    try {
        @error_log('Authentication audit write failed.');
    } catch (Throwable) {
        // Preserve best-effort semantics even with a custom PHP error handler.
    }
}

/**
 * Best-effort Security Activity write.
 *
 * Authentication and account changes must never fail merely because the audit
 * table is temporarily unavailable. No Password, OTP, Recovery Code, TOTP
 * Secret, encryption key, raw Session ID, full User-Agent, or raw IP is accepted.
 */
function auth_audit_log_record(
    string $event,
    string $result,
    ?int $userId = null,
    ?string $identityHash = null,
    ?string $method = null
): bool {
    if (!in_array($event, auth_audit_log_allowed_events(), true)) {
        return false;
    }
    if (!in_array($result, ['success', 'failure'], true)) {
        return false;
    }
    if ($userId !== null && $userId <= 0) {
        $userId = null;
    }
    if ($identityHash !== null && preg_match('/\A[a-f0-9]{64}\z/D', $identityHash) !== 1) {
        $identityHash = null;
    }
    $diagnostic = in_array($event, AUTH_AUDIT_DIAGNOSTIC_EVENTS, true);
    if ($diagnostic) {
        if ($userId === null || $identityHash !== null || $method === null
            || (AUTH_AUDIT_DIAGNOSTIC_REASONS[$method] ?? null) !== $result) {
            return false;
        }
    } elseif ($method !== null && !in_array($method, auth_audit_log_allowed_methods(), true)) {
        $method = null;
    }

    try {
        // Resolve a uniquely active target at event time, not when displaying it.
        // This is the subject of a failed attempt, never an authenticated actor.
        if ($userId === null && $identityHash !== null && $event === 'login' && $result === 'failure') {
            $userId = auth_audit_log_target_user_id($identityHash);
        }
        $stmt = conn_db()->prepare(
            'INSERT INTO ' . db_table_identifier('auth_audit_log') . ' ('
            . 'auth_audit_log_user_id, auth_audit_log_identity_hash, auth_audit_log_event, '
            . 'auth_audit_log_result, auth_audit_log_method, auth_audit_log_client_label, '
            . 'auth_audit_log_ip_hash, auth_audit_log_created_at'
            . ') VALUES ('
            . ':user_id, :identity_hash, :event, :result, :method, :client_label, :ip_hash, :created_at'
            . ')'
        );
        $stmt->execute([
            ':user_id' => $userId,
            ':identity_hash' => $identityHash,
            ':event' => $event,
            ':result' => $result,
            ':method' => $method,
            ':client_label' => auth_audit_log_client_label(),
            ':ip_hash' => $diagnostic ? null : auth_audit_log_ip_hash(),
            ':created_at' => date('Y-m-d H:i:s'),
        ]);
        if ($stmt->rowCount() === 1) {
            return true;
        }
        auth_audit_log_report_write_failure();
        return false;
    } catch (Throwable) {
        // Keep the primary authentication/security action available if the
        // additive audit table has not yet been migrated or is temporarily down.
        auth_audit_log_report_write_failure();
        return false;
    }
}

/** Resolve only a unique active target from the already keyed identity. */
function auth_audit_log_target_user_id(string $identityHash): ?int
{
    $stmt = conn_db()->prepare(
        'SELECT user_id FROM ' . db_table_identifier('user_info') . ' '
        . 'WHERE user_email = :identity_hash AND user_flag = 0 LIMIT 2'
    );
    $stmt->execute([':identity_hash' => $identityHash]);
    $first = $stmt->fetchColumn();
    $second = $stmt->fetchColumn();
    return $first !== false && $second === false && (int) $first > 0 ? (int) $first : null;
}

/**
 * Recent owner-scoped Security Activity.
 * Use only the immutable subject user ID, never the currently owned email hash.
 * Historical unbound rows remain in the database but are not shown to a user.
 *
 * @return list<array{event:string,result:string,method:?string,client_label:string,created_at:string}>
 */
function auth_audit_log_list(int $userId, int $limit = AUTH_AUDIT_LOG_LIST_LIMIT, bool $diagnostics = false): array
{
    if ($userId <= 0) {
        return [];
    }
    $limit = max(1, min($diagnostics ? AUTH_AUDIT_DIAGNOSTIC_LIMIT : AUTH_AUDIT_LOG_LIST_LIMIT, $limit));
    $sql = 'SELECT auth_audit_log_event, auth_audit_log_result, auth_audit_log_method, '
        . 'auth_audit_log_client_label, auth_audit_log_created_at '
        . 'FROM ' . db_table_identifier('auth_audit_log') . ' '
        . 'WHERE auth_audit_log_user_id = :user_id '
        . 'AND auth_audit_log_event ' . ($diagnostics ? 'IN' : 'NOT IN') . ' (:diag, :diag401, :diag403)';
    $params = [':user_id' => $userId] + array_combine([':diag', ':diag401', ':diag403'], AUTH_AUDIT_DIAGNOSTIC_EVENTS);
    $sql .= ' ORDER BY auth_audit_log_id DESC LIMIT ' . $limit;

    $stmt = conn_db()->prepare($sql);
    $stmt->execute($params);

    $events = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        if (!is_array($row)) {
            continue;
        }
        $event = (string) ($row['auth_audit_log_event'] ?? '');
        $result = (string) ($row['auth_audit_log_result'] ?? '');
        $method = $row['auth_audit_log_method'] ?? null;
        if (!in_array($event, auth_audit_log_allowed_events(), true)
            || !in_array($result, ['success', 'failure'], true)) {
            continue;
        }
        if (in_array($event, AUTH_AUDIT_DIAGNOSTIC_EVENTS, true) !== $diagnostics) {
            continue;
        }
        if ($diagnostics && (!is_string($method) || (AUTH_AUDIT_DIAGNOSTIC_REASONS[$method] ?? null) !== $result)) {
            continue;
        }
        $events[] = [
            'event' => $event,
            'result' => $result,
            'method' => is_string($method) && ($diagnostics || in_array($method, auth_audit_log_allowed_methods(), true)) ? $method : null,
            'client_label' => substr((string) ($row['auth_audit_log_client_label'] ?? 'Browser / 端末'), 0, 120),
            'created_at' => (string) ($row['auth_audit_log_created_at'] ?? ''),
        ];
    }
    return $events;
}
