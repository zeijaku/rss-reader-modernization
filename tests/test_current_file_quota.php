<?php
declare(strict_types=1);

$worker = ($argv[1] ?? '') === '--worker';
$socket = $worker ? ($argv[2] ?? '') : ($argv[1] ?? '');
$root = $worker ? $argv[3] : (($argv[2] ?? sys_get_temp_dir()) . '/rss-quota-' . bin2hex(random_bytes(6)));
if (!$worker) { mkdir($root, 0700); mkdir($root . '/files', 0700); }
define('DB_TABLE_PREFIX', 'quota_');
define('APP_FILE_UPLOAD_DIR', $root . '/files');
function app_env(string $key, ?string $default = null): ?string {
    $v = getenv($key); return $v === false ? $default : $v;
}
function app_now(): string { return '2026-01-01 00:00:00'; }
function conn_db(): PDO { return $GLOBALS['quota_db']; }
putenv('APP_FILE_QUOTA_MAX_BYTES=100');
putenv('APP_FILE_QUOTA_MAX_COUNT=2');
require dirname(__DIR__) . '/app/user_file.php';
$mysql = $socket !== '';
$pdo = new PDO($mysql ? 'mysql:unix_socket=' . $socket . ';dbname=rss_d4_test;charset=utf8mb4' : 'sqlite:' . $root . '/quota.sqlite',
    $mysql ? 'root' : null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES=>false]);
$GLOBALS['quota_db'] = $pdo;
if (!$mysql) { $pdo->exec('PRAGMA busy_timeout=5000'); }
function fixture(string $name, int $bytes): string {
    global $root;
    $path = $root . '/' . $name;
    file_put_contents($path, str_repeat('x', $bytes));
    return $path;
}
function upload_fixture(int $owner, string $path): array {
    return user_file_store_upload($owner, ['name'=>'sample.txt','tmp_name'=>$path,'error'=>UPLOAD_ERR_OK,'size'=>filesize($path)],
        static fn(string $p): bool => true, static fn(string $a,string $b): bool => copy($a,$b));
}
if ($worker) {
    $path = fixture('worker-' . $argv[4], 30);
    try { user_file_store_local_file(3,$path,'race.txt'); echo 'accepted'; }
    catch (UserFileUploadException $e) { echo $e->errorCode; }
    exit(0);
}
$failed = 0;
function check(bool $ok, string $label): void {
    global $failed; echo ($ok?'PASS':'FAIL') . ': ' . $label . PHP_EOL; if (!$ok) { $failed++; }
}
function denied(callable $fn, string $code): bool {
    try { $fn(); return false; } catch (UserFileUploadException $e) { return $e->errorCode === $code; }
}
try {
    $engine = $mysql ? ' ENGINE=InnoDB' : '';
    $pdo->exec('CREATE TABLE quota_user_info (user_id INTEGER PRIMARY KEY,user_flag INTEGER NOT NULL)' . $engine);
    $auto = $mysql ? 'INTEGER PRIMARY KEY AUTO_INCREMENT' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $pdo->exec('CREATE TABLE quota_user_file (file_id ' . $auto . ',file_owner INTEGER NOT NULL,file_original_name VARCHAR(255),file_stored_name VARCHAR(255),file_mime_type VARCHAR(127),file_extension VARCHAR(8),file_size INTEGER NOT NULL,file_created_at VARCHAR(32),file_flag INTEGER NOT NULL DEFAULT 0)' . $engine);
    $pdo->exec('INSERT INTO quota_user_info VALUES (1,0),(2,0),(3,0),(4,1),(5,0)');
    $first = upload_fixture(1,fixture('first',60));
    user_file_store_local_file(1,fixture('second',40),'second.txt');
    check((int)$pdo->query('SELECT SUM(file_size) FROM quota_user_file WHERE file_owner=1')->fetchColumn()===100,'upload and import share exact byte/count boundary');
    $source = fixture('third',10);
    check(denied(fn()=>user_file_store_local_file(1,$source,'third.txt',true),'file_quota_exceeded') && is_file($source),'over quota denied before source move');
    check(denied(fn()=>upload_fixture(1,$source),'file_quota_exceeded'),'direct upload over quota denied');
    user_file_store_local_file(2,$source,'other.txt');
    check((int)$pdo->query('SELECT COUNT(*) FROM quota_user_file WHERE file_owner=2')->fetchColumn()===1,'owner quotas isolated');
    $pdo->exec('UPDATE quota_user_file SET file_flag=1 WHERE file_id=' . (int)$first['file_id']);
    user_file_store_local_file(1,$source,'freed.txt');
    check((int)$pdo->query('SELECT COUNT(*) FROM quota_user_file WHERE file_owner=1 AND file_flag=0')->fetchColumn()===2,'deleted logical rows release quota');
    check(denied(fn()=>user_file_store_local_file(4,$source,'inactive.txt'),'file_quota_unavailable'),'inactive owner denied');
    putenv('APP_FILE_QUOTA_MAX_COUNT=0');
    check(denied(fn()=>user_file_store_local_file(5,fixture('over',101),'over.txt'),'file_quota_exceeded'),'byte limit alone rejects oversized aggregate');
    putenv('APP_FILE_QUOTA_MAX_BYTES=0');
    putenv('APP_FILE_QUOTA_MAX_COUNT=1');
    user_file_store_local_file(5,$source,'count.txt');
    check(denied(fn()=>user_file_store_local_file(5,$source,'count2.txt'),'file_quota_exceeded'),'count limit alone rejects additional file');
    putenv('APP_FILE_QUOTA_MAX_BYTES=invalid');
    check(denied(fn()=>user_file_store_local_file(2,$source,'invalid.txt'),'file_quota_unavailable'),'invalid configuration fails closed');
    putenv('APP_FILE_QUOTA_MAX_BYTES=100');
    putenv('APP_FILE_QUOTA_MAX_COUNT=2');
    // A failed INSERT must roll back the admission and clean the destination.
    $before = count(glob(APP_FILE_UPLOAD_DIR . '/*'));
    $pdo->exec('CREATE UNIQUE INDEX quota_unique_name ON quota_user_file(file_owner,file_original_name)');
    try { user_file_store_local_file(2,$source,'other.txt'); check(false,'duplicate metadata must fail'); }
    catch (PDOException) { check(count(glob(APP_FILE_UPLOAD_DIR . '/*'))===$before,'failed metadata insert cleans destination'); }
    user_file_store_local_file(2,$source,'after.txt');
    check((int)$pdo->query('SELECT COUNT(*) FROM quota_user_file WHERE file_owner=2')->fetchColumn()===2,'quota lock released after failure');
    // Separate connections/processes contend for one remaining slot.
    user_file_store_local_file(3,fixture('race-base',30),'base.txt');
    $procs=[];
    foreach (['a','b'] as $id) {
        $p=proc_open([PHP_BINARY,__FILE__,'--worker',$socket,$root,$id],[1=>['pipe','w'],2=>['pipe','w']],$pipes);
        if (!is_resource($p)) { throw new RuntimeException('worker start failed'); }
        $procs[]=[$p,$pipes];
    }
    $out=[];
    foreach ($procs as [$p,$pipes]) {
        $out[]=trim(stream_get_contents($pipes[1]));
        fclose($pipes[1]); fclose($pipes[2]);
        check(proc_close($p)===0,'quota worker exits normally');
    }
    sort($out);
    check($out===['accepted','file_quota_exceeded'],'two concurrent writers cannot exceed one available slot');
    check((int)$pdo->query('SELECT COUNT(*) FROM quota_user_file WHERE file_owner=3')->fetchColumn()===2,'concurrent metadata count remains within quota');
} finally {
    if ($mysql) { $pdo->exec('DROP TABLE IF EXISTS quota_user_file'); $pdo->exec('DROP TABLE IF EXISTS quota_user_info'); }
    foreach (glob($root . '/files/*') as $file) { @unlink($file); }
    @rmdir($root . '/files');
    foreach (glob($root . '/*') as $file) { @unlink($file); }
    @rmdir($root);
}
exit($failed===0?0:1);
