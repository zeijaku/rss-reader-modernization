<?php
declare(strict_types=1);
require __DIR__ . '/test_current_credential_rotation_crypto.php';
require dirname(__DIR__) . '/app/credential_rotation.php';
putenv('APP_MAIL_CREDENTIAL_OLD_KEYS_JSON='.json_encode(['old'=>base64_encode($old['APP_MAIL_CREDENTIAL'])]));
function db_table_identifier(string $name): string { return $name; }
$socket = $argv[1] ?? null;
$mysql = $socket !== null;
$pdo = new PDO($mysql ? 'mysql:unix_socket='.$socket.';dbname=rss_d4_test;charset=utf8mb4' : 'sqlite::memory:', $mysql?'root':null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
$pdo->exec('CREATE TABLE mail_account (mail_account_id INTEGER PRIMARY KEY, mail_account_owner INTEGER, mail_account_secret TEXT, mail_account_smtp_secret TEXT, mail_account_flag INTEGER)');
$pdo->exec('CREATE TABLE remote_connection (remote_connection_id INTEGER PRIMARY KEY, remote_connection_owner INTEGER, remote_connection_secret TEXT)');
$pdo->exec('CREATE TABLE auth_totp (auth_totp_user_id INTEGER PRIMARY KEY, auth_totp_secret TEXT, auth_totp_last_used_step INTEGER)');
$v=$values[0];
$insert=$pdo->prepare('INSERT INTO mail_account VALUES (?,?,?,?,?)');
for($i=1;$i<=5;$i++){
    $insert->execute([$i,1,legacy($v,mail_crypto_aad(1,$i),$old['APP_MAIL_CREDENTIAL']),$i===1?null:legacy($v,mail_crypto_smtp_aad(1,$i),$old['APP_MAIL_CREDENTIAL']),$i===5?1:0]);
}
$remote=['private_key'=>"-----BEGIN TEST-----\r\nabc\r\n-----END TEST-----\n",'passphrase'=>$v];
$pdo->prepare('INSERT INTO remote_connection VALUES (?,?,?)')->execute([1,1,legacy(json_encode($remote,JSON_THROW_ON_ERROR),remote_crypto_aad(1,1),$old['APP_REMOTE_CREDENTIAL'])]);
$pdo->prepare('INSERT INTO auth_totp VALUES (?,?,?)')->execute([1,$e,12345]);
$before=$pdo->query('SELECT * FROM mail_account ORDER BY mail_account_id')->fetchAll(PDO::FETCH_ASSOC);
verify(credential_rotation_run($pdo,'mail',false,2)['pending']===5);
verify($before===$pdo->query('SELECT * FROM mail_account ORDER BY mail_account_id')->fetchAll(PDO::FETCH_ASSOC));
$pdo->exec("UPDATE mail_account SET mail_account_secret='invalid' WHERE mail_account_id=4");
verify(credential_rotation_run($pdo,'mail',false,2)['invalid']===1);
rejected(fn()=>credential_rotation_run($pdo,'mail',true,2));
verify(str_starts_with($pdo->query('SELECT mail_account_secret FROM mail_account WHERE mail_account_id=1')->fetchColumn(),'v1.new.'));
verify($before[2]['mail_account_secret']===$pdo->query('SELECT mail_account_secret FROM mail_account WHERE mail_account_id=3')->fetchColumn());
$pdo->prepare('UPDATE mail_account SET mail_account_secret=? WHERE mail_account_id=4')->execute([$before[3]['mail_account_secret']]);
verify(credential_rotation_run($pdo,'mail',true,2)['updated']===3);
verify(credential_rotation_run($pdo,'smtp',true,2)['updated']===4);
verify(credential_rotation_run($pdo,'remote',true,2)['updated']===1);
verify(credential_rotation_run($pdo,'totp',true,2)['updated']===1);
foreach($pdo->query('SELECT * FROM mail_account') as $row){
    verify(mail_crypto_decrypt(1,(int)$row['mail_account_id'],$row['mail_account_secret'])===$v);
    if($row['mail_account_smtp_secret']!==null){verify(mail_crypto_decrypt_smtp(1,(int)$row['mail_account_id'],$row['mail_account_smtp_secret'])===$v);}
}
verify(remote_crypto_decrypt(1,1,$pdo->query('SELECT remote_connection_secret FROM remote_connection')->fetchColumn())===$remote);
verify(auth_totp_decrypt_secret(1,$pdo->query('SELECT auth_totp_secret FROM auth_totp')->fetchColumn())===$t);
verify((int)$pdo->query('SELECT auth_totp_last_used_step FROM auth_totp')->fetchColumn()===12345);
foreach(['mail','smtp','remote','totp'] as $target){$result=credential_rotation_run($pdo,$target,true,2);verify($result['updated']===0&&$result['invalid']===0&&$result['pending']===0);}
echo "PASS: real credential rotation, dry-run, batch rollback and restart\n";
function app_validate_feed_url(mixed $v): ?string { return is_string($v)&&filter_var($v,FILTER_VALIDATE_URL)!==false?$v:null; }
require dirname(__DIR__).'/app/calendar_ics.php';
if (!$mysql) { $pdo->exec('CREATE TABLE calendar_ics_subscription (ics_id INTEGER PRIMARY KEY, ics_owner INTEGER, ics_url TEXT, ics_raw TEXT)'); }
$base='https://calendar.example.com/private.ics?token=';
$url=$base.str_repeat('x',2048-strlen($base));
$pdo->prepare('INSERT INTO calendar_ics_subscription (ics_id,ics_owner,ics_url,ics_raw) VALUES (?,?,?,?)')->execute([1,42,$url,'synthetic cached data']);
putenv('APP_ICS_URL_CRYPTO_MODE=migrate');
putenv('APP_ICS_URL_KEY_ID=new');
putenv('APP_ICS_URL_KEY_B64='.base64_encode(random_bytes(32)));
verify(credential_rotation_run($pdo,'ics',false)['pending']===1);
verify($pdo->query('SELECT ics_url FROM calendar_ics_subscription')->fetchColumn()===$url);
verify(credential_rotation_run($pdo,'ics',true)['updated']===1);
$stored=$pdo->query('SELECT ics_url FROM calendar_ics_subscription')->fetchColumn();
verify(strlen($stored)>2048 && !str_contains($stored,'token='));
putenv('APP_ICS_URL_CRYPTO_MODE=enforce');
verify(calendar_ics_crypto_read(42,1,$stored)===$url);
rejected(fn()=>calendar_ics_crypto_read(43,1,$stored));
rejected(fn()=>calendar_ics_crypto_read(42,2,$stored));
rejected(fn()=>calendar_ics_crypto_read(42,1,$url));
verify(credential_rotation_run($pdo,'ics',false)['pending']===0);
verify($pdo->query('SELECT ics_raw FROM calendar_ics_subscription')->fetchColumn()==='synthetic cached data');
if ($mysql) {
    // Restore independently encrypted synthetic DB into a second database.
    // Keys remain in this process, not in SQL, shell arguments or CI logs.
    $dir=$argv[2];
    $keyfile=$dir.'/backup.identity';
    $backup=$dir.'/backup.sql.age';
    $cmd=static function(string $command): void { exec('bash -o pipefail -c '.escapeshellarg($command),$output,$status); verify($status===0); };
    $sock=escapeshellarg($socket);
    $identity=escapeshellarg($keyfile);
    $archive=escapeshellarg($backup);
    $cmd('umask 077; age-keygen -o '.$identity.' 2>/dev/null');
    $recipient=trim((string)shell_exec('age-keygen -y '.$identity));
    verify(str_starts_with($recipient,'age1'));
    $cmd('umask 077; mariadb-dump --no-defaults --socket='.$sock.' -u root --single-transaction rss_d4_test | age -r '.escapeshellarg($recipient).' -o '.$archive);
    $cmd('age -d -i '.$identity.' '.$archive.' | mariadb --no-defaults --socket='.$sock.' -u root rss_d4_restore');
    $restored=new PDO('mysql:unix_socket='.$socket.';dbname=rss_d4_restore;charset=utf8mb4','root',null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
    foreach(['mail','smtp','remote','totp','ics'] as $target){$result=credential_rotation_run($restored,$target,false);verify($result['pending']===0&&$result['invalid']===0&&$result['scanned']>0);}
    verify(calendar_ics_crypto_read(42,1,$restored->query('SELECT ics_url FROM calendar_ics_subscription')->fetchColumn())===$url);
    verify(auth_totp_decrypt_secret(1,$restored->query('SELECT auth_totp_secret FROM auth_totp')->fetchColumn())===$t);
    $key=getenv('APP_ICS_URL_KEY_B64');
    putenv('APP_ICS_URL_KEY_B64='.base64_encode(random_bytes(32)));
    verify(credential_rotation_run($restored,'ics',false)['invalid']===1);
    putenv('APP_ICS_URL_KEY_B64='.$key);
    echo "PASS: encrypted MariaDB dump and isolated restore with separate keys\n";
}
echo "PASS: ICS URL migration, max bytes, owner isolation and enforce mode\n";
