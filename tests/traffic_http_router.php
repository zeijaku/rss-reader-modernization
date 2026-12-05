<?php

declare(strict_types=1);

// Loopback fixture router, never included in the runtime package.
if (PHP_SAPI !== 'cli-server' || getenv('APP_ENV') !== 'testing' || getenv('DB_DRIVER') !== 'sqlite') {
    http_response_code(404);
    return true;
}
$root = dirname(__DIR__);
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if ($uri === '/api_v1.php') {
    require $root . '/public/api_v1.php';
    return true;
}
$owners = ['/__traffic_owner_a' => 581842, '/__traffic_owner_b' => 581843];
if (!isset($owners[$uri])) {
    http_response_code(404);
    return true;
}
require_once $root . '/app/bootstrap.php';
$pdo = conn_db();
$pdo->exec('CREATE TABLE IF NOT EXISTS ' . db_table_identifier('user_info')
    . ' (user_id INTEGER PRIMARY KEY, user_flag INTEGER NOT NULL DEFAULT 0, user_date TEXT, user_email TEXT, user_password TEXT)');
$pdo->exec('CREATE TABLE IF NOT EXISTS ' . db_table_identifier('auth_session') . ' (
    auth_session_id INTEGER PRIMARY KEY AUTOINCREMENT, auth_session_user_id INTEGER NOT NULL,
    auth_session_token_hash TEXT NOT NULL UNIQUE, auth_session_remember_selector TEXT NULL,
    auth_session_client_label TEXT NOT NULL, auth_session_created_at TEXT NOT NULL,
    auth_session_last_seen_at TEXT NOT NULL, auth_session_expires_at TEXT NOT NULL,
    auth_session_revoked_at TEXT NULL)');
$pdo->exec('CREATE TABLE IF NOT EXISTS ' . db_table_identifier('dashboard_widget') . ' (
    widget_id INTEGER PRIMARY KEY AUTOINCREMENT, widget_owner INTEGER NOT NULL,
    widget_location INTEGER NOT NULL, widget_type TEXT NOT NULL, widget_reference_id INTEGER,
    widget_sort_order INTEGER NOT NULL, widget_width INTEGER NOT NULL, widget_height INTEGER NOT NULL,
    widget_style TEXT NOT NULL, widget_config TEXT, widget_flag INTEGER NOT NULL,
    widget_created_at TEXT NOT NULL, widget_updated_at TEXT NOT NULL)');
$owner = $owners[$uri];
$stmt = $pdo->prepare('INSERT OR IGNORE INTO ' . db_table_identifier('user_info')
    . ' (user_id,user_flag,user_date,user_email,user_password) VALUES (?,0,?,?,?)');
$stmt->execute([$owner,'2026-01-01','traffic-fixture-'.$owner,'fixture']);
app_session_start();
app_session_login($owner);
header('Content-Type: text/plain; charset=UTF-8');
echo app_csrf_token();
return true;
