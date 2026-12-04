<?php

declare(strict_types=1);

require_once __DIR__ . '/traffic_provider.php';

const TRAFFIC_WIDGET_MAX_ROUTES = 10;

function traffic_widget_defaults(): array
{
    return [
        'schema' => 1,
        'title' => 'Traffic',
        'routes' => [],
        'display' => ['compact' => false, 'show_updated_at' => true, 'show_official_links' => true],
    ];
}

/** Opaque GTFS identifiers, never interpreted as URLs or filesystem paths. */
function traffic_widget_validate_id(mixed $value): ?string
{
    if (!is_string($value) || $value === '' || strlen($value) > 96
        || !app_is_valid_utf8($value) || preg_match('/[\x00-\x1f\x7f]/', $value) !== 0
        || trim($value) !== $value) {
        return null;
    }
    return $value;
}

/** Provider identity is distinct from the agency identity within a feed. */
function traffic_widget_normalize_routes(mixed $value): ?array
{
    if (!is_array($value) || !array_is_list($value) || count($value) < 1
        || count($value) > TRAFFIC_WIDGET_MAX_ROUTES) {
        return null;
    }
    $routes = [];
    $seen = [];
    foreach ($value as $route) {
        if (!is_array($route) || count($route) !== 3) {
            return null;
        }
        $provider = $route['provider_id'] ?? null;
        $agency = traffic_widget_validate_id($route['agency_id'] ?? null);
        $id = traffic_widget_validate_id($route['route_id'] ?? null);
        if (!is_string($provider) || preg_match('/\A[a-z0-9][a-z0-9_-]{0,47}\z/D', $provider) !== 1
            || $agency === null || $id === null) {
            return null;
        }
        $key = json_encode([$provider, $agency, $id], JSON_THROW_ON_ERROR);
        if (isset($seen[$key])) {
            return null;
        }
        $seen[$key] = true;
        $routes[] = ['provider_id' => $provider, 'agency_id' => $agency, 'route_id' => $id];
    }
    return $routes;
}

/** Validate the complete settings, rejecting unknown fields and oversized configs. */
function traffic_widget_normalize_config(array $config): ?array
{
    if (($config['schema'] ?? null) !== 1
        || array_diff(array_keys($config), ['schema', 'title', 'routes', 'display']) !== []) {
        return null;
    }
    $title = app_validate_text($config['title'] ?? null, 32, false);
    $routes = traffic_widget_normalize_routes($config['routes'] ?? null);
    $display = traffic_widget_defaults()['display'];
    $inputDisplay = $config['display'] ?? [];
    if ($title === null || $routes === null || !is_array($inputDisplay)
        || array_diff(array_keys($inputDisplay), array_keys($display)) !== []) {
        return null;
    }
    foreach ($inputDisplay as $key => $value) {
        $flag = dashboard_widget_validate_boolean($value);
        if ($flag === null) {
            return null;
        }
        $display[$key] = $flag;
    }
    $normalized = ['schema' => 1, 'title' => $title, 'routes' => $routes, 'display' => $display];
    try {
        dashboard_widget_encode_config($normalized);
    } catch (InvalidArgumentException | JsonException) {
        return null;
    }
    return $normalized;
}

function traffic_widget_config_from_storage(mixed $value): array
{
    return traffic_widget_normalize_config(dashboard_widget_decode_config($value)) ?? traffic_widget_defaults();
}

/** Storage normalization stays independent of the current provider registry. */
function traffic_widget_providers_valid(array $routes): bool
{
    foreach ($routes as $route) {
        if (!traffic_provider_accepts_route($route)) {
            return false;
        }
    }
    return $routes !== [];
}

function traffic_widget_create(int $ownerId, int $location, string $style, int $width, array $config, int $height = 1): int
{
    $normalized = traffic_widget_normalize_config($config);
    if ($normalized === null || !traffic_widget_providers_valid($normalized['routes'])) {
        throw new InvalidArgumentException('Traffic Widget settings are invalid.');
    }
    return information_widget_create_record($ownerId, $location, 'traffic', $style, $width, $height, $normalized);
}

function traffic_widget_update(int $ownerId, int $widgetId, string $style, int $width, array $config, int $height = 1): bool
{
    $normalized = traffic_widget_normalize_config($config);
    if ($normalized === null || !traffic_widget_providers_valid($normalized['routes'])) {
        throw new InvalidArgumentException('Traffic Widget settings are invalid.');
    }
    return information_widget_update_record($ownerId, $widgetId, 'traffic', $style, $width, $height, $normalized);
}

function traffic_widget_delete(int $ownerId, int $widgetId): bool
{
    return information_widget_delete_record($ownerId, $widgetId, 'traffic');
}

function traffic_widget_owned_config(int $ownerId, int $widgetId): ?array
{
    $row = information_widget_owned_record($ownerId, $widgetId, 'traffic');
    if ($row === null) {
        return null;
    }
    return traffic_widget_normalize_config(dashboard_widget_decode_config($row['widget_config'] ?? null));
}
