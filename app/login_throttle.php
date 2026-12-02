<?php

declare(strict_types=1);

function login_throttle_directory(): string
{
    return dirname(__DIR__) . '/var/security/login-throttle';
}

function login_throttle_prepare_directory(): string
{
    $directory = login_throttle_directory();
    if (is_link($directory)) {
        throw new RuntimeException('Login throttle storage must not be a symlink.');
    }
    if (!is_dir($directory)) {
        if (!@mkdir($directory, 0700, true) && !is_dir($directory)) {
            throw new RuntimeException('Unable to create login throttle storage.');
        }
    }

    if (!is_writable($directory)) {
        throw new RuntimeException('Login throttle storage is not writable.');
    }

    return $directory;
}

function login_throttle_key(string $scope, string $value): string
{
    return hash_hmac('sha256', $scope . "\0" . $value, (string) INI_HASH_KEY);
}

function login_throttle_path(string $scope, string $value): string
{
    return login_throttle_prepare_directory() . '/' . login_throttle_key($scope, $value) . '.json';
}

/**
 * Atomically read/modify/write one throttle bucket.
 *
 * @param callable(array{failures:list<int>,blocked_until:int}):array{failures:list<int>,blocked_until:int} $mutator
 * @return array{failures:list<int>,blocked_until:int}
 */
function login_throttle_mutate(string $scope, string $value, callable $mutator): array
{
    $path = login_throttle_path($scope, $value);
    if (is_link($path)) {
        throw new RuntimeException('Login throttle state must not be a symlink.');
    }
    $oldUmask = umask(0077);
    try {
        $handle = @fopen($path, 'c+');
    } finally {
        umask($oldUmask);
    }
    if ($handle === false) {
        throw new RuntimeException('Unable to open login throttle state.');
    }

    try {
        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Unable to lock login throttle state.');
        }

        rewind($handle);
        // Refuse damaged state rather than silently resetting the attempt budget.
        $raw = stream_get_contents($handle, 262145);
        if (!is_string($raw) || strlen($raw) > 262144) {
            throw new RuntimeException('Login throttle state is unavailable.');
        }
        $decoded = $raw !== '' ? json_decode($raw, true) : ['failures' => [], 'blocked_until' => 0];
        if (!is_array($decoded) || !is_array($decoded['failures'] ?? null) || !is_int($decoded['blocked_until'] ?? null)) {
            throw new RuntimeException('Login throttle state is invalid.');
        }
        $state = [
            'failures' => is_array($decoded['failures'] ?? null)
                ? array_values(array_map('intval', $decoded['failures']))
                : [],
            'blocked_until' => (int) ($decoded['blocked_until'] ?? 0),
        ];

        $state = $mutator($state);
        rewind($handle);
        $payload = json_encode($state, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        if (!ftruncate($handle, 0) || fwrite($handle, $payload) !== strlen($payload) || !fflush($handle)) {
            throw new RuntimeException('Unable to persist login throttle state.');
        }
        flock($handle, LOCK_UN);
        return $state;
    } finally {
        fclose($handle);
    }
}


/**
 * Reserve an attempt before expensive credential verification. The original
 * failure counters remain for policy/backward compatibility. This independent
 * admission bucket closes the status/record-failure concurrency window.
 * Counts all admitted attempts; never records credentials or raw identifiers.
 */
function login_throttle_reserve_attempt(string $scope, string $value, int $maximum, int $window, int $blockSeconds, int $now): array
{
    $admitted = false;
    $state = login_throttle_mutate($scope, $value, static function (array $state) use ($maximum, $window, $blockSeconds, $now, &$admitted): array {
        if ($state['blocked_until'] > $now) {
            return $state;
        }
        if ($state['blocked_until'] > 0) {
            $state = ['failures' => [], 'blocked_until' => 0];
        }
        $state['failures'] = array_values(array_filter(
            $state['failures'], static fn(int $ts): bool => $ts >= ($now - $window) && $ts <= $now
        ));
        if (count($state['failures']) >= $maximum) {
            $state['blocked_until'] = $now + $blockSeconds;
            return $state;
        }
        $state['failures'][] = $now;
        if (count($state['failures']) >= $maximum) {
            $state['blocked_until'] = $now + $blockSeconds;
        }
        $admitted = true;
        return $state;
    });
    return ['blocked' => !$admitted, 'retry_after' => $admitted ? 0 : max(1, $state['blocked_until'] - $now)];
}

function login_throttle_reset_pair(string $scope, string $value): void
{
    // Do not unlink an inode which may still be locked by another worker.
    login_throttle_mutate($scope, $value, static fn(array $state): array => ['failures' => [], 'blocked_until' => 0]);
}

/** @return array{blocked:bool,retry_after:int} */
function login_throttle_status(string $identityKey, string $ipAddress, ?int $now = null, bool $reserve = false): array
{
    $now ??= time();
    $pairValue = $identityKey . "\0" . $ipAddress;
    if ($reserve) {
        // IP first: a blocked IP cannot create unbounded new pair-state files.
        $ipAdmission = login_throttle_reserve_attempt('attempt-ip', $ipAddress, LOGIN_RATE_MAX_IP, LOGIN_RATE_WINDOW, LOGIN_RATE_BLOCK_SECONDS, $now);
        if ($ipAdmission['blocked']) { return $ipAdmission; }
        $pairAdmission = login_throttle_reserve_attempt('attempt-pair', $pairValue, LOGIN_RATE_MAX_PAIR, LOGIN_RATE_WINDOW, LOGIN_RATE_BLOCK_SECONDS, $now);
        if ($pairAdmission['blocked']) { return $pairAdmission; }
    }

    $pair = login_throttle_mutate('pair', $pairValue, static function (array $state) use ($now): array {
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn(int $timestamp): bool => $timestamp >= ($now - LOGIN_RATE_WINDOW)
        ));
        if ($state['blocked_until'] <= $now) {
            $state['blocked_until'] = 0;
        }
        return $state;
    });

    $ip = login_throttle_mutate('ip', $ipAddress, static function (array $state) use ($now): array {
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn(int $timestamp): bool => $timestamp >= ($now - LOGIN_RATE_WINDOW)
        ));
        if ($state['blocked_until'] <= $now) {
            $state['blocked_until'] = 0;
        }
        return $state;
    });

    $blockedUntil = max($pair['blocked_until'], $ip['blocked_until']);
    return [
        'blocked' => $blockedUntil > $now,
        'retry_after' => max(0, $blockedUntil - $now),
    ];
}

function login_throttle_record_failure(string $identityKey, string $ipAddress, ?int $now = null): void
{
    $now ??= time();
    $pairValue = $identityKey . "\0" . $ipAddress;

    login_throttle_record_bucket('pair', $pairValue, LOGIN_RATE_MAX_PAIR, $now);
    login_throttle_record_bucket('ip', $ipAddress, LOGIN_RATE_MAX_IP, $now);
}

function login_throttle_record_bucket(string $scope, string $value, int $maximum, int $now): void
{
    login_throttle_mutate($scope, $value, static function (array $state) use ($now, $maximum): array {
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn(int $timestamp): bool => $timestamp >= ($now - LOGIN_RATE_WINDOW)
        ));
        $state['failures'][] = $now;
        $state['failures'] = array_slice($state['failures'], -$maximum);
        if (count($state['failures']) >= $maximum) {
            $state['blocked_until'] = max($state['blocked_until'], $now + LOGIN_RATE_BLOCK_SECONDS);
        }
        return $state;
    });
}

function login_throttle_record_success(string $identityKey, string $ipAddress): void
{
    $pairValue = $identityKey . "\0" . $ipAddress;
    login_throttle_reset_pair('pair', $pairValue);
    login_throttle_reset_pair('attempt-pair', $pairValue);
}

/**
 * Consume one registration attempt for an IP address.
 *
 * Registration uses an IP-only bucket intentionally: the goal is to limit
 * automated account creation without persisting submitted email addresses.
 * Successful registrations are also counted so the control cannot be bypassed
 * by creating many valid accounts.
 *
 * @return array{allowed:bool,retry_after:int}
 */
function registration_throttle_consume(string $ipAddress, ?int $now = null): array
{
    $now ??= time();
    $allowed = true;
    $retryAfter = 0;

    login_throttle_mutate('registration-ip', $ipAddress, static function (array $state) use ($now, &$allowed, &$retryAfter): array {
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn(int $timestamp): bool => $timestamp >= ($now - REGISTRATION_RATE_WINDOW)
        ));

        if ($state['blocked_until'] > $now) {
            $allowed = false;
            $retryAfter = $state['blocked_until'] - $now;
            return $state;
        }

        $state['blocked_until'] = 0;
        if (count($state['failures']) >= REGISTRATION_RATE_MAX_IP) {
            $state['blocked_until'] = $now + REGISTRATION_RATE_BLOCK_SECONDS;
            $allowed = false;
            $retryAfter = REGISTRATION_RATE_BLOCK_SECONDS;
            return $state;
        }

        $state['failures'][] = $now;
        return $state;
    });

    return [
        'allowed' => $allowed,
        'retry_after' => max(0, $retryAfter),
    ];
}


// V1.32-C: second-factor attempts use separate buckets from password Login.
function auth_2fa_throttle_identity(int $userId): string
{
    if ($userId <= 0) {
        throw new InvalidArgumentException('A positive user id is required for 2FA throttle.');
    }
    return hash_hmac('sha256', 'auth-2fa' . "\0" . (string) $userId, (string) INI_HASH_KEY);
}

/** @return array{blocked:bool,retry_after:int} */
function auth_2fa_throttle_status(int $userId, string $ipAddress, ?int $now = null, bool $reserve = false): array
{
    $now ??= time();
    $identity = auth_2fa_throttle_identity($userId);
    $pairValue = $identity . "\0" . $ipAddress;
    if ($reserve) {
        $ipAdmission = login_throttle_reserve_attempt('2fa-attempt-ip', $ipAddress, AUTH_2FA_RATE_MAX_IP, AUTH_2FA_RATE_WINDOW, AUTH_2FA_RATE_BLOCK_SECONDS, $now);
        if ($ipAdmission['blocked']) { return $ipAdmission; }
        $pairAdmission = login_throttle_reserve_attempt('2fa-attempt-pair', $pairValue, AUTH_2FA_RATE_MAX_PAIR, AUTH_2FA_RATE_WINDOW, AUTH_2FA_RATE_BLOCK_SECONDS, $now);
        if ($pairAdmission['blocked']) { return $pairAdmission; }
    }

    $prune = static function (array $state) use ($now): array {
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn(int $timestamp): bool => $timestamp >= ($now - AUTH_2FA_RATE_WINDOW)
        ));
        if ($state['blocked_until'] <= $now) {
            $state['blocked_until'] = 0;
        }
        return $state;
    };

    $pair = login_throttle_mutate('2fa-pair', $pairValue, $prune);
    $ip = login_throttle_mutate('2fa-ip', $ipAddress, $prune);
    $blockedUntil = max($pair['blocked_until'], $ip['blocked_until']);
    return [
        'blocked' => $blockedUntil > $now,
        'retry_after' => max(0, $blockedUntil - $now),
    ];
}

function auth_2fa_throttle_record_failure(int $userId, string $ipAddress, ?int $now = null): void
{
    $now ??= time();
    $identity = auth_2fa_throttle_identity($userId);
    auth_2fa_throttle_record_bucket('2fa-pair', $identity . "\0" . $ipAddress, AUTH_2FA_RATE_MAX_PAIR, $now);
    auth_2fa_throttle_record_bucket('2fa-ip', $ipAddress, AUTH_2FA_RATE_MAX_IP, $now);
}

function auth_2fa_throttle_record_bucket(string $scope, string $value, int $maximum, int $now): void
{
    login_throttle_mutate($scope, $value, static function (array $state) use ($now, $maximum): array {
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn(int $timestamp): bool => $timestamp >= ($now - AUTH_2FA_RATE_WINDOW)
        ));
        $state['failures'][] = $now;
        $state['failures'] = array_slice($state['failures'], -$maximum);
        if (count($state['failures']) >= $maximum) {
            $state['blocked_until'] = max($state['blocked_until'], $now + AUTH_2FA_RATE_BLOCK_SECONDS);
        }
        return $state;
    });
}

function auth_2fa_throttle_record_success(int $userId, string $ipAddress): void
{
    $identity = auth_2fa_throttle_identity($userId);
    $pairValue = $identity . "\0" . $ipAddress;
    login_throttle_reset_pair('2fa-pair', $pairValue);
    login_throttle_reset_pair('2fa-attempt-pair', $pairValue);
}
