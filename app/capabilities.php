<?php
declare(strict_types=1);

/** Installation-managed grants never replace resource ownership. */
function app_capability_allowed(int $userId, string $capability): bool
{
    if ($userId <= 0) { return false; }
    if ($capability === 'core') { return true; }
    if ($capability === 'openai') {
        return app_validate_positive_int(app_env('APP_OPENAI_USER_ID')) === $userId;
    }
    $key = match ($capability) {
        'mail' => 'APP_MAIL_ALLOWED_USER_IDS',
        'remote' => 'APP_REMOTE_ALLOWED_USER_IDS',
        default => null,
    };
    if ($key === null) { return false; }
    // Unset preserves existing deployments. Explicit "none" denies all.
    // An explicitly empty/invalid value is not an implicit wildcard.
    $raw = getenv($key);
    if ($raw === false) {
        $local = app_local_config();
        $raw = array_key_exists($key, $local) ? $local[$key] : '*';
    }
    if (!is_string($raw)) { return false; }
    $value = trim($raw);
    if ($value === '*') { return true; }
    if ($value === 'none' || $value === '' || strlen($value) > 8192) { return false; }
    $allowed = false;
    foreach (explode(',', $value) as $id) {
        $id = trim($id);
        if (preg_match('/\A[1-9][0-9]*\z/D', $id) !== 1) { return false; }
        $parsed = app_validate_positive_int($id);
        if ($parsed === null || (string) $parsed !== $id) { return false; }
        $allowed = $allowed || $parsed === $userId;
    }
    return $allowed;
}

function app_api_capability(string $action): string
{
    return match (true) {
        str_starts_with($action, 'widget.openai.') => 'openai',
        str_starts_with($action, 'mail.') => 'mail',
        str_starts_with($action, 'remote.') => 'remote',
        default => 'core',
    };
}

/** Server-rendered UI hint only, not an authorization decision. */
function app_capability_meta(?int $userId): string
{
    if ($userId === null) { return ''; }
    return '<meta name="app-capability-mail" content="' . (app_capability_allowed($userId, 'mail') ? '1' : '0')
        . '"><meta name="app-capability-remote" content="' . (app_capability_allowed($userId, 'remote') ? '1' : '0') . '">';
}
