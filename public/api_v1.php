<?php

declare(strict_types=1);

define('APP_RESPONSE_FORMAT', 'json');

require_once dirname(__DIR__) . '/app/communication_log.php';
AppCommunicationLog::start();

require_once dirname(__DIR__) . '/app/bootstrap.php';
require_once dirname(__DIR__) . '/app/api_rate_limit.php';
require_once dirname(__DIR__) . '/app/api.php';
require_once dirname(__DIR__) . '/app/calendar_exception.php';
require_once dirname(__DIR__) . '/app/api/account_totp.php';
require_once dirname(__DIR__) . '/app/api/account_security.php';
require_once dirname(__DIR__) . '/app/api/account_session.php';
require_once dirname(__DIR__) . '/app/stock_state.php';
require_once dirname(__DIR__) . '/app/camera_video.php';
require_once dirname(__DIR__) . '/app/api/all_rss_recent.php';
require_once dirname(__DIR__) . '/app/api/info_board.php';
require_once dirname(__DIR__) . '/app/remote_file/remote_bootstrap.php';

// V1.9-C R2: Mail dependencies are loaded at the API boundary so the V1.8
// bootstrap/api core does not need to be rewritten just to enable Mail Widget.
$composerAutoload = dirname(__DIR__) . '/vendor/autoload.php';
if (is_file($composerAutoload)) {
    require_once $composerAutoload;
}

require_once dirname(__DIR__) . '/app/mail/mail_crypto.php';
require_once dirname(__DIR__) . '/app/mail/mail_target.php';
require_once dirname(__DIR__) . '/app/mail/mail_account.php';
require_once dirname(__DIR__) . '/app/mail/mail_google_oauth.php';
require_once dirname(__DIR__) . '/app/mail/mail_client.php';
require_once dirname(__DIR__) . '/app/mail/mail_message.php';
require_once dirname(__DIR__) . '/app/mail/mail_service.php';
require_once dirname(__DIR__) . '/app/mail/mail_api.php';
require_once dirname(__DIR__) . '/app/mail/mail_widget.php';
require_once dirname(__DIR__) . '/app/mail/mail_received_attachment.php';

function api_emit(array $response): never
{
    $status = isset($response['status']) ? (int) $response['status'] : 500;
    $body = isset($response['body']) && is_array($response['body'])
        ? $response['body']
        : ['ok' => false, 'error' => ['code' => 'internal_error', 'message' => 'Internal server error.']];

    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    if (app_session_is_authenticated()) {
        $csrfToken = app_csrf_current_token();
        if ($csrfToken !== null) {
            header('X-CSRF-Token: ' . $csrfToken);
        }
    }
    app_send_no_store_headers();
    $encoded = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
    AppCommunicationLog::response($status, $encoded === false
        ? ['ok' => false, 'error' => ['code' => 'response_encoding']] : $body);
    echo $encoded;
    exit;
}

/** @return array{status:int,body:array<string,mixed>} */
function api_mail_account_dispatch(string $action, int $userId, array $input): array
{
    return match ($action) {
        'mail.account.list' => api_mail_account_list($userId, $input),
        'mail.account.create' => api_mail_account_create($userId, $input),
        'mail.account.update' => api_mail_account_update($userId, $input),
        'mail.account.delete' => api_mail_account_delete($userId, $input),
        'mail.account.test' => api_mail_account_test($userId, $input),
        default => api_error('unknown_action', 'Unknown API action.', 400),
    };
}

/** @return array{status:int,body:array<string,mixed>} */
function api_mail_message_dispatch(string $action, int $userId, array $input, array $files = []): array
{
    return match ($action) {
        'mail.message.send' => api_mail_message_send($userId, $input, $files),
        'mail.message.reply.context' => api_mail_message_reply_context($userId, $input),
        'mail.message.attachments' => api_mail_received_attachment_list($userId, $input),
        default => api_error('unknown_action', 'Unknown API action.', 400),
    };
}

/**
 * Account credential changes rotate the authenticated session and issue a new
 * CSRF token, so only those actions must keep the file-backed session open.
 */
function api_action_requires_open_session(string $action): bool
{
    return in_array($action, [
        'account.email.update',
        'account.password.update',
        'account.security.stepup.verify',
        'account.security.totp.disable',
        'mail.oauth.google.begin',
    ], true);
}

function api_request_content_length(): ?int
{
    $raw = $_SERVER['CONTENT_LENGTH'] ?? null;
    if (!is_string($raw) && !is_int($raw)) {
        return null;
    }

    $raw = trim((string) $raw);
    if ($raw === '' || preg_match('/^[0-9]{1,20}$/', $raw) !== 1) {
        return null;
    }

    $length = (int) $raw;
    return $length >= 0 ? $length : null;
}

app_session_start();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Allow: POST');
    api_emit(api_error('method_not_allowed', 'POST is required.', 405));
}

$userId = app_session_user_id();
if ($userId === null) {
    api_emit(api_error('unauthenticated', 'Authentication is required.', 401));
}

$csrfToken = isset($_POST['csrf_token']) && is_string($_POST['csrf_token']) ? $_POST['csrf_token'] : null;
if (!app_csrf_is_valid($csrfToken)) {
    api_emit(api_error('csrf_invalid', 'CSRF validation failed.', 403));
}

$action = isset($_POST['action']) && is_string($_POST['action']) ? trim($_POST['action']) : '';
if ($action === '' || strlen($action) > 64 || (preg_match('/^[a-z]+(?:\.[a-z]+)+$/', $action) !== 1 && $action !== 'account.session.revoke_others')) {
    api_emit(api_error('invalid_request', 'A valid action is required.', 400));
}

AppCommunicationLog::action($action);
$contentLength = api_request_content_length();
$contentType = isset($_SERVER['CONTENT_TYPE']) && is_string($_SERVER['CONTENT_TYPE'])
    ? strtolower(trim($_SERVER['CONTENT_TYPE']))
    : '';
$mailMultipart = $action === 'mail.message.send' && str_starts_with($contentType, 'multipart/form-data');
$openaiMultipart = $action === 'widget.openai.send' && str_starts_with($contentType, 'multipart/form-data');
$maxRequestBytes = $mailMultipart ? mail_attachment_http_request_max_bytes() : APP_API_MAX_REQUEST_BYTES;
if ($openaiMultipart) {
    $maxRequestBytes = OPENAI_WIDGET_ATTACHMENT_MAX_BYTES + 65536;
}
// ICS transfer alone accepts a bounded multipart text field (no file persistence).
if (in_array($action, ['calendar.transfer.preview', 'calendar.transfer.import'], true)
    && str_starts_with($contentType, 'multipart/form-data')) {
    $maxRequestBytes = CALENDAR_TRANSFER_MAX_BYTES + 65536;
}
if ($contentLength !== null && $contentLength > $maxRequestBytes) {
    api_emit(api_error('request_too_large', 'Request body is too large.', 413));
}

try {
    $capability = app_api_capability($action);
    if (!app_capability_allowed($userId, $capability)) {
        api_emit($capability === 'openai'
            ? api_error('not_found', 'GPT Widgetを利用できません。', 404)
            : api_error('feature_forbidden', 'This feature is not enabled for this account.', 403));
    }

    // Count only authenticated, CSRF-valid, size-checked requests. The shared
    // per-user buckets cannot be evaded by opening additional browser sessions.
    $rateLimit = api_rate_limit_consume($userId, $action);
    if (!$rateLimit['allowed']) {
        header('Retry-After: ' . (string) $rateLimit['retry_after']);
        // This response is emitted before the action handler can perform side effects.
        header('X-Dashboard-Retry-Safe: pre-dispatch');
        api_emit(api_error('rate_limited', 'Too many requests. Please try again later.', 429));
    }

    // V1.17.1-A/E: authentication and CSRF are already fixed above. Release
    // the file-session lock before DB/outbound I/O so parallel Dashboard
    // requests do not queue behind a slow RSS, Mail, Weather, or other
    // external fetch. Keep the release inside the API exception boundary so a
    // rare session_write_close() failure still returns the normal JSON error.
    if (!api_action_requires_open_session($action)) {
        app_session_release();
    }

    if (str_starts_with($action, 'camera.widget.')) {
        api_emit(camera_video_api_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'mail.account.')) {
        api_emit(api_mail_account_dispatch($action, $userId, $_POST));
    }
    if ($action === 'mail.oauth.google.begin') {
        api_emit(api_mail_google_oauth_begin($userId));
    }
    if (str_starts_with($action, 'mail.message.')) {
        if ($action === 'mail.message.attachment.download') {
            mail_received_attachment_download_emit($userId, $_POST);
        }
        api_emit(api_mail_message_dispatch($action, $userId, $_POST, $_FILES));
    }
    if (str_starts_with($action, 'mail.widget.')) {
        api_emit(api_mail_widget_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'widget.allrss.')) {
        api_emit(api_all_rss_recent_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'widget.infoboard.')) {
        api_emit(api_info_board_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'widget.openai.')) {
        require_once dirname(__DIR__) . '/app/api/openai_widget.php';
        api_emit(api_openai_widget_dispatch($action, $userId, $_POST, null, $_FILES));
    }
    if (str_starts_with($action, 'stock.state.')) {
        api_emit(stock_state_api_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'remote.')) {
        api_emit(remote_api_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'account.session.')) {
        api_emit(api_account_session_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'account.security.')) {
        api_emit(api_account_security_dispatch($action, $userId, $_POST));
    }
    if (str_starts_with($action, 'account.totp.')) {
        api_emit(api_account_totp_dispatch($action, $userId, $_POST));
    }
    api_emit(api_dispatch($action, $userId, $_POST));
} catch (Throwable $exception) {
    try {
        $reference = bin2hex(random_bytes(6));
    } catch (Throwable) {
        $reference = substr(hash('sha256', uniqid('', true)), 0, 12);
    }

    AppCommunicationLog::reference($reference);
    // Never log arbitrary exception messages or filesystem paths: outbound
    // libraries may embed URLs, auth tokens, credentials, or user file names.
    error_log(sprintf(
        'API exception ref=%s action=%s user_id=%d class=%s',
        $reference,
        $action,
        $userId,
        $exception::class
    ));

    api_emit(api_error('internal_error', 'Internal server error. Reference: ' . $reference, 500));
}
