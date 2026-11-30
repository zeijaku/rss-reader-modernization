<?php
declare(strict_types=1);
$root = dirname(__DIR__);
require $root . '/app/mail/mail_crypto.php';
require $root . '/app/remote_file/remote_exception.php';
require $root . '/app/remote_file/remote_crypto.php';
require $root . '/app/auth_totp.php';
foreach (['APP_MAIL_CREDENTIAL','APP_REMOTE_CREDENTIAL','APP_TOTP_SECRET'] as $prefix) {
    define($prefix.'_KEY_ID','new');
    define($prefix.'_KEY_B64',base64_encode(random_bytes(32)));
    $old[$prefix] = random_bytes(32);
    putenv($prefix.'_OLD_KEYS_JSON='.json_encode(['old'=>base64_encode($old[$prefix])]));
}
function verify(bool $ok): void { if (!$ok) { throw new RuntimeException('assertion failed'); } }
function rejected(callable $fn): void { try { $fn(); } catch (RuntimeException $e) { return; } throw new RuntimeException('expected rejection'); }
function legacy(string $plain,string $aad,string $key): string {
    $nonce=random_bytes(24);
    return 'v1.old.'.mail_crypto_base64url_encode($nonce).'.'.mail_crypto_base64url_encode(sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($plain,$aad,$nonce,$key));
}
$values = ["  日本語😀é e\u{0301} !@#$%^&* ' \" \\ <>&\r\n\t  ",str_repeat('x',8192)];
foreach($values as $v) {
    $m=legacy($v,mail_crypto_aad(1,2),$old['APP_MAIL_CREDENTIAL']);
    verify(mail_crypto_decrypt(1,2,$m)===$v);
    verify(mail_crypto_decrypt(1,2,mail_crypto_encrypt(1,2,$v))===$v);
    $s=legacy($v,mail_crypto_smtp_aad(1,2),$old['APP_MAIL_CREDENTIAL']);
    verify(mail_crypto_decrypt_smtp(1,2,$s)===$v);
    verify(mail_crypto_decrypt_smtp(1,2,mail_crypto_encrypt_smtp(1,2,$v))===$v);
    rejected(fn()=>mail_crypto_decrypt_smtp(1,2,$m));
    rejected(fn()=>mail_crypto_decrypt(2,2,$m));
    rejected(fn()=>mail_crypto_decrypt(1,2,str_replace('v1.old.','v1.unknown.',$m)));
    $payload=['password'=>$v];
    $r=legacy(json_encode($payload,JSON_THROW_ON_ERROR),remote_crypto_aad(1,2),$old['APP_REMOTE_CREDENTIAL']);
    verify(remote_crypto_decrypt(1,2,$r)===$payload);
    verify(remote_crypto_decrypt(1,2,remote_crypto_encrypt(1,2,$payload))===$payload);
    rejected(fn()=>remote_crypto_decrypt(1,3,$r));
}
$t=random_bytes(20);
$e=legacy($t,auth_totp_crypto_aad(1),$old['APP_TOTP_SECRET']);
verify(auth_totp_decrypt_secret(1,$e)===$t);
verify(auth_totp_decrypt_secret(1,auth_totp_encrypt_secret(1,$t))===$t);
rejected(fn()=>auth_totp_decrypt_secret(2,$e));
$start=hrtime(true);
for($i=0;$i<1000;$i++){ $v=$values[0]; verify(mail_crypto_decrypt(1,2,mail_crypto_encrypt(1,2,$v))===$v); }
printf("1000 active mail roundtrips: %.3f ms; peak bytes: %d\n",(hrtime(true)-$start)/1e6,memory_get_peak_usage(true));
$start=hrtime(true);
for($i=0;$i<1000;$i++){verify(mail_crypto_decrypt(1,2,$m)===$values[1]);}
printf("1000 retired mail decrypts (8192 bytes): %.3f ms\n",(hrtime(true)-$start)/1e6);
putenv('APP_MAIL_CREDENTIAL_OLD_KEYS_JSON={broken');
rejected(fn()=>mail_crypto_decrypt(1,2,$m));
verify(mail_crypto_decrypt(1,2,mail_crypto_encrypt(1,2,'active'))==='active');
echo "PASS: mixed credential keys and exact roundtrips\n";
