<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/app/feed/feed_fetch_service.php';
require_once dirname(__DIR__) . '/app/view/feed_preview.php';

const APP_FEED_CACHE_ENABLED = true;
const APP_FEED_CACHE_TTL_SECONDS = 60;
const APP_HTTP_MAX_BYTES = 65536;
const DB_TABLE_PREFIX = 'test_';
define('APP_FEED_CACHE_DIR', sys_get_temp_dir() . '/preview-' . bin2hex(random_bytes(12)));

function conn_db(): PDO
{
    static $db;
    return $db ??= new PDO('sqlite::memory:');
}

function app_env_bool(string $key, bool $default): bool
{
    global $setting;
    if ($setting === 'invalid') {
        throw new RuntimeException('Bad config');
    }
    return $key === 'APP_FEED_PREVIEW_ENABLED' ? ($setting ?? $default) : false;
}

function app_validate_feed_url(string $url): ?string
{
    return preg_match('~^https://example\.test/rss(/[1-8])?$~D', $url) ? $url : null;
}

function preview_check(bool $ok, string $message): void
{
    if (!$ok) {
        throw new RuntimeException($message);
    }
}

