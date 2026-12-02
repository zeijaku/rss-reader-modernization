<?php
declare(strict_types=1);

// Isolated recovery exercise: synthetic data only; never connect to a real
// provider or configured database. Existing D4 MariaDB/age gate covers crypto.
$root = sys_get_temp_dir() . '/rss-d7-recovery-' . bin2hex(random_bytes(8));
if (!mkdir($root, 0700)) { throw new RuntimeException('Temporary workspace unavailable'); }
define('DB_TABLE_PREFIX', 'd7_');
define('APP_FILE_UPLOAD_DIR', $root . '/live/files');
define('OPENAI_WIDGET_USAGE_ROOT', $root . '/live/usage');
function app_env(string $key, ?string $default = null): ?string {
    $value = getenv($key); return $value === false ? $default : $value;
}
function app_now(): string { return '2026-01-01 00:00:00'; }
function conn_db(): PDO { return $GLOBALS['d7_db']; }
function d7_check(bool $condition, string $label): void {
    if (!$condition) { throw new RuntimeException('FAIL: ' . $label); }
    echo "PASS: {$label}\n";
}
function d7_remove(string $path): void {
    if (is_dir($path) && !is_link($path)) {
        foreach (scandir($path) ?: [] as $name) {
            if ($name !== '.' && $name !== '..') { d7_remove($path . '/' . $name); }
        }
        rmdir($path);
    } elseif (file_exists($path) || is_link($path)) { unlink($path); }
}
function d7_copy(string $from, string $to): void {
    if (is_link($from)) { throw new RuntimeException('Unexpected fixture symlink'); }
    if (is_dir($from)) {
        if (!mkdir($to, 0700)) { throw new RuntimeException('Unable to restore fixture directory'); }
        foreach (scandir($from) ?: [] as $name) {
            if ($name === '.' || $name === '..' || str_ends_with($name, '.lock')) { continue; }
            d7_copy($from . '/' . $name, $to . '/' . $name);
        }
    } elseif (!copy($from, $to) || !chmod($to, 0600)) {
        throw new RuntimeException('Unable to copy fixture file');
    }
}
function d7_open_db(string $path): PDO {
    return new PDO('sqlite:' . $path, null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
}
putenv('APP_FILE_QUOTA_MAX_BYTES=0');
putenv('APP_FILE_QUOTA_MAX_COUNT=0');
putenv('APP_OPENAI_MONTHLY_LIMIT_USD=5.00');
putenv('APP_OPENAI_OWNER_MONTHLY_LIMIT_USD=5.00');
require dirname(__DIR__) . '/app/openai_usage.php';
require dirname(__DIR__) . '/app/user_file.php';
require dirname(__DIR__) . '/app/file_library.php';
$usageOnly = in_array('--usage-only', $argv, true);
try {
    mkdir($root . '/live', 0700);
    $ids = [];
    $digests = [];
    if (!$usageOnly) {
        if (!extension_loaded('pdo_sqlite')) { throw new RuntimeException('pdo_sqlite required for D7 recovery'); }
        $GLOBALS['d7_db'] = d7_open_db($root . '/live/files.sqlite');
        conn_db()->exec('CREATE TABLE d7_user_file (file_id INTEGER PRIMARY KEY AUTOINCREMENT,file_owner INTEGER NOT NULL,file_original_name TEXT,file_stored_name TEXT,file_mime_type TEXT,file_extension TEXT,file_size INTEGER,file_created_at TEXT,file_flag INTEGER NOT NULL DEFAULT 0)');
        foreach ([7,8] as $owner) {
            $source = $root . '/source-' . $owner;
            file_put_contents($source, "Synthetic recovery content for owner {$owner}\n");
            $digests[$owner] = hash_file('sha256', $source);
            $ids[$owner] = user_file_store_local_file($owner, $source, 'fixture.txt')['file_id'];
        }
        d7_check(user_file_library_find_owned(8, $ids[7]) === null && user_file_library_find_owned(7, $ids[8]) === null,
            'D7 pre-backup file owner separation');
    }
    $now = time();
    $payload = ['model'=>'gpt-6-luna','input'=>[['role'=>'user','content'=>'Synthetic backup fixture']],
        'max_output_tokens'=>1000,'prompt_cache_options'=>['ttl'=>'30m']];
    $request = static fn(): string => $now . '-' . bin2hex(random_bytes(16));
    $successId = $request(); $uncertainId = $request(); $otherId = $request();
    $calls = 0;
    $success = static function () use (&$calls): array {
        $calls++;
        return ['status'=>200,'body'=>'{"usage":{"input_tokens":1000,"output_tokens":100}}'];
    };
    $uncertain = static function () use (&$calls): array {
        $calls++;
        return ['status'=>0,'body'=>'','timeout'=>true];
    };
    foreach ([[7,$successId,$success],[7,$uncertainId,$uncertain],[8,$otherId,$success]] as [$owner,$id,$transport]) {
        $result = openai_monthly_execute($owner,'fixture-key',$payload,$transport,$id,$now);
        d7_check(isset($result['response']), 'D7 synthetic GPT usage recorded');
    }
    $summaries = [7=>openai_monthly_summary(7,$now),8=>openai_monthly_summary(8,$now)];
    d7_check($calls === 3 && $summaries[7]['spent_usd'] > 0 && $summaries[7]['held_usd'] > 0
        && $summaries[8]['spent_usd'] > 0 && $summaries[8]['held_usd'] === 0.0,
        'D7 settled and uncertain amounts remain owner scoped');
    $credit = openai_usage_state(7);
    // All writes are stopped for the snapshot. Lock files are not copied.
    unset($GLOBALS['d7_db']);
    d7_copy($root . '/live', $root . '/backup');
    // Deliberately remove the live fixture state, then restore from backup.
    d7_remove($root . '/live');
    d7_copy($root . '/backup', $root . '/live');
    if (!$usageOnly) {
        $GLOBALS['d7_db'] = d7_open_db($root . '/live/files.sqlite');
        foreach ([7,8] as $owner) {
            $row = user_file_library_find_owned($owner,$ids[$owner]);
            $path = is_array($row) ? user_file_library_resolve_path($row) : null;
            d7_check(is_string($path) && user_file_library_content_is_intact($row,$path)
                && hash_file('sha256',$path) === $digests[$owner], 'D7 restored metadata and payload agree with original checksum');
            d7_check(user_file_library_find_owned($owner === 7 ? 8 : 7,$ids[$owner]) === null,
                'D7 restored file remains private to its owner');
        }
        $row = user_file_library_find_owned(7,$ids[7]);
        $path = user_file_library_resolve_path($row);
        unlink($path);
        clearstatcache();
        d7_check(user_file_library_resolve_path($row) === null, 'D7 missing restored payload fails closed');
    }
    foreach ([7,8] as $owner) {
        d7_check(openai_monthly_summary($owner,$now) === $summaries[$owner],
            'D7 restored monthly spent, held and remaining amounts unchanged');
    }
    $restoredCredit = openai_usage_state(7);
    unset($credit['monthly'], $restoredCredit['monthly']);
    d7_check($credit === $restoredCredit, 'D7 restored owner credit estimate unchanged');
    $never = static function (): array { throw new LogicException('Unexpected provider call during restore verification'); };
    foreach ([[7,$successId],[7,$uncertainId],[8,$otherId]] as [$owner,$id]) {
        d7_check(openai_monthly_execute($owner,'fixture-key',$payload,$never,$id,$now) === ['error'=>'duplicate'],
            'D7 restored journal rejects replay of settled or uncertain request');
    }
    putenv('APP_OPENAI_MONTHLY_LIMIT_USD=0.00');
    d7_check(openai_monthly_execute(7,'fixture-key',$payload,$never,$request(),$now) === ['error'=>'limit'],
        'D7 operator can suspend new GPT requests during recovery');
    putenv('APP_OPENAI_MONTHLY_LIMIT_USD=5.00');
    file_put_contents(openai_monthly_path(OPENAI_WIDGET_USAGE_ROOT,$now),'corrupt-fixture');
    d7_check(openai_monthly_execute(7,'fixture-key',$payload,$never,$request(),$now) === ['error'=>'unavailable'],
        'D7 corrupt restored accounting is not silently reset');
} finally {
    unset($GLOBALS['d7_db']);
    d7_remove($root);
}
echo "PASS: D7 isolated recovery fixture" . ($usageOnly ? " (usage only)" : " (database, payloads, usage and replay journal)") . "\n";
