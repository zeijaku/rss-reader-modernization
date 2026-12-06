<?php

declare(strict_types=1);

/**
 * Fixed server-side source registry. A provider is a feed, not an agency.
 * No user-supplied URL, agency ID or route ID is interpolated into a fetch URL.
 * Published sources: https://www.bus-kyo.or.jp/gtfs-open-data (CC0).
 * The registry describes availability, not verified current service status.
 */
function traffic_providers(): array
{
    $providers = [];
    foreach ([
        'hiroden' => [8, '広島電鉄バス', 'https://www.hiroden.co.jp/traffic/info/'],
        'hirobus' => [9, '広島バス', 'https://hirobus-info-rosen.jp/'],
        'hirokotsu' => [10, '広島交通', 'https://www.hiroko-group.co.jp/kotsu/rosen_unkou.htm'],
    ] as $id => [$feed, $name, $official]) {
        $base = 'https://ajt-mobusta-gtfs.mcapps.jp';
        $providers[$id] = [
            'id' => $id, 'name' => $name, 'mode' => 'bus', 'kind' => 'gtfs',
            'timezone' => 'Asia/Tokyo', 'license' => 'CC0-1.0',
            'source_url' => 'https://www.bus-kyo.or.jp/gtfs-open-data',
            'official_url' => $official,
            'feeds' => [
                'static' => "$base/static/$feed/current_data.zip",
                'trip_updates' => "$base/realtime/$feed/trip_updates.bin",
                'alerts' => "$base/realtime/$feed/alerts.bin",
            ],
            'fixed_agency_id' => null, 'fixed_routes' => [],
        ];
    }
    // These are local catalog IDs, not GTFS IDs. Official pages are links only.
    foreach ([
        'jr_west' => ['JR西日本', 'rail', 'https://trafficinfo.westjr.co.jp/', [
            'sanyo_hiroshima' => '山陽本線（広島地区）', 'kure' => '呉線', 'kabe' => '可部線', 'geibi' => '芸備線',
        ]],
        'hiroden_tram' => ['広島電鉄 電車', 'tram', 'https://www.hiroden.co.jp/traffic/info/', [
            'city' => '市内線', 'miyajima' => '宮島線',
        ]],
        'astram' => ['アストラムライン', 'rail', 'https://www.astramline.co.jp/', [
            'main' => 'アストラムライン',
        ]],
    ] as $id => [$name, $mode, $official, $routes]) {
        $providers[$id] = [
            'id' => $id, 'name' => $name, 'mode' => $mode, 'kind' => 'link_only',
            'timezone' => 'Asia/Tokyo', 'license' => null, 'source_url' => null,
            'official_url' => $official, 'feeds' => [],
            'fixed_agency_id' => $id, 'fixed_routes' => $routes,
        ];
    }
    return $providers;
}

function traffic_provider(mixed $id): ?array
{
    return is_string($id) ? (traffic_providers()[$id] ?? null) : null;
}

/** Only registered machine-readable endpoints may reach the future fetcher. */
function traffic_provider_feed_url(mixed $providerId, mixed $feedType): ?string
{
    $provider = traffic_provider($providerId);
    if ($provider === null || $provider['kind'] !== 'gtfs' || !is_string($feedType)) {
        return null;
    }
    return $provider['feeds'][$feedType] ?? null;
}

/**
 * D3 checks provider identity and the fixed link-only catalog.
 * GTFS agency/route existence must be checked against the parsed static
 * catalog before the public create/update API is exposed (D4/D5/D12).
 */
function traffic_provider_accepts_route(array $route): bool
{
    $provider = traffic_provider($route['provider_id'] ?? null);
    if ($provider === null || traffic_widget_validate_id($route['agency_id'] ?? null) === null
        || traffic_widget_validate_id($route['route_id'] ?? null) === null) {
        return false;
    }
    if ($provider['kind'] === 'gtfs') {
        return true;
    }
    return $route['agency_id'] === $provider['fixed_agency_id']
        && array_key_exists($route['route_id'], $provider['fixed_routes']);
}

/** Private server opt-in. Missing/non-boolean flags fail closed. */
function traffic_rail_publication_enabled(mixed $provider): bool
{
    return match ($provider) {
        'jr_west' => defined('APP_TRAFFIC_JR_PUBLICATION_ENABLED') && APP_TRAFFIC_JR_PUBLICATION_ENABLED === true,
        'hiroden_tram' => defined('APP_TRAFFIC_HIRODEN_TRAM_PUBLICATION_ENABLED') && APP_TRAFFIC_HIRODEN_TRAM_PUBLICATION_ENABLED === true,
        default => false,
    };
}

/** Keep fixed-route registry validation separate from public availability. */
function traffic_provider_public_kind(array $provider): string
{
    return traffic_rail_publication_enabled($provider['id'] ?? null) && ($provider['kind'] ?? null) === 'link_only'
        ? 'rail_publication' : $provider['kind'];
}
