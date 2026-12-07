<?php

declare(strict_types=1);

$root = getenv('RSS_RUNTIME_TEST_ROOT') ?: dirname(__DIR__);
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

if ($uri === '/__test_login') {
    require_once $root . '/app/bootstrap.php';
    // V1.32-G Session Registry is part of the real login path. The HTTP fixture
    // provides only that additive table so login exercises the production
    // registry boundary; later API mutation tests still fail safely because
    // application content tables are intentionally absent.
    $pdo = conn_db();
    $pdo->exec('CREATE TABLE IF NOT EXISTS ' . db_table_identifier('user_info')
        . ' (user_id INTEGER PRIMARY KEY, user_flag INTEGER NOT NULL DEFAULT 0, user_date TEXT, user_email TEXT, user_password TEXT)');
    $pdo->exec('INSERT OR IGNORE INTO ' . db_table_identifier('user_info')
        . " (user_id, user_flag, user_date, user_email, user_password) VALUES (42,0,'2026-01-01','fixture42','fixture')");
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS ' . db_table_identifier('auth_session') . ' ('
        . 'auth_session_id INTEGER PRIMARY KEY AUTOINCREMENT,'
        . 'auth_session_user_id INTEGER NOT NULL,'
        . 'auth_session_token_hash TEXT NOT NULL UNIQUE,'
        . 'auth_session_remember_selector TEXT NULL,'
        . 'auth_session_client_label TEXT NOT NULL,'
        . 'auth_session_created_at TEXT NOT NULL,'
        . 'auth_session_last_seen_at TEXT NOT NULL,'
        . 'auth_session_expires_at TEXT NOT NULL,'
        . 'auth_session_revoked_at TEXT NULL'
        . ')'
    );
    app_session_start();
    app_session_login(42);
    header('Content-Type: text/plain; charset=UTF-8');
    echo app_csrf_token();
    return true;
}

if ($uri === '/api_v1.php') {
    require $root . '/public/api_v1.php';
    return true;
}

if ($uri === '/calendar_source_api.php') {
    require $root . '/public/calendar_source_api.php';
    return true;
}

if (in_array($uri, ['/remote_file_content.php', '/remote_file_preview_api.php', '/remote_file_editor_api.php', '/remote_file_upload_api.php', '/remote_file_bulk_zip.php', '/file_upload_api.php', '/file_preview_api.php', '/file_content.php', '/reader_image.php'], true)) {
    require $root . '/public' . $uri;
    return true;
}

if ($uri === '/calendar_color_api.php') {
    require $root . '/public/calendar_color_api.php';
    return true;
}

if ($uri === '/calendar_recurrence_api.php') {
    require $root . '/public/calendar_recurrence_api.php';
    return true;
}

$file = realpath($root . '/public' . $uri);
$public = realpath($root . '/public');
if (is_string($file) && is_string($public) && str_starts_with($file, $public . DIRECTORY_SEPARATOR) && is_file($file)) {
    return false;
}

if ($uri === '/' || $uri === '/index.php') {
    require $root . '/public/index.php';
    return true;
}

// A missing/non-public target must not fall through to the built-in server's
// directory-index fallback (PHP versions differ in how that fallback behaves).
http_response_code(404);
header('Content-Type: text/plain; charset=UTF-8');
echo 'Not Found';
return true;
