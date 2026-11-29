<?php
declare(strict_types=1);

/**
 * Optional read-only retired keys. Existing active key settings remain authoritative.
 * Configuration uses a JSON object of key ID => base64 key, scoped to each purpose.
 */
function app_crypto_read_key(string $activeId, string $activeEncoded, string $setting, string $requestedId, callable $decode): string
{
    if (preg_match('/\A[A-Za-z0-9_-]{1,32}\z/D', $requestedId) !== 1) {
        throw new RuntimeException('key_mismatch');
    }
    if (hash_equals($activeId, $requestedId)) {
        return $decode($activeEncoded);
    }
    $raw = function_exists('app_env') ? app_env($setting, '') : (getenv($setting) ?: '');
    if (!is_string($raw) || $raw === '' || strlen($raw) > 8192) {
        throw new RuntimeException('key_mismatch');
    }
    $ring = json_decode($raw);
    if (!$ring instanceof stdClass || count(get_object_vars($ring)) > 16) {
        throw new RuntimeException('keyring_invalid');
    }
    foreach ($ring as $id => $encoded) {
        if (preg_match('/\A[A-Za-z0-9_-]{1,32}\z/D', (string) $id) !== 1
            || hash_equals($activeId, (string) $id) || !is_string($encoded)) {
            throw new RuntimeException('keyring_invalid');
        }
    }
    if (!property_exists($ring, $requestedId)) {
        throw new RuntimeException('key_mismatch');
    }
    $key = $decode($ring->{$requestedId});
    $active = $decode($activeEncoded);
    try {
        if (hash_equals($active, $key)) {
            sodium_memzero($key);
            throw new RuntimeException('keyring_invalid');
        }
        return $key;
    } finally {
        sodium_memzero($active);
    }
}
