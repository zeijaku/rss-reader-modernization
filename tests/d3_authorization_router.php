<?php
declare(strict_types=1);

// Test-only loopback router. Never copy into public or release packages.
$root = getenv('RSS_D3_ROOT');
if (PHP_SAPI !== 'cli-server' || !is_string($root) || $root === '') { http_response_code(404); exit; }
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if ($path === '/ready') { echo 'ready'; return; }
if (in_array($path, ['/login-a', '/login-b'], true)) {
    require_once $root . '/app/bootstrap.php';
    app_session_start();
    app_session_login($path === '/login-a' ? 42 : 99);
    header('Content-Type: text/plain');
    echo app_csrf_token();
    return;
}
if ($path === '/expire') {
    require_once $root . '/app/bootstrap.php';
    app_session_start();
    if (app_session_user_id() === null) { http_response_code(401); return; }
    $_SESSION['last_activity'] = time() - SESSION_IDLE_TIMEOUT - 10;
    echo 'expired';
    return;
}
$allowed = ['/api_v1.php','/calendar_color_api.php','/calendar_recurrence_api.php','/calendar_source_api.php',
    '/file_content.php','/file_preview_api.php','/file_upload_api.php','/file-library.php',
    '/remote-files.php','/remote-editor.php','/remote_file_content.php','/remote_file_bulk_zip.php',
    '/remote_file_editor_api.php','/remote_file_preview_api.php','/remote_file_upload_api.php',
    '/mail_oauth_google.php','/reader_image.php','/logout.php','/connection_probe.php'];
if (!in_array($path, $allowed, true)) { http_response_code(404); return; }
$_SERVER['SCRIPT_NAME'] = $path;
require $root . '/public' . $path;
