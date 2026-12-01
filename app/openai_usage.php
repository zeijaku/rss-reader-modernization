<?php

declare(strict_types=1);

/** Standard short-context rates in billionths of a USD per token (2026-12-01; 30-minute cache writes). */
function openai_usage_rates(): array
{
    return [
        'gpt-6.2-sol' => [2000, 100, 2500, 10000],
        'gpt-6.2-astra' => [8000, 400, 10000, 40000],
        'gpt-6.1-sol' => [2000, 100, 2500, 10000],
        'gpt-6.1-terra' => [1000, 50, 1250, 5000],
        'gpt-6-luna' => [100, 10, 125, 500],
    ];
}

function openai_usage_cost(string $model, string $responseBody): ?int
{
    $rates = openai_usage_rates();
    $response = json_decode($responseBody, true, 24);
    if (($response['service_tier'] ?? 'default') !== 'default') {
        return null;
    }
    $reportedModel = $response['model'] ?? $model;
    if (!is_string($reportedModel)) {
        return null;
    }
    $model = preg_replace('/-\d{4}-\d{2}-\d{2}$/D', '', $reportedModel) ?? $reportedModel;
    $retention = $response['prompt_cache_options']['ttl'] ?? '30m';
    if (!in_array($retention, ['30m', '12h'], true)) {
        return null;
    }
    $usage = $response['usage'] ?? [];
    $input = $usage['input_tokens'] ?? null;
    $output = $usage['output_tokens'] ?? null;
    $cached = $usage['input_tokens_details']['cached_tokens'] ?? 0;
    $writes = $usage['input_tokens_details']['cache_write_tokens'] ?? 0;
    foreach ([$input, $output, $cached, $writes] as $count) {
        if (!is_int($count) || $count < 0 || $count > 1050000) {
            return null;
        }
    }
    if (!isset($rates[$model]) || $cached + $writes > $input) {
        return null;
    }
    [$regularRate, $cachedRate, $writeRate, $outputRate] = $rates[$model];
    if ($retention === '12h') {
        $writeRate = intdiv(5 * $regularRate, 2);
    }
    $inputCost = ($input - $cached - $writes) * $regularRate + $cached * $cachedRate + $writes * $writeRate;
    $outputCost = $output * $outputRate;
    if ($input <= 272000) {
        return $inputCost + $outputCost;
    }
    return 2 * $inputCost + intdiv(3 * $outputCost, 2);
}

function openai_usage_baseline(mixed $value): ?int
{
    if (!is_string($value) || !preg_match('/\A\d{1,5}(?:\.\d{1,2})?\z/D', trim($value))) {
        return null;
    }
    [$dollars, $cents] = array_pad(explode('.', trim($value), 2), 2, '');
    return ((int) $dollars * 100 + (int) str_pad($cents, 2, '0')) * 10000000;
}

/** The balance and counters are owner-scoped and survive Widget deletion. */
function openai_usage_state(int $ownerId, ?callable $update = null): ?array
{
    $dir = defined('OPENAI_WIDGET_USAGE_ROOT') ? OPENAI_WIDGET_USAGE_ROOT : dirname(__DIR__) . '/var/security/openai-usage';
    if (is_link($dir) || (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir))) {
        return null;
    }
    $path = $dir . '/' . $ownerId . '.json';
    $lock = $path . '.lock';
    if (is_link($path) || is_link($lock)) {
        return null;
    }
    $previousMask = umask(0077);
    try {
        $handle = @fopen($lock, 'c');
    } finally {
        umask($previousMask);
    }
    if ($handle === false) {
        return null;
    }
    try {
        if (!flock($handle, $update === null ? LOCK_SH : LOCK_EX)) {
            return null;
        }
        $state = ['baseline' => null, 'spent' => 0, 'unpriced' => 0, 'since' => null];
        if (file_exists($path)) {
            $raw = @file_get_contents($path, false, null, 0, 4096);
            $stored = is_string($raw) ? json_decode($raw, true, 8) : null;
            if (!is_array($stored) || !is_int($stored['spent'] ?? null) || $stored['spent'] < 0
                || !is_int($stored['unpriced'] ?? null) || $stored['unpriced'] < 0
                || (isset($stored['baseline']) && (!is_int($stored['baseline']) || $stored['baseline'] < 0))
                || (isset($stored['since']) && !is_int($stored['since']))) {
                return null;
            }
            $state = array_replace($state, $stored);
        }
        if ($update !== null) {
            $state = $update($state);
            if (!is_writable($dir)) {
                return null;
            }
            $temp = @tempnam($dir, 'usage-');
            if ($temp === false) {
                return null;
            }
            try {
                $encoded = json_encode($state, JSON_THROW_ON_ERROR);
                if (@file_put_contents($temp, $encoded) !== strlen($encoded) || !@rename($temp, $path)) {
                    return null;
                }
            } finally {
                if (is_file($temp)) {
                    @unlink($temp);
                }
            }
        }
        return [
            'baseline_usd' => $state['baseline'] === null ? null : $state['baseline'] / 1000000000,
            'spent_usd' => $state['spent'] / 1000000000,
            'remaining_usd' => $state['baseline'] === null || $state['unpriced'] > 0
                ? null : ($state['baseline'] - $state['spent']) / 1000000000,
            'unpriced' => $state['unpriced'],
            'since' => $state['since'],
            'monthly' => openai_monthly_summary($ownerId),
        ];
    } finally {
        fclose($handle);
    }
}

function openai_usage_record(int $ownerId, ?int $cost): ?array
{
    return openai_usage_state($ownerId, static function (array $state) use ($cost): array {
        $state['since'] ??= time();
        if ($cost === null) {
            $state['unpriced']++;
        } else {
            $state['spent'] += $cost;
        }
        return $state;
    });
}


/** Separate from the editable credit estimate. All amounts are integer nanodollars. */
function openai_monthly_limit(string $key): ?int
{
    $raw = app_env($key);
    if ($raw === null) {
        return null;
    }
    $value = openai_usage_baseline($raw);
    if ($value === null) {
        throw new InvalidArgumentException('Invalid monthly GPT limit');
    }
    return $value;
}

/**
 * Conservative local reservation, not provider billing or a tokenizer.
 * Text uses UTF-8 JSON byte length plus framing headroom; opaque files/images
 * use the documented 1,050,000-token context ceiling of the built-in models.
 * Reserve long-context and 12-hour cache-write rates where applicable.
 * Unknown model IDs are deliberately not priced by guessing.
 */
function openai_monthly_reservation(array $payload): ?int
{
    $rates = openai_usage_rates();
    $model = $payload['model'] ?? null;
    $output = $payload['max_output_tokens'] ?? null;
    if (!is_string($model) || !isset($rates[$model]) || !is_int($output) || $output < 1 || $output > 1000) {
        return null;
    }
    $opaque = false;
    foreach ($payload['input'] ?? [] as $message) {
        if (is_array($message['content'] ?? null)) {
            foreach ($message['content'] as $part) {
                if (($part['type'] ?? null) !== 'input_text') {
                    $opaque = true;
                }
            }
        }
    }
    $tokens = $opaque ? 1050000 : min(1050000, strlen(json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)) + 4096);
    [$inputRate, , , $outputRate] = $rates[$model];
    // Capped calls explicitly select Standard and 30-minute caching.
    $maxInputRate = ($payload['prompt_cache_options']['ttl'] ?? null) === '30m'
        ? $rates[$model][2] : intdiv(5 * $inputRate + 1, 2);
    return $tokens > 272000
        ? 2 * $tokens * $maxInputRate + intdiv(3 * $output * $outputRate + 1, 2)
        : $tokens * $maxInputRate + $output * $outputRate;
}

function openai_monthly_empty_counter(): array
{
    return ['spent' => 0, 'held' => 0, 'unbounded' => 0];
}

function openai_monthly_valid_counter(mixed $counter): bool
{
    if (!is_array($counter) || count($counter) !== 3) {
        return false;
    }
    foreach (['spent', 'held', 'unbounded'] as $key) {
        if (!is_int($counter[$key] ?? null) || $counter[$key] < 0 || $counter[$key] > 1000000000000000) {
            return false;
        }
    }
    return true;
}

function openai_monthly_read(string $path): ?array
{
    if (is_link($path)) {
        return null;
    }
    if (!file_exists($path)) {
        return ['total' => openai_monthly_empty_counter(), 'owners' => []];
    }
    $raw = @file_get_contents($path, false, null, 0, 65537);
    $state = is_string($raw) && strlen($raw) <= 65536 ? json_decode($raw, true, 8) : null;
    if (!is_array($state) || !openai_monthly_valid_counter($state['total'] ?? null) || !is_array($state['owners'] ?? null)) {
        return null;
    }
    $sum = openai_monthly_empty_counter();
    foreach ($state['owners'] as $owner => $counter) {
        if (!is_int($owner) || $owner <= 0 || !openai_monthly_valid_counter($counter)) {
            return null;
        }
        foreach ($sum as $key => $value) {
            $sum[$key] += $counter[$key];
            if ($sum[$key] > 1000000000000000) {
                return null;
            }
        }
    }
    return $sum === $state['total'] ? $state : null;
}

function openai_monthly_write(string $dir, string $path, array $state): bool
{
    $encoded = json_encode($state, JSON_THROW_ON_ERROR);
    if (strlen($encoded) > 65536 || is_link($path)) {
        return false;
    }
    $temp = @tempnam($dir, 'monthly-');
    if ($temp === false) {
        return false;
    }
    try {
        return @file_put_contents($temp, $encoded) === strlen($encoded) && @rename($temp, $path);
    } finally {
        if (is_file($temp)) {
            @unlink($temp);
        }
    }
}

function openai_monthly_fits(array $counter, ?int $limit, ?int $reservation): bool
{
    return $limit === null || ($reservation !== null && $counter['unbounded'] === 0
        && $counter['spent'] + $counter['held'] <= $limit
        && $reservation <= $limit - $counter['spent'] - $counter['held']);
}


/** Client request IDs are UTC epoch seconds + 128 random bits; accepted for 48h. */
function openai_request_stamp(mixed $id, int $now): ?int
{
    if (!is_string($id) || preg_match('/\A([0-9]{10})-[a-f0-9]{32}\z/D', $id, $match) !== 1) {
        return null;
    }
    $stamp = (int) $match[1];
    return $stamp >= $now - 172800 && $stamp <= $now + 300 ? $stamp : null;
}

/** Called only with the installation-wide provider lock held. */
function openai_request_journal(string $dir, int $ownerId, string $id, int $now): array
{
    $stamp = openai_request_stamp($id, $now);
    if ($stamp === null) {
        return ['error' => 'request_id'];
    }
    $path = $dir . '/requests-' . gmdate('Y-m-d', $stamp) . '.json';
    $entries = [];
    if (is_link($path)) {
        return ['error' => 'unavailable'];
    }
    if (file_exists($path)) {
        $raw = @file_get_contents($path, false, null, 0, 65537);
        $entries = is_string($raw) && strlen($raw) <= 65536 ? json_decode($raw, true, 4) : null;
        if (!is_array($entries)) {
            return ['error' => 'unavailable'];
        }
        foreach ($entries as $hash => $marker) {
            if (!is_string($hash) || preg_match('/\A[a-f0-9]{64}\z/D', $hash) !== 1 || $marker !== 1) {
                return ['error' => 'unavailable'];
            }
        }
    }
    $hash = hash('sha256', $ownerId . ':' . $id);
    if (isset($entries[$hash])) {
        return ['error' => 'duplicate'];
    }
    $entries[$hash] = 1;
    if (!openai_monthly_write($dir, $path, $entries)) {
        return ['error' => 'unavailable'];
    }
    // Only remove buckets whose newest possible ID is already expired.
    $cutoff = gmdate('Y-m-d', $now - 172800);
    foreach (glob($dir . '/requests-????-??-??.json') ?: [] as $old) {
        if (preg_match('/\Arequests-(\d{4}-\d{2}-\d{2})\.json\z/D', basename($old), $match) === 1
            && $match[1] < $cutoff && !is_link($old) && is_file($old)) {
            @unlink($old);
        }
    }
    return [];
}

function openai_monthly_path(string $dir, int $now): string
{
    return $dir . '/monthly-' . gmdate('Y-m', $now) . '.json';
}

/** Only the current owner's numbers and the shared remaining cap are exposed. */
function openai_monthly_summary(int $ownerId, ?int $now = null): ?array
{
    try {
        $limit = openai_monthly_limit('APP_OPENAI_MONTHLY_LIMIT_USD');
        $ownerLimit = openai_monthly_limit('APP_OPENAI_OWNER_MONTHLY_LIMIT_USD');
    } catch (InvalidArgumentException) {
        return null;
    }
    $now ??= time();
    $dir = defined('OPENAI_WIDGET_USAGE_ROOT') ? OPENAI_WIDGET_USAGE_ROOT : dirname(__DIR__) . '/var/security/openai-usage';
    if ($ownerId <= 0 || is_link($dir)) {
        return null;
    }
    // Atomic rename means a read sees either the old or new complete state.
    $state = openai_monthly_read(openai_monthly_path($dir, $now));
    if ($state === null) {
        return null;
    }
    $owner = $state['owners'][$ownerId] ?? openai_monthly_empty_counter();
    $remaining = [];
    foreach ([[$state['total'], $limit], [$owner, $ownerLimit]] as [$counter, $cap]) {
        if ($cap !== null) {
            $remaining[] = $counter['unbounded'] > 0 ? 0 : max(0, $cap - $counter['spent'] - $counter['held']);
        }
    }
    $usd = static fn(?int $amount): ?float => $amount === null ? null : $amount / 1000000000;
    return [
        'month' => gmdate('Y-m', $now),
        'installation_limit_usd' => $usd($limit),
        'owner_limit_usd' => $usd($ownerLimit),
        'spent_usd' => $usd($owner['spent']),
        'held_usd' => $usd($owner['held']),
        'unbounded' => $owner['unbounded'] > 0,
        'remaining_usd' => $remaining === [] ? null : $usd(min($remaining)),
    ];
}

/**
 * One nonblocking, installation-wide provider lane, across widgets and article
 * requests. Persist the reservation before I/O; never replay the provider call.
 * Process termination or an ambiguous response leaves the reservation charged
 * against the local monthly budget. The existing credit estimate is independent.
 *
 * @return array{error?:string,response?:array,usage?:?array}
 */
function openai_monthly_execute(int $ownerId, string $key, array $payload, callable $transport, mixed $requestId, ?int $now = null): array
{
    try {
        $limit = openai_monthly_limit('APP_OPENAI_MONTHLY_LIMIT_USD');
        $ownerLimit = openai_monthly_limit('APP_OPENAI_OWNER_MONTHLY_LIMIT_USD');
    } catch (InvalidArgumentException) {
        return ['error' => 'configuration'];
    }
    $now ??= time();
    if (openai_request_stamp($requestId, $now) === null) {
        return ['error' => 'request_id'];
    }
    $estimate = openai_monthly_reservation($payload);
    if (($limit !== null || $ownerLimit !== null) && $estimate === null) {
        return ['error' => 'unpriced'];
    }
    $dir = defined('OPENAI_WIDGET_USAGE_ROOT') ? OPENAI_WIDGET_USAGE_ROOT : dirname(__DIR__) . '/var/security/openai-usage';
    if ($ownerId <= 0 || is_link($dir) || (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir))) {
        return ['error' => 'unavailable'];
    }
    $lock = $dir . '/monthly.lock';
    if (is_link($lock)) {
        return ['error' => 'unavailable'];
    }
    $mask = umask(0077);
    try {
        $handle = @fopen($lock, 'c');
    } finally {
        umask($mask);
    }
    if ($handle === false) {
        return ['error' => 'unavailable'];
    }
    try {
        $blocked = 0;
        if (!flock($handle, LOCK_EX | LOCK_NB, $blocked)) {
            return ['error' => $blocked ? 'busy' : 'unavailable'];
        }
        // UTC calendar month at admission. Use the same file for settlement
        // even if the request finishes across the month boundary.
        $path = openai_monthly_path($dir, $now);
        $state = openai_monthly_read($path);
        if ($state === null) {
            return ['error' => 'unavailable'];
        }
        $owner = $state['owners'][$ownerId] ?? openai_monthly_empty_counter();
        if (!openai_monthly_fits($state['total'], $limit, $estimate) || !openai_monthly_fits($owner, $ownerLimit, $estimate)) {
            return ['error' => 'limit'];
        }
        // Mark the ID before the reservation/provider call. If accounting fails,
        // the ID stays consumed; no ambiguous retry can reach the provider.
        $journal = openai_request_journal($dir, $ownerId, $requestId, $now);
        if (isset($journal['error'])) {
            return $journal;
        }
        $field = $estimate === null ? 'unbounded' : 'held';
        $amount = $estimate ?? 1;
        $state['total'][$field] += $amount;
        $owner[$field] += $amount;
        $state['owners'][$ownerId] = $owner;
        if (!openai_monthly_write($dir, $path, $state)) {
            return ['error' => 'unavailable'];
        }

        $response = $transport($key, $payload);
        $status = $response['status'] ?? 0;
        $cost = openai_usage_cost($payload['model'], (string) ($response['body'] ?? ''));
        // Only explicit provider rejections with no reported usage release
        // the entire reservation. Transport errors and server failures do not.
        $decoded = json_decode((string) ($response['body'] ?? ''), true, 24);
        $rejected = in_array($status, [400, 401, 403, 404, 413, 422, 429], true)
            && $cost === null && !isset($decoded['usage']) && ($response['timeout'] ?? false) !== true;
        $settled = $cost ?? ($rejected ? 0 : null);
        if ($settled !== null) {
            $state['total'][$field] -= $amount;
            $owner[$field] -= $amount;
            $state['total']['spent'] += $settled;
            $owner['spent'] += $settled;
            // A cost beyond the reservation invalidates the local price/bound
            // assumptions; stop capped traffic pending operator review.
            if ($estimate !== null && $settled > $estimate) {
                $state['total']['unbounded']++;
                $owner['unbounded']++;
            }
            $state['owners'][$ownerId] = $owner;
            if (!openai_monthly_write($dir, $path, $state)) {
                // The durable pre-call hold remains. Do not turn a successful
                // provider answer into a retryable failure.
                error_log('GPT monthly settlement unavailable; reservation retained');
            }
        }
        if ($settled === null && $estimate !== null && is_array($decoded) && isset($decoded['usage'])) {
            // A returned but unpriceable usage record invalidates the rate bound.
            $state['total']['unbounded']++;
            $owner['unbounded']++;
            $state['owners'][$ownerId] = $owner;
            if (!openai_monthly_write($dir, $path, $state)) {
                error_log('GPT monthly unknown pricing flag unavailable; reservation retained');
            }
        }
        $usage = $rejected ? openai_usage_state($ownerId) : openai_usage_record($ownerId, $cost);
        return ['response' => $response, 'usage' => $usage, 'charge_uncertain' => !$rejected];
    } finally {
        fclose($handle);
    }
}
