<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_provider.php';
require_once __DIR__ . '/traffic_rail_source.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/http_fetch.php';

/** Per-feed limits, independent of the much smaller ordinary RSS body limit. */
function traffic_fetch_policy(mixed $feedType): ?array
{
    return match ($feedType) {
        'static' => ['max_bytes' => 32 * 1024 * 1024, 'accept' => 'application/zip, application/octet-stream'],
        'trip_updates' => ['max_bytes' => 8 * 1024 * 1024, 'accept' => 'application/x-protobuf, application/octet-stream'],
        'alerts' => ['max_bytes' => 2 * 1024 * 1024, 'accept' => 'application/x-protobuf, application/octet-stream'],
        default => null,
    };
}

/** Stable diagnostic only: never return upstream error bodies, URLs or redirect locations. */
function traffic_fetch_failure(string $code, int $status = 0, ?string $retryAfter = null): array
{
    return ['ok' => false, 'status' => $status, 'body' => '', 'error_code' => $code,
        'etag' => null, 'last_modified' => null, 'retry_after' => $retryAfter];
}

/**
 * One fixed HTTPS GET, no redirects or retries. Resolver/transport are internal
 * test seams, never API inputs. DNS is resolved by the shared SSRF boundary
 * before cURL; the cURL timeout does not bound the system DNS resolver.
 */
function traffic_fetch_feed(mixed $providerId, mixed $feedType, ?callable $resolver = null, ?callable $transport = null): array
{
    $policy = traffic_fetch_policy($feedType);
    $url = traffic_provider_feed_url($providerId, $feedType);
    if ($policy === null || $url === null) {
        return traffic_fetch_failure('unsupported_feed');
    }
    return traffic_fetch_fixed($url, 'ajt-mobusta-gtfs.mcapps.jp', $policy, $feedType, $resolver, $transport);
}

/**
 * Candidate transport is intentionally injection-only, with no default live
 * transport or resolver. No public endpoint invokes this diagnostic path.
 */
function traffic_fetch_rail_candidate(mixed $providerId, mixed $feedType, callable $resolver, callable $transport): array
{
    $source = traffic_rail_candidate_source($providerId,$feedType);
    if ($source === null) { return traffic_fetch_failure('unsupported_feed'); }
    $host = $providerId === 'jr_west' ? 'www.train-guide.westjr.co.jp' : 'www.hiroden.co.jp';
    $policy = ['max_bytes'=>$source['max_bytes'],
        'accept'=>$source['format'] === 'json' ? 'application/json' : 'text/html, application/xhtml+xml',
        'rail_format'=>$source['format']];
    return traffic_fetch_fixed($source['url'],$host,$policy,$feedType,$resolver,$transport);
}

/** Internal transport implementation; callers must supply fixed registry values only. */
function traffic_fetch_fixed(string $url, string $host, array $policy, string $feedType, ?callable $resolver, ?callable $transport): array
{
    $parts = parse_url($url);
    if (!is_array($parts) || ($parts['scheme'] ?? null) !== 'https'
        || ($parts['host'] ?? null) !== $host
        || array_intersect(['user', 'pass', 'port', 'query', 'fragment'], array_keys($parts)) !== []) {
        return traffic_fetch_failure('invalid_target');
    }
    try {
        $target = app_validate_fetch_target($url, $resolver);
        if (($target['ok'] ?? false) !== true) {
            $code = $target['error_code'] ?? '';
            return traffic_fetch_failure(in_array($code, ['dns_failed', 'non_public_address'], true) ? $code : 'invalid_target');
        }
        if ($target['url'] !== $url || $target['scheme'] !== 'https'
            || $target['host'] !== $parts['host'] || $target['port'] !== 443) {
            return traffic_fetch_failure('invalid_target');
        }
        $request = [
            'url' => $url, 'host' => $target['host'], 'port' => 443, 'ip' => $target['ips'][0],
            'max_bytes' => $policy['max_bytes'],
            'connect_timeout_ms' => max(1, min(3000, (int) APP_HTTP_CONNECT_TIMEOUT_MS, 5000)),
            'total_timeout_ms' => 5000,
            'user_agent' => APP_HTTP_USER_AGENT,
            'accept' => $policy['accept'], 'request_headers' => [],
        ];
        if (!app_curl_request_target_valid($request)) {
            return traffic_fetch_failure('invalid_target');
        }
        $response = ($transport ?? 'app_curl_single_hop')($request);
    } catch (Throwable) {
        return traffic_fetch_failure('transport_error');
    }
    if (!is_array($response)) {
        return traffic_fetch_failure('transport_error');
    }
    $status = $response['status'] ?? 0;
    if (!is_int($status) || $status < 0 || $status > 599) {
        return traffic_fetch_failure('transport_error');
    }
    $retryAfter = is_string($response['retry_after'] ?? null)
        ? feed_clean_retry_after($response['retry_after']) : null;
    if (($response['ok'] ?? false) !== true) {
        $code = $response['error_code'] ?? '';
        return traffic_fetch_failure(in_array($code, [
            'response_too_large', 'timeout', 'dns_failed', 'tls_error', 'curl_unavailable',
            'curl_init_failed', 'client_configuration_failed', 'invalid_url',
        ], true) ? $code : 'transport_error', $status, $retryAfter);
    }
    if ($status >= 300 && $status < 400) {
        return traffic_fetch_failure('redirect_not_allowed', $status);
    }
    if ($status !== 200) {
        return traffic_fetch_failure('http_status', $status, $retryAfter);
    }
    $body = $response['body'] ?? null;
    if (!is_string($body) || $body === '') {
        return traffic_fetch_failure('invalid_body', $status);
    }
    if (strlen($body) > $policy['max_bytes']) {
        return traffic_fetch_failure('response_too_large', $status);
    }
    $type = $response['content_type'] ?? null;
    if (isset($policy['rail_format'])) {
        $mime = is_string($type) ? strtolower(trim(explode(';',$type,2)[0])) : '';
        $allowed = $policy['rail_format'] === 'json' ? ['application/json'] : ['text/html','application/xhtml+xml'];
        if (!in_array($mime,$allowed,true)) { return traffic_fetch_failure('invalid_content_type',$status); }
        try {
            traffic_rail_validate_candidate_body($policy['rail_format'],$body);
        } catch (RuntimeException | InvalidArgumentException) {
            return traffic_fetch_failure('invalid_body',$status);
        }
    } elseif (is_string($type)) {
        $mime = strtolower(trim(explode(';', $type, 2)[0]));
        if (str_starts_with($mime, 'text/') || in_array($mime, ['application/json', 'application/xml', 'application/xhtml+xml'], true)
            || str_ends_with($mime, '+json') || str_ends_with($mime, '+xml')) {
            return traffic_fetch_failure('invalid_content_type', $status);
        }
    }
    // A valid GTFS ZIP has a local-file signature. RT integrity is checked
    // by the bounded protobuf parser (D7), not by MIME or transport alone.
    if ($feedType === 'static' && !str_starts_with($body, "PK\x03\x04")) {
        return traffic_fetch_failure('invalid_body', $status);
    }
    if (!isset($policy['rail_format']) && $feedType !== 'static' && str_starts_with(ltrim(substr($body, 0, 128)), '<')) {
        return traffic_fetch_failure('invalid_body', $status);
    }
    return [
        'ok' => true, 'status' => $status, 'body' => $body, 'error_code' => '',
        'etag' => is_string($response['etag'] ?? null) ? feed_clean_etag($response['etag']) : null,
        'last_modified' => is_string($response['last_modified'] ?? null) ? feed_clean_last_modified($response['last_modified']) : null,
        'retry_after' => null,
    ];
}
