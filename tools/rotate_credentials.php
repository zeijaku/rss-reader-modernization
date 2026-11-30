<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
ini_set('display_errors','0');
ini_set('zend.exception_ignore_args','1');
try {
    if ($argc !== 3 || !in_array($argv[1], ['mail','smtp','remote','totp','ics'], true)
        || !in_array($argv[2], ['--dry-run','--apply'], true)) {
        fwrite(STDERR, "Usage: php tools/rotate_credentials.php mail|smtp|remote|totp|ics --dry-run|--apply\n");
        exit(2);
    }
    require_once dirname(__DIR__) . '/app/common/common_conf.php';
    require_once dirname(__DIR__) . '/app/common/common_db.php';
    require_once dirname(__DIR__) . '/app/mail/mail_crypto.php';
    require_once dirname(__DIR__) . '/app/auth_totp.php';
    require_once dirname(__DIR__) . '/app/remote_file/remote_bootstrap.php';
    require_once dirname(__DIR__) . '/app/validation.php';
    require_once dirname(__DIR__) . '/app/calendar_ics.php';
    require_once dirname(__DIR__) . '/app/credential_rotation.php';
    $pdo = conn_db();
    if ($argv[2] === '--apply') {
        $check = credential_rotation_run($pdo, $argv[1], false);
        if ($check['invalid'] !== 0) { fwrite(STDERR, "Preflight failed. No writes.\n"); exit(1); }
    }
    $result = credential_rotation_run($pdo, $argv[1], $argv[2] === '--apply');
    echo json_encode($result, JSON_THROW_ON_ERROR), PHP_EOL;
    exit($result['invalid'] || $result['conflict'] ? 1 : 0);
} catch (Throwable $e) {
    fwrite(STDERR, "Rotation failed. Earlier committed batches may remain; rerun dry-run.\n");
    exit(1);
}
