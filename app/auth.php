<?php

declare(strict_types=1);

const AUTH_FORM_TRAP_FIELD = 'contact_reference';

/** Treat a scalar value or malformed array as a filled form trap without logging its content. */
function auth_form_trap_is_filled(mixed $value): bool
{
    if (is_array($value) || is_object($value)) {
        return true;
    }
    return is_string($value) && trim($value) !== '';
}

/** Normalize the login identifier used by the Secure Baseline. */
function auth_normalize_email(string $email): string
{
    return strtolower(trim($email));
}

function auth_email_is_valid(string $email): bool
{
    $normalized = auth_normalize_email($email);
    return $normalized !== ''
        && strlen($normalized) <= 254
        && filter_var($normalized, FILTER_VALIDATE_EMAIL) !== false;
}

/** Store only a deterministic keyed identity, not the raw email address. */
function auth_identity_key(string $email): string
{
    $normalized = auth_normalize_email($email);
    return hash_hmac('sha256', $normalized, (string) INI_HASH_KEY);
}

function auth_password_is_valid_for_registration(string $password): bool
{
    // PASSWORD_DEFAULT is bcrypt on the supported PHP 8.1–8.4 matrix.
    // Reject a new credential before hashing if bcrypt would truncate it.
    // Count Unicode code points for the minimum; keep the byte ceiling.
    $bytes = strlen($password);
    if ($bytes > min(72, AUTH_PASSWORD_MAX_LENGTH) || strpos($password, "\0") !== false) {
        return false;
    }
    $characters = preg_match_all('/./us', $password);
    return $characters !== false && $characters >= AUTH_PASSWORD_MIN_LENGTH
        && !auth_context_password_is_blocked($password)
        && !auth_common_password_is_blocked($password);
}

/**
 * Product-specific weak words, case-insensitive with separator/digit variants.
 * New writes only; do not reject existing passwords at login or normalize the
 * actual password passed to password_hash(). Avoid substring bans on passphrases.
 */
function auth_context_password_is_blocked(string $password): bool
{
    $candidate = preg_replace('/[0-9\x20._!@#\x24%&*+\-]+/', '', strtolower($password));
    return in_array($candidate, ['iguguru', 'rssreader', 'rssreadermodernization', 'igugururssreader',
        'rssreaderiguguru', 'admin', 'administrator', 'root', 'password'], true);
}

/** Offline, non-secret corpus of common-password digests. Used for new writes only. */
function auth_common_password_is_blocked(string $password): bool
{
    static $digests = null;
    if ($digests === null) {
        $loaded = [];
        $files = [
            'common-passwords-8-11.sha256' => 8418,
            'common-passwords-12-plus.sha256' => 10493,
        ];
        foreach ($files as $name => $expected) {
            $path = __DIR__ . '/data/' . $name;
            // Exact bounded length; fail closed for missing or damaged runtime data.
            if (!is_file($path) || filesize($path) !== $expected * 65) {
                throw new RuntimeException('Common password policy data unavailable.');
            }
            $lines = file($path, FILE_IGNORE_NEW_LINES);
            if (!is_array($lines) || count($lines) !== $expected) {
                throw new RuntimeException('Common password policy data unavailable.');
            }
            foreach ($lines as $line) {
                if (preg_match('/\\A[a-f0-9]{64}\\z/D', $line) !== 1) {
                    throw new RuntimeException('Common password policy data invalid.');
                }
                $loaded[$line] = true;
            }
        }
        $digests = $loaded;
    }
    return isset($digests[hash('sha256', $password)]);
}

function auth_password_hash(string $password): string
{
    $hash = password_hash($password, PASSWORD_DEFAULT);
    if (!is_string($hash) || $hash === '') {
        throw new RuntimeException('Unable to hash the password.');
    }
    return $hash;
}

function auth_is_password_hash(string $stored): bool
{
    $info = password_get_info($stored);
    return isset($info['algo']) && $info['algo'] !== null && $info['algo'] !== 0;
}

/**
 * @return array{ok:bool,user_id?:int,reason?:string}
 */
function auth_authenticate(string $email, string $password): array
{
    if (!auth_email_is_valid($email) || $password === '' || strlen($password) > AUTH_PASSWORD_MAX_LENGTH || strpos($password, "\0") !== false) {
        auth_dummy_password_verify($password);
        return ['ok' => false, 'reason' => 'invalid_credentials'];
    }

    $identity = auth_identity_key($email);
    $users = find_active_users_by_identity($identity);

    if (count($users) !== 1) {
        auth_dummy_password_verify($password);
        return ['ok' => false, 'reason' => count($users) > 1 ? 'ambiguous_identity' : 'invalid_credentials'];
    }

    $user = $users[0];
    $stored = (string) ($user['user_password'] ?? '');
    if (!auth_is_password_hash($stored) || !password_verify($password, $stored)) {
        return ['ok' => false, 'reason' => 'invalid_credentials'];
    }

    $userId = (int) ($user['user_id'] ?? 0);
    if ($userId <= 0) {
        return ['ok' => false, 'reason' => 'invalid_credentials'];
    }

    if (password_needs_rehash($stored, PASSWORD_DEFAULT)) {
        update_user_password_hash($userId, auth_password_hash($password));
    }

    return ['ok' => true, 'user_id' => $userId];
}

function auth_dummy_password_verify(string $password): void
{
    static $dummyHash = null;
    if (!is_string($dummyHash)) {
        $dummyHash = auth_password_hash('dummy-password-value-never-used-for-login');
    }
    // Invalid input must not reach bcrypt with an embedded NUL or huge input.
    $candidate = strlen($password) <= 72 && strpos($password, "\0") === false ? $password : 'invalid-password-input';
    password_verify($candidate, $dummyHash);
}

/**
 * @return array{ok:bool,user_id?:int,reason?:string}
 */
function auth_register(string $email, string $password): array
{
    if (!REGISTRATION_ENABLED) {
        return ['ok' => false, 'reason' => 'registration_disabled'];
    }
    if (!auth_email_is_valid($email)) {
        return ['ok' => false, 'reason' => 'invalid_email'];
    }
    if (!auth_password_is_valid_for_registration($password)) {
        return ['ok' => false, 'reason' => 'invalid_password'];
    }

    $identity = auth_identity_key($email);
    if (user_identity_exists($identity)) {
        return ['ok' => false, 'reason' => 'identity_exists'];
    }

    $userId = entry_user($identity, auth_password_hash($password));
    return ['ok' => true, 'user_id' => $userId];
}

/** Stable non-secret key used before validation for login rate limiting. */
function auth_throttle_identity(string $email): string
{
    return hash_hmac('sha256', auth_normalize_email($email), (string) INI_HASH_KEY);
}
