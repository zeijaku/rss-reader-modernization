<?php

declare(strict_types=1);

const WEATHER_GEOCODING_HOST = 'geocoding-api.open-meteo.com';
const WEATHER_FORECAST_HOST = 'api.open-meteo.com';

/** @return array{schema:int,title:string,location_query:string,location_name:string,latitude:float,longitude:float,timezone:string,forecast_days:int,display:array<string,bool>} */
function weather_widget_defaults(): array
{
    return [
        'schema' => 1,
        'title' => 'Weather',
        'location_query' => '',
        'location_name' => '',
        'latitude' => 0.0,
        'longitude' => 0.0,
        'timezone' => 'Asia/Tokyo',
        'forecast_days' => 3,
        'display' => weather_widget_display_defaults(),
    ];
}

/** @return array<string,bool> */
function weather_widget_display_defaults(): array
{
    return [
        'temperature_change' => true,
        'current_details' => false,
        'rain_outlook' => true,
        'hourly' => false,
        'daily_precipitation' => false,
        'daily_uv' => false,
        'daily_wind' => false,
    ];
}

/** Only known boolean settings are retained; legacy/malformed storage uses safe defaults. */
function weather_widget_display_from_storage(mixed $value): array
{
    $display = weather_widget_display_defaults();
    if (is_array($value)) {
        foreach ($display as $key => $default) {
            if (is_bool($value[$key] ?? null)) {
                $display[$key] = $value[$key];
            }
        }
    }
    return $display;
}

/** @return array<string,bool>|null */
function weather_widget_display_from_input(array $input, mixed $previous = null): ?array
{
    $display = weather_widget_display_from_storage($previous);
    foreach ($display as $key => $default) {
        $field = 'weather_show_' . $key;
        if (!array_key_exists($field, $input)) {
            continue;
        }
        $value = match ($input[$field]) {
            true, 1, '1' => true,
            false, 0, '0' => false,
            default => null,
        };
        if ($value === null) {
            return null;
        }
        $display[$key] = $value;
    }
    return $display;
}

function weather_widget_validate_title(mixed $value): ?string
{
    return app_validate_text($value, 32, false);
}

function weather_widget_validate_location_query(mixed $value): ?string
{
    return information_widget_validate_location_query($value);
}

function weather_widget_validate_location_name(mixed $value): ?string
{
    return information_widget_validate_location_name($value);
}

function weather_widget_validate_forecast_days(mixed $value): ?int
{
    $days = app_validate_positive_int($value);
    return $days !== null && in_array($days, [3, 5, 7], true) ? $days : null;
}

function weather_validate_latitude(mixed $value): ?float
{
    return information_widget_validate_latitude($value);
}

function weather_validate_longitude(mixed $value): ?float
{
    return information_widget_validate_longitude($value);
}

function weather_validate_timezone(mixed $value): ?string
{
    return information_widget_validate_timezone($value);
}

/** @return array{schema:int,title:string,location_query:string,location_name:string,latitude:float,longitude:float,timezone:string,forecast_days:int,display:array<string,bool>} */
function weather_widget_config_from_storage(mixed $value): array
{
    $defaults = weather_widget_defaults();
    $config = dashboard_widget_decode_config($value);
    $title = weather_widget_validate_title($config['title'] ?? null);
    $locationQuery = weather_widget_validate_location_query($config['location_query'] ?? null);
    $location = weather_widget_validate_location_name($config['location_name'] ?? null);
    $latitude = weather_validate_latitude($config['latitude'] ?? null);
    $longitude = weather_validate_longitude($config['longitude'] ?? null);
    $timezone = weather_validate_timezone($config['timezone'] ?? null);
    $days = weather_widget_validate_forecast_days($config['forecast_days'] ?? null);
    if ($locationQuery === null || $location === null || $latitude === null || $longitude === null || $timezone === null) {
        return $defaults;
    }
    return [
        'schema' => 1,
        'title' => $title ?? $defaults['title'],
        'location_query' => $locationQuery,
        'location_name' => $location,
        'latitude' => $latitude,
        'longitude' => $longitude,
        'timezone' => $timezone,
        'forecast_days' => $days ?? $defaults['forecast_days'],
        'display' => weather_widget_display_from_storage($config['display'] ?? null),
    ];
}

/** @return array{ok:bool,url:string,status:int,body:string,error_code:string} */
function weather_safe_fetch(string $url, string $allowedHost, ?callable $resolver = null, ?callable $transport = null): array
{
    $currentUrl = $url;
    $transportFn = $transport ?? 'app_curl_single_hop';
    $maxRedirects = min(2, APP_HTTP_MAX_REDIRECTS);

    for ($hop = 0; $hop <= $maxRedirects; $hop++) {
        $parts = parse_url($currentUrl);
        if (!is_array($parts)
            || strtolower((string) ($parts['scheme'] ?? '')) !== 'https'
            || strtolower((string) ($parts['host'] ?? '')) !== strtolower($allowedHost)
            || isset($parts['user']) || isset($parts['pass']) || isset($parts['fragment'])) {
            return ['ok' => false, 'url' => $currentUrl, 'status' => 0, 'body' => '', 'error_code' => 'invalid_target'];
        }
        $target = app_validate_fetch_target($currentUrl, $resolver);
        if (($target['ok'] ?? false) !== true) {
            return ['ok' => false, 'url' => $currentUrl, 'status' => 0, 'body' => '', 'error_code' => 'invalid_target'];
        }
        $requestUrl = (string) ($target['url'] ?? $currentUrl);
        $response = $transportFn([
            'url' => $requestUrl,
            'host' => (string) $target['host'],
            'port' => (int) $target['port'],
            'ip' => (string) $target['ips'][0],
            'max_bytes' => 262144,
            'connect_timeout_ms' => min(APP_HTTP_CONNECT_TIMEOUT_MS, APP_WEATHER_TIMEOUT_MS),
            'total_timeout_ms' => APP_WEATHER_TIMEOUT_MS,
            'user_agent' => APP_HTTP_USER_AGENT,
            'accept' => 'application/json, */*;q=0.1',
            'request_headers' => [],
        ]);
        if (($response['ok'] ?? false) !== true) {
            return [
                'ok' => false,
                'url' => $requestUrl,
                'status' => (int) ($response['status'] ?? 0),
                'body' => '',
                'error_code' => (string) ($response['error_code'] ?? 'transport_error'),
            ];
        }
        $status = (int) ($response['status'] ?? 0);
        if (in_array($status, [301, 302, 303, 307, 308], true)) {
            if ($hop >= $maxRedirects) {
                return ['ok' => false, 'url' => $requestUrl, 'status' => $status, 'body' => '', 'error_code' => 'too_many_redirects'];
            }
            $next = app_resolve_redirect_url($requestUrl, is_string($response['location'] ?? null) ? $response['location'] : '');
            if ($next === null) {
                return ['ok' => false, 'url' => $requestUrl, 'status' => $status, 'body' => '', 'error_code' => 'invalid_redirect'];
            }
            $nextParts = parse_url($next);
            if (!is_array($nextParts) || strtolower((string) ($nextParts['host'] ?? '')) !== strtolower($allowedHost)) {
                return ['ok' => false, 'url' => $requestUrl, 'status' => $status, 'body' => '', 'error_code' => 'redirect_host_not_allowed'];
            }
            $currentUrl = $next;
            continue;
        }
        if ($status < 200 || $status >= 300) {
            return ['ok' => false, 'url' => $requestUrl, 'status' => $status, 'body' => '', 'error_code' => 'http_status'];
        }
        $body = is_string($response['body'] ?? null) ? $response['body'] : '';
        if ($body === '' || strlen($body) > 262144) {
            return ['ok' => false, 'url' => $requestUrl, 'status' => $status, 'body' => '', 'error_code' => 'invalid_body'];
        }
        return ['ok' => true, 'url' => $requestUrl, 'status' => $status, 'body' => $body, 'error_code' => ''];
    }
    return ['ok' => false, 'url' => $currentUrl, 'status' => 0, 'body' => '', 'error_code' => 'too_many_redirects'];
}

/** @return array{name:string,latitude:float,longitude:float,timezone:string}|null */
function weather_resolve_location(string $query, ?callable $fetcher = null): ?array
{
    $query = weather_widget_validate_location_query($query);
    if ($query === null) {
        return null;
    }
    $url = APP_WEATHER_GEOCODING_URL . '?' . http_build_query([
        'name' => $query,
        'count' => 1,
        'language' => 'ja',
        'format' => 'json',
    ], '', '&', PHP_QUERY_RFC3986);
    $response = $fetcher !== null ? $fetcher($url) : weather_safe_fetch($url, WEATHER_GEOCODING_HOST);
    if (!is_array($response) || ($response['ok'] ?? false) !== true || !is_string($response['body'] ?? null)) {
        return null;
    }
    try {
        $json = json_decode($response['body'], true, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        return null;
    }
    $item = is_array($json['results'][0] ?? null) ? $json['results'][0] : null;
    if ($item === null) {
        return null;
    }
    $name = weather_widget_validate_location_query($item['name'] ?? null);
    $latitude = weather_validate_latitude($item['latitude'] ?? null);
    $longitude = weather_validate_longitude($item['longitude'] ?? null);
    $timezone = weather_validate_timezone($item['timezone'] ?? null);
    if ($name === null || $latitude === null || $longitude === null || $timezone === null) {
        return null;
    }
    $suffix = [];
    foreach (['admin1', 'country'] as $key) {
        $part = weather_widget_validate_location_query($item[$key] ?? null);
        if ($part !== null && $part !== $name && !in_array($part, $suffix, true)) {
            $suffix[] = $part;
        }
    }
    $display = $name . ($suffix !== [] ? ' / ' . implode(' / ', $suffix) : '');
    $display = weather_widget_validate_location_name($display) ?? $name;
    return ['name' => $display, 'latitude' => $latitude, 'longitude' => $longitude, 'timezone' => $timezone];
}

/** @return array{label:string,icon:string} */
function weather_code_meta(int $code): array
{
    return match (true) {
        $code === 0 => ['label' => '快晴', 'icon' => 'fas fa-sun'],
        in_array($code, [1, 2], true) => ['label' => '晴れ時々曇り', 'icon' => 'fas fa-cloud-sun'],
        $code === 3 => ['label' => '曇り', 'icon' => 'fas fa-cloud'],
        in_array($code, [45, 48], true) => ['label' => '霧', 'icon' => 'fas fa-smog'],
        $code >= 51 && $code <= 67 => ['label' => '雨', 'icon' => 'fas fa-cloud-rain'],
        $code >= 71 && $code <= 77 => ['label' => '雪', 'icon' => 'fas fa-snowflake'],
        $code >= 80 && $code <= 82 => ['label' => 'にわか雨', 'icon' => 'fas fa-cloud-showers-heavy'],
        $code >= 85 && $code <= 86 => ['label' => 'にわか雪', 'icon' => 'fas fa-snowflake'],
        $code >= 95 && $code <= 99 => ['label' => '雷雨', 'icon' => 'fas fa-bolt'],
        default => ['label' => '天気不明', 'icon' => 'fas fa-cloud'],
    };
}

function weather_cache_path(array $config): string
{
    $key = hash('sha256', sprintf('%.5f|%.5f|%s|%d', $config['latitude'], $config['longitude'], $config['timezone'], $config['forecast_days']));
    return rtrim((string) APP_WEATHER_CACHE_DIR, '/\\') . '/' . $key . '.json';
}

/** @return array<string,mixed>|null */
function weather_cache_read(array $config, bool $allowStale = false): ?array
{
    $forecast = information_widget_cache_read(
        weather_cache_path($config),
        'forecast',
        APP_WEATHER_CACHE_TTL_SECONDS,
        86400,
        131072,
        $allowStale
    );
    if ($forecast === null || !is_array($forecast['current'] ?? null)
        || weather_current_number($forecast['current']['temperature'] ?? null, -150, 100) === null
        || weather_code_value($forecast['current']['weather_code'] ?? null) === null
        || !is_array($forecast['days'] ?? null) || !array_is_list($forecast['days'])
        || $forecast['days'] === [] || count($forecast['days']) > $config['forecast_days']) {
        return null;
    }
    $timezone = new DateTimeZone($config['timezone']);
    foreach ($forecast['days'] as $day) {
        if (!is_array($day) || weather_local_day($day['date'] ?? null, $timezone) === null
            || weather_current_number($day['temperature_max'] ?? null, -150, 100) === null
            || weather_current_number($day['temperature_min'] ?? null, -150, 100) === null
            || weather_code_value($day['weather_code'] ?? null) === null) {
            return null;
        }
    }
    // JSON permits exponent overflow on decode. Do not return unencodable
    // payloads, including malformed optional values from a corrupt cache.
    return json_encode($forecast) !== false ? $forecast : null;
}

/** @param array<string,mixed> $forecast */
function weather_cache_write(array $config, array $forecast): void
{
    information_widget_cache_write(
        (string) APP_WEATHER_CACHE_DIR,
        weather_cache_path($config),
        '.weather-',
        'forecast',
        $forecast,
        131072
    );
}

/** Optional current-condition fields must never turn missing or invalid data into zero. */
function weather_current_number(mixed $value, float $min, float $max): ?float
{
    if (!is_numeric($value)) {
        return null;
    }
    $number = (float) $value;
    return is_finite($number) && $number >= $min && $number <= $max
        ? round($number, 1)
        : null;
}

/** Weather codes are integer values, not rounded or truncated measurements. */
function weather_code_value(mixed $value): ?int
{
    $code = is_numeric($value) ? (float) $value : -1.0;
    return is_finite($code) && $code >= 0 && $code <= 99 && floor($code) === $code ? (int) $code : null;
}

/** @return array<string,mixed> */
function weather_current_details(array $current): array
{
    $isDay = match ($current['is_day'] ?? null) {
        0, 0.0, '0' => false,
        1, 1.0, '1' => true,
        default => null,
    };
    $interval = $current['interval'] ?? null;
    return [
        'apparent_temperature' => weather_current_number($current['apparent_temperature'] ?? null, -150, 100),
        'humidity' => weather_current_number($current['relative_humidity_2m'] ?? null, 0, 100),
        'wind_speed' => weather_current_number($current['wind_speed_10m'] ?? null, 0, 200),
        'wind_direction' => weather_current_number($current['wind_direction_10m'] ?? null, 0, 360),
        'wind_gusts' => weather_current_number($current['wind_gusts_10m'] ?? null, 0, 200),
        'surface_pressure' => weather_current_number($current['surface_pressure'] ?? null, 1, 1200),
        'precipitation' => weather_current_number($current['precipitation'] ?? null, 0, 1000),
        // Open-Meteo precipitation is a backward-looking sum in mm, not an hourly rate.
        'precipitation_interval_seconds' => is_int($interval) && $interval > 0 && $interval <= 86400 ? $interval : null,
        'is_day' => $isDay,
    ];
}

/** Parse only the location-local ISO minute format returned by Open-Meteo. */
function weather_local_time(mixed $value, DateTimeZone $timezone): ?DateTimeImmutable
{
    if (!is_string($value) || preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}\z/D', $value) !== 1) {
        return null;
    }
    $time = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value, $timezone);
    return $time !== false && $time->format('Y-m-d\TH:i') === $value ? $time : null;
}

/** Calendar dates can be valid even when a DST transition skips midnight. */
function weather_local_day(mixed $value, DateTimeZone $timezone): ?DateTimeImmutable
{
    if (!is_string($value) || preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z/D', $value) !== 1) {
        return null;
    }
    $day = DateTimeImmutable::createFromFormat('!Y-m-d', $value, $timezone);
    return $day !== false && $day->format('Y-m-d') === $value ? $day : null;
}

/** @return list<array<string,mixed>> */
function weather_parse_hourly(mixed $hourly, ?DateTimeImmutable $reference): array
{
    if ($reference === null || !is_array($hourly) || !is_array($hourly['time'] ?? null)
        || !array_is_list($hourly['time'])) {
        return [];
    }
    $start = $reference->getTimestamp();
    $end = $start + 48 * 3600;
    $timezone = $reference->getTimezone();
    $hours = [];
    foreach ($hourly['time'] as $i => $value) {
        $time = weather_local_time($value, $timezone);
        if ($time === null || $time->format('i') !== '00') {
            continue;
        }
        $timestamp = $time->getTimestamp();
        // The hour ending at the reference time is already complete.
        if ($timestamp <= $start || $timestamp > $end || isset($hours[$timestamp])) {
            continue;
        }
        $field = static function (string $name) use ($hourly, $i): mixed {
            $values = $hourly[$name] ?? null;
            return is_array($values) ? ($values[$i] ?? null) : null;
        };
        $code = weather_code_value($field('weather_code'));
        $meta = $code !== null ? weather_code_meta($code) : ['label' => null, 'icon' => null];
        $isDay = match ($field('is_day')) {
            0, 0.0, '0' => false,
            1, 1.0, '1' => true,
            default => null,
        };
        $probability = weather_current_number($field('precipitation_probability'), 0, 100);
        $hours[$timestamp] = [
            'time' => $value,
            'temperature' => weather_current_number($field('temperature_2m'), -150, 100),
            'weather_code' => $code,
            'label' => $meta['label'],
            'icon' => $meta['icon'],
            // Precipitation probability and amounts refer to the preceding hour.
            'precipitation_probability' => $probability !== null ? (int) round($probability) : null,
            'precipitation' => weather_current_number($field('precipitation'), 0, 1000),
            'rain' => weather_current_number($field('rain'), 0, 1000),
            'showers' => weather_current_number($field('showers'), 0, 1000),
            'snowfall' => weather_current_number($field('snowfall'), 0, 1000), // cm, not mm
            'wind_speed' => weather_current_number($field('wind_speed_10m'), 0, 200),
            'uv_index' => weather_current_number($field('uv_index'), 0, 100),
            'is_day' => $isDay,
        ];
    }
    ksort($hours, SORT_NUMERIC);
    return array_slice(array_values($hours), 0, 48);
}

/** Classify measurable precipitation without treating snow or missing components as rain. */
function weather_hourly_precipitation_kind(array $hour): string
{
    $rain = weather_current_number($hour['rain'] ?? null, 0, 1000);
    $showers = weather_current_number($hour['showers'] ?? null, 0, 1000);
    $snow = weather_current_number($hour['snowfall'] ?? null, 0, 1000);
    $total = weather_current_number($hour['precipitation'] ?? null, 0, 1000);
    $code = $hour['weather_code'] ?? null;
    $rainCode = in_array($code, [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], true);
    $snowCode = in_array($code, [71, 73, 75, 77, 85, 86], true);
    $hasRain = ($rain !== null && $rain >= 0.1) || ($showers !== null && $showers >= 0.1);
    $hasSnow = $snow !== null && $snow >= 0.1; // snowfall is in cm
    // If component data is incomplete, use the explicit weather type only with measurable total.
    if ($total !== null && $total >= 0.1) {
        $hasRain = $hasRain || ($rainCode && ($rain === null || $showers === null));
        $hasSnow = $hasSnow || ($snowCode && $snow === null);
    }
    if ($hasRain && $hasSnow) { return 'mixed'; }
    if ($hasRain) { return 'rain'; }
    if ($hasSnow) { return 'snow'; }
    if ($total !== null && $total >= 0.1) { return 'unknown_wet'; }
    return $total !== null && $total < 0.1 && $rain !== null && $showers !== null && $snow !== null
        ? 'dry' : 'unknown';
}

/** @return array<string,mixed> */
function weather_rain_day(array $hours, DateTimeImmutable $reference, DateTimeImmutable $day): array
{
    $from = max($reference->getTimestamp(), $day->getTimestamp());
    $until = $day->modify('+1 day')->setTime(0, 0)->getTimestamp();
    $covered = 0;
    $maxProbability = null;
    $umbrellaProbability = null;
    $rain = false;
    $snow = false;
    $unknownWet = false;
    $startFrom = null;
    $startUntil = null;
    $firstRainTimestamp = null;
    foreach ($hours as $hour) {
        if (!is_array($hour)) { continue; }
        $time = weather_local_time($hour['time'] ?? null, $reference->getTimezone());
        if ($time === null) { continue; }
        $end = $time->getTimestamp();
        $start = $end - 3600; // precipitation is for the preceding hour, including midnight
        $overlap = min($until, $end) - max($from, $start);
        if ($overlap <= 0) { continue; }
        $kind = weather_hourly_precipitation_kind($hour);
        $probability = weather_current_number($hour['precipitation_probability'] ?? null, 0, 100);
        if ($probability !== null) {
            $maxProbability = max($maxProbability ?? 0, (int) round($probability));
            $snowCode = in_array($hour['weather_code'] ?? null, [71, 73, 75, 77, 85, 86], true);
            if ($kind !== 'snow' && !($snowCode && in_array($kind, ['dry', 'unknown', 'unknown_wet'], true))) {
                $umbrellaProbability = max($umbrellaProbability ?? 0, (int) round($probability));
            }
        }
        if ($kind !== 'unknown' && $probability !== null) { $covered += $overlap; }
        $rain = $rain || in_array($kind, ['rain', 'mixed'], true);
        $snow = $snow || in_array($kind, ['snow', 'mixed'], true);
        $unknownWet = $unknownWet || $kind === 'unknown_wet';
        if (in_array($kind, ['rain', 'mixed'], true) && ($firstRainTimestamp === null || $start < $firstRainTimestamp)) {
            $firstRainTimestamp = $start;
            // A partially elapsed hour cannot identify a future minute of onset.
            $startFrom = $time->setTimestamp(max($day->getTimestamp(), $start))->format('Y-m-d\TH:i');
            $startUntil = $time->setTimestamp(min($until, $end))->format('Y-m-d\TH:i');
        }
    }
    $complete = $until > $from && $covered >= $until - $from;
    $status = match (true) {
        $rain && $snow => 'mixed_expected',
        $rain => 'rain_expected',
        $snow => 'snow_expected',
        $unknownWet => 'precipitation_expected',
        $maxProbability !== null && $maxProbability >= 30 => 'possible',
        $complete && $maxProbability !== null => 'low',
        default => 'unknown',
    };
    $advice = match (true) {
        $umbrellaProbability !== null && $umbrellaProbability >= 70 => 'strongly_recommended',
        $rain || $unknownWet || ($umbrellaProbability !== null && $umbrellaProbability >= 50) => 'recommended',
        $umbrellaProbability !== null && $umbrellaProbability >= 30 => 'consider',
        $snow || ($maxProbability !== null && $maxProbability >= 30) => 'unknown',
        $complete && $maxProbability !== null => 'not_needed',
        default => 'unknown',
    };
    return [
        'date' => $day->format('Y-m-d'),
        'status' => $status,
        'start_from' => $startFrom,
        'start_until' => $startUntil,
        'start_interval_in_progress' => $firstRainTimestamp !== null && $firstRainTimestamp < $reference->getTimestamp(),
        'max_precipitation_probability' => $maxProbability,
        'coverage_complete' => $complete,
        'umbrella_advice' => $advice,
        'umbrella_recommended' => match ($advice) {
            'strongly_recommended', 'recommended' => true,
            'not_needed' => false,
            default => null,
        },
    ];
}

/** @return array<string,mixed>|null */
function weather_rain_outlook(array $hours, ?DateTimeImmutable $reference): ?array
{
    if ($reference === null) { return null; }
    $today = $reference->setTime(0, 0);
    return [
        'as_of' => $reference->format('Y-m-d\TH:i'),
        'today' => weather_rain_day($hours, $reference, $today),
        'tomorrow' => weather_rain_day($hours, $reference, $today->modify('+1 day')->setTime(0, 0)),
    ];
}

/** Keep the UV categories consistent with the Air Quality Widget. */
function weather_daily_uv_label(?float $uvIndex): ?string
{
    return match (true) {
        $uvIndex === null => null,
        $uvIndex < 3.0 => '弱い',
        $uvIndex < 6.0 => '中程度',
        $uvIndex < 8.0 => '強い',
        $uvIndex < 11.0 => '非常に強い',
        default => '極端に強い',
    };
}

/** @return array<string,mixed> */
function weather_daily_details(array $daily, int|string $index): array
{
    $field = static function (string $name) use ($daily, $index): mixed {
        $values = $daily[$name] ?? null;
        return is_array($values) ? ($values[$index] ?? null) : null;
    };
    $uv = weather_current_number($field('uv_index_max'), 0, 100);
    return [
        'precipitation_sum' => weather_current_number($field('precipitation_sum'), 0, 10000),
        'uv_index_max' => $uv,
        'uv_label' => weather_daily_uv_label($uv),
        'wind_speed_max' => weather_current_number($field('wind_speed_10m_max'), 0, 200),
        'wind_gusts_max' => weather_current_number($field('wind_gusts_10m_max'), 0, 200),
    ];
}

/** @return array<string,mixed>|null */
function weather_parse_forecast(string $body, array $config): ?array
{
    try {
        $json = json_decode($body, true, 64, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        return null;
    }
    if (!is_array($json) || !is_array($json['current'] ?? null) || !is_array($json['daily'] ?? null)) {
        return null;
    }
    $currentTemp = weather_current_number($json['current']['temperature_2m'] ?? null, -150, 100);
    $currentCode = weather_code_value($json['current']['weather_code'] ?? null);
    if ($currentTemp === null || $currentCode === null) {
        return null;
    }
    $times = $json['daily']['time'] ?? null;
    $codes = $json['daily']['weather_code'] ?? null;
    $maxes = $json['daily']['temperature_2m_max'] ?? null;
    $mins = $json['daily']['temperature_2m_min'] ?? null;
    $rain = $json['daily']['precipitation_probability_max'] ?? null;
    if (!is_array($times) || !is_array($codes) || !is_array($maxes) || !is_array($mins) || !is_array($rain)) {
        return null;
    }

    $timezone = new DateTimeZone($config['timezone']);
    $currentTime = $json['current']['time'] ?? null;
    $reference = weather_local_time($currentTime, $timezone);
    $localDate = is_string($currentTime) ? substr($currentTime, 0, 10) : '';
    $today = weather_local_day($localDate, $timezone);
    if ($today === null) {
        $today = new DateTimeImmutable('today', $timezone);
        $localDate = $today->format('Y-m-d');
    }
    $yesterday = $today->modify('-1 day')->format('Y-m-d');
    $temperatures = [];
    $days = [];
    foreach ($times as $i => $date) {
        if (weather_local_day($date, $timezone) === null) { continue; }
        $high = weather_current_number($maxes[$i] ?? null, -150, 100);
        $low = weather_current_number($mins[$i] ?? null, -150, 100);
        if ($high === null || $low === null) { continue; }
        if ($date === $localDate || $date === $yesterday) {
            // Preserve the existing comparison of unrounded temperatures.
            $temperatures[$date] = ['max' => (float) $maxes[$i], 'min' => (float) $mins[$i]];
        }
        $code = weather_code_value($codes[$i] ?? null);
        if ($date < $localDate || count($days) >= $config['forecast_days'] || $code === null) {
            continue;
        }
        $probability = weather_current_number($rain[$i] ?? null, 0, 100);
        $meta = weather_code_meta($code);
        $days[] = [
            'date' => $date,
            'weather_code' => $code,
            'label' => $meta['label'],
            'icon' => $meta['icon'],
            'temperature_max' => $high,
            'temperature_min' => $low,
            'precipitation_probability' => $probability !== null ? (int) round((float) $rain[$i]) : null,
        ] + weather_daily_details($json['daily'], $i);
    }
    if ($days === []) {
        return null;
    }
    $currentMeta = weather_code_meta($currentCode);
    $temperatureChange = null;
    if (isset($temperatures[$localDate], $temperatures[$yesterday])) {
        $temperatureChange = [
            'max' => round($temperatures[$localDate]['max'] - $temperatures[$yesterday]['max'], 1),
            'min' => round($temperatures[$localDate]['min'] - $temperatures[$yesterday]['min'], 1),
        ];
    }
    $hourly = weather_parse_hourly($json['hourly'] ?? null, $reference);
    return [
        'location_name' => $config['location_name'],
        'timezone' => $config['timezone'],
        'current' => [
            'temperature' => round($currentTemp, 1),
            'weather_code' => $currentCode,
            'label' => $currentMeta['label'],
            'icon' => $currentMeta['icon'],
            'time' => $reference !== null ? $currentTime : null,
        ] + weather_current_details($json['current']),
        'temperature_change' => $temperatureChange,
        'days' => $days,
        'hourly' => $hourly,
        'rain_outlook' => weather_rain_outlook($hourly, $reference),
        'updated_at' => gmdate('c'),
        'stale' => false,
    ];
}

/**
 * Describe the snapshot's calendar date without rewriting any forecast values.
 * Legacy caches lack current.time; the first valid forecast date is a fallback,
 * not an observation timestamp. Context is calculated per response, not cached.
 */
function weather_forecast_context(array $forecast, array $config, ?DateTimeImmutable $now = null): array
{
    $timezone = new DateTimeZone($config['timezone']);
    $localDate = ($now ?? new DateTimeImmutable('now'))->setTimezone($timezone)->format('Y-m-d');
    $reference = weather_local_time($forecast['current']['time'] ?? null, $timezone);
    $referenceDate = $reference?->format('Y-m-d');
    $referenceSource = $reference !== null ? 'current_time' : null;
    if ($referenceDate === null) {
        $date = $forecast['days'][0]['date'] ?? null;
        $day = weather_local_day($date, $timezone);
        if ($day !== null) {
            $referenceDate = $day->format('Y-m-d');
            $referenceSource = 'first_forecast_day';
        }
    }
    $status = match (true) {
        $referenceDate === null => 'unknown',
        $referenceDate < $localDate => 'past_date',
        $referenceDate > $localDate => 'future_date',
        default => 'same_day',
    };
    $forecast['forecast_context'] = [
        'local_date' => $localDate,
        'reference_date' => $referenceDate,
        'reference_source' => $referenceSource,
        'date_status' => $status,
    ];
    if ($status !== 'same_day') {
        $forecast['stale'] = true;
    }
    return $forecast;
}

/** Use only the existing fixed weather vocabulary, never a remote label. */
function weather_voice_condition(mixed $code): ?string
{
    if (!is_int($code) || $code < 0 || $code > 99) { return null; }
    $label = weather_code_meta($code)['label'];
    return $label === '天気不明' ? null : $label;
}

/**
 * Versioned, plain-text voice adapter for the owner-scoped forecast response.
 * Dates are absolute location-local dates. No cache writes, network, SSML or
 * speech synthesis; consumers must treat speech_text as text, never markup.
 */
function weather_voice_summary(array $forecast, array $config): array
{
    $context = $forecast['forecast_context'];
    $timezone = new DateTimeZone($config['timezone']);
    $today = weather_local_day($context['local_date'], $timezone);
    $stale = ($forecast['stale'] ?? false) === true || $context['date_status'] !== 'same_day';
    $current = is_array($forecast['current'] ?? null) ? $forecast['current'] : [];
    $observed = weather_local_time($current['time'] ?? null, $timezone);
    $location = trim(strip_tags($config['location_name']));
    $location = trim(preg_replace('/[\p{C}<>]+/u', ' ', $location) ?? '');
    $location = $location !== '' ? $location : '設定地域';
    $condition = weather_voice_condition($current['weather_code'] ?? null);
    $temperature = weather_current_number($current['temperature'] ?? null, -150, 100);
    $outlook = is_array($forecast['rain_outlook'] ?? null) ? $forecast['rain_outlook'] : [];
    $asOf = weather_local_time($outlook['as_of'] ?? null, $timezone);
    $dateText = static fn(DateTimeImmutable $date): string => $date->format('Y年n月j日');
    $timeText = static fn(DateTimeImmutable $date): string => $date->format('n月j日G時i分');
    $parts = [$location . 'の天気情報です。'];
    if ($stale) {
        $parts[] = '最新情報ではありません。取得時点の予報です。傘の判断には最新情報を確認してください。';
    }
    $parts[] = ($observed !== null ? $timeText($observed) . '時点の天気は' : '取得時点の天気は')
        . ($condition ?? '不明') . '、気温は' . ($temperature !== null ? $temperature . '度' : '不明') . 'です。';
    $days = [];
    $statusLabels = [
        'rain_expected'=>'雨の予測があります', 'mixed_expected'=>'雨と雪の予測があります',
        'snow_expected'=>'雪の予測があります', 'precipitation_expected'=>'種類不明の降水予測があります',
        'possible'=>'降水の可能性があります', 'low'=>'降水の可能性は低いです', 'unknown'=>'降雨予測は不明です',
    ];
    $adviceLabels = [
        'strongly_recommended'=>'傘の携帯を強くおすすめします', 'recommended'=>'傘の携帯をおすすめします',
        'consider'=>'傘の携帯を検討してください', 'not_needed'=>'予報上、傘は原則不要です', 'unknown'=>'傘の必要性は不明です',
    ];
    foreach (['today'=>0, 'tomorrow'=>1] as $key => $offset) {
        $date = $today->modify('+' . $offset . ' days')->setTime(0, 0);
        $dateString = $date->format('Y-m-d');
        $day = null;
        foreach (is_array($forecast['days'] ?? null) ? $forecast['days'] : [] as $candidate) {
            if (is_array($candidate) && ($candidate['date'] ?? null) === $dateString) {
                $day = $candidate;
                break;
            }
        }
        $conditionDay = weather_voice_condition($day['weather_code'] ?? null);
        $high = weather_current_number($day['temperature_max'] ?? null, -150, 100);
        $low = weather_current_number($day['temperature_min'] ?? null, -150, 100);
        $probability = weather_current_number($day['precipitation_probability'] ?? null, 0, 100);
        $rain = is_array($outlook[$key] ?? null) ? $outlook[$key] : [];
        // Only dated, fresh, matching rain outlooks can supply actionable advice.
        $usableRain = !$stale && $observed !== null && $asOf !== null
            && $asOf == $observed && $asOf->format('Y-m-d') === $context['local_date']
            && ($rain['date'] ?? null) === $dateString;
        $complete = $usableRain && ($rain['coverage_complete'] ?? null) === true;
        $status = $usableRain && is_string($rain['status'] ?? null) && isset($statusLabels[$rain['status']])
            ? $rain['status'] : 'unknown';
        $advice = $usableRain && is_string($rain['umbrella_advice'] ?? null) && isset($adviceLabels[$rain['umbrella_advice']])
            ? $rain['umbrella_advice'] : 'unknown';
        if (!$complete && $status === 'low') { $status = 'unknown'; }
        if ($advice === 'not_needed' && (!$complete || $status !== 'low')) { $advice = 'unknown'; }
        $from = weather_local_time($rain['start_from'] ?? null, $timezone);
        $until = weather_local_time($rain['start_until'] ?? null, $timezone);
        if (!in_array($status, ['rain_expected','mixed_expected'], true) || $from === null || $until === null
            || $from < $date || $until > $date->modify('+1 day')->setTime(0, 0) || $from >= $until) {
            $from = $until = null;
        }
        $days[$key] = [
            'date'=>$dateString, 'condition'=>$conditionDay, 'temperature_max_c'=>$high,
            'temperature_min_c'=>$low, 'precipitation_probability_percent'=>$probability,
            'rain'=>[
                'as_of'=>$usableRain ? $asOf->format('Y-m-d\TH:i') : null,
                'status'=>$status, 'coverage_complete'=>$complete,
                'start_from'=>$from?->format('Y-m-d\TH:i'), 'start_until'=>$until?->format('Y-m-d\TH:i'),
                'start_interval_in_progress'=>$from !== null && ($rain['start_interval_in_progress'] ?? null) === true,
                'umbrella_advice'=>$advice,
            ],
        ];
        $parts[] = $dateText($date) . 'の予報は' . ($conditionDay ?? '不明')
            . '、最高気温は' . ($high !== null ? $high . '度' : '不明')
            . '、最低気温は' . ($low !== null ? $low . '度' : '不明')
            . '、降水確率は' . ($probability !== null ? $probability . 'パーセント' : '不明') . 'です。';
        $parts[] = $statusLabels[$status] . '。';
        if ($from !== null && $until !== null) {
            $parts[] = '取得時点で確認できた雨の時間帯は、' . $timeText($from) . 'から' . $timeText($until) . '頃です。';
        }
        if (!$complete) { $parts[] = '降雨予報の一部または全部が不足しています。'; }
        $parts[] = $adviceLabels[$advice] . '。';
    }
    return [
        'schema'=>1, 'type'=>'weather', 'language'=>'ja-JP',
        'location_name'=>$location, 'timezone'=>$config['timezone'],
        'stale'=>$stale, 'date_status'=>$context['date_status'],
        'reference_date'=>$context['reference_date'],
        'current'=>['as_of'=>$observed?->format('Y-m-d\TH:i'), 'condition'=>$condition, 'temperature_c'=>$temperature],
        'today'=>$days['today'], 'tomorrow'=>$days['tomorrow'],
        'speech_text'=>implode('', $parts),
    ];
}

/** Add derived response fields after reading/writing the unchanged shared cache. */
function weather_forecast_response(array $forecast, array $config, ?DateTimeImmutable $now = null): array
{
    $forecast = weather_forecast_context($forecast, $config, $now);
    $forecast['voice'] = weather_voice_summary($forecast, $config);
    return $forecast;
}

/** @return array<string,mixed> */
function weather_forecast(array $config, bool $force = false, ?callable $fetcher = null, ?DateTimeImmutable $now = null): array
{
    $config = weather_widget_config_from_storage(dashboard_widget_encode_config($config));
    if ($config['location_name'] === '') {
        throw new InvalidArgumentException('Weather location is invalid.');
    }
    if (!$force) {
        $cached = weather_cache_read($config);
        if ($cached !== null) {
            $cached = weather_forecast_context($cached, $config, $now);
            if ($cached['forecast_context']['date_status'] === 'same_day' && ($cached['stale'] ?? false) !== true) {
                $cached['voice'] = weather_voice_summary($cached, $config);
                return $cached;
            }
        }
    }
    $url = APP_WEATHER_FORECAST_URL . '?' . http_build_query([
        'latitude' => sprintf('%.5f', $config['latitude']),
        'longitude' => sprintf('%.5f', $config['longitude']),
        'current' => 'temperature_2m,weather_code,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure,precipitation,is_day',
        'temperature_unit' => 'celsius',
        'wind_speed_unit' => 'ms',
        'precipitation_unit' => 'mm',
        'hourly' => 'temperature_2m,weather_code,precipitation_probability,precipitation,rain,showers,snowfall,wind_speed_10m,uv_index,is_day',
        'daily' => 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max',
        'timezone' => $config['timezone'],
        'forecast_days' => $config['forecast_days'],
        'past_days' => 1,
    ], '', '&', PHP_QUERY_RFC3986);
    $response = $fetcher !== null ? $fetcher($url) : weather_safe_fetch($url, WEATHER_FORECAST_HOST);
    if (is_array($response) && ($response['ok'] ?? false) === true && is_string($response['body'] ?? null)) {
        $forecast = weather_parse_forecast($response['body'], $config);
        if ($forecast !== null) {
            weather_cache_write($config, $forecast);
            return weather_forecast_response($forecast, $config, $now);
        }
    }
    $stale = weather_cache_read($config, true);
    if ($stale !== null) {
        $stale['stale'] = true;
        return weather_forecast_response($stale, $config, $now);
    }
    throw new RuntimeException('Weather forecast could not be retrieved.');
}

/** @return array{schema:int,title:string,location_query:string,location_name:string,latitude:float,longitude:float,timezone:string,forecast_days:int,display:array<string,bool>}|null */
function weather_widget_config_from_input(array $input, ?callable $geocoder = null, ?array $currentConfig = null): ?array
{
    $title = weather_widget_validate_title($input['weather_title'] ?? null);
    $locationQuery = information_widget_validate_location_query($input['weather_location'] ?? null);
    $days = weather_widget_validate_forecast_days($input['weather_forecast_days'] ?? null);
    $display = weather_widget_display_from_input($input, $currentConfig['display'] ?? null);
    if ($title === null || $locationQuery === null || $days === null || $display === null) {
        return null;
    }
    // Reuse the already validated, owner-scoped config for an unchanged location.
    if ($currentConfig !== null && hash_equals((string) $currentConfig['location_query'], $locationQuery)) {
        $currentConfig['title'] = $title;
        $currentConfig['forecast_days'] = $days;
        $currentConfig['display'] = $display;
        return $currentConfig;
    }
    $location = information_widget_resolve_location($locationQuery, $geocoder);
    if ($location === null) {
        return null;
    }
    return [
        'schema' => 1,
        'title' => $title,
        'location_query' => $locationQuery,
        'location_name' => $location['name'],
        'latitude' => $location['latitude'],
        'longitude' => $location['longitude'],
        'timezone' => $location['timezone'],
        'forecast_days' => $days,
        'display' => $display,
    ];
}

function weather_widget_create(int $ownerId, int $location, string $style, int $width, array $config, int $height = 1): int
{
    if ($ownerId <= 0 || dashboard_widget_validate_location($location) === null
        || app_normalize_content_style($style) === null || dashboard_widget_validate_width($width) === null
        || dashboard_widget_validate_height($height) === null
        || weather_widget_config_from_storage(dashboard_widget_encode_config($config))['location_name'] === '') {
        throw new InvalidArgumentException('Weather Widget settings are invalid.');
    }
    return information_widget_create_record($ownerId, $location, 'weather', $style, $width, $height, $config);
}

function weather_widget_update(int $ownerId, int $widgetId, string $style, int $width, array $config, int $height = 1): bool
{
    if ($ownerId <= 0 || $widgetId <= 0 || app_normalize_content_style($style) === null
        || dashboard_widget_validate_width($width) === null || dashboard_widget_validate_height($height) === null
        || weather_widget_config_from_storage(dashboard_widget_encode_config($config))['location_name'] === '') {
        throw new InvalidArgumentException('Weather Widget settings are invalid.');
    }
    return information_widget_update_record($ownerId, $widgetId, 'weather', $style, $width, $height, $config);
}

function weather_widget_delete(int $ownerId, int $widgetId): bool
{
    return information_widget_delete_record($ownerId, $widgetId, 'weather');
}

/** @return array<string,mixed>|null */
function weather_widget_owned_config(int $ownerId, int $widgetId): ?array
{
    return information_widget_owned_config($ownerId, $widgetId, 'weather', 'weather_widget_config_from_storage');
}
