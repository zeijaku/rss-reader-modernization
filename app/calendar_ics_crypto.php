<?php
declare(strict_types=1);
require_once __DIR__ . '/crypto_keyring.php';

function calendar_ics_crypto_config(string $name,string $default=''): string
{
    return function_exists('app_env') ? (string)app_env($name,$default) : (string)(getenv($name) ?: $default);
}
function calendar_ics_crypto_mode(): string
{
    $mode=calendar_ics_crypto_config('APP_ICS_URL_CRYPTO_MODE','legacy');
    if (!in_array($mode,['legacy','migrate','enforce'],true)) { throw new RuntimeException('ICS crypto configuration invalid.'); }
    return $mode;
}
function calendar_ics_crypto_key_id(): string
{
    $id=calendar_ics_crypto_config('APP_ICS_URL_KEY_ID','primary');
    if (!preg_match('/\A[A-Za-z0-9_-]{1,32}\z/D',$id)) { throw new RuntimeException('ICS crypto configuration invalid.'); }
    return $id;
}
function calendar_ics_crypto_decode_key(string $encoded): string
{
    $key=base64_decode(trim($encoded),true);
    if (!function_exists('sodium_crypto_aead_xchacha20poly1305_ietf_encrypt') || !is_string($key) || strlen($key)!==32) {
        throw new RuntimeException('ICS crypto key unavailable.');
    }
    return $key;
}
function calendar_ics_crypto_b64(string $v): string { return rtrim(strtr(base64_encode($v),'+/','-_'),'='); }
function calendar_ics_crypto_unb64(string $v): string
{
    $out=base64_decode(strtr($v,'-_','+/').str_repeat('=',(4-strlen($v)%4)%4),true);
    if (!is_string($out) || calendar_ics_crypto_b64($out)!==$v) { throw new RuntimeException('ICS envelope invalid.'); }
    return $out;
}
function calendar_ics_crypto_aad(int $owner,int $id): string
{
    if ($owner<=0 || $id<=0) { throw new RuntimeException('ICS context invalid.'); }
    return "rss-reader:ics-url:$owner:$id:v1";
}
function calendar_ics_crypto_encrypt(int $owner,int $id,string $url): string
{
    if (calendar_ics_validate_url($url)!==$url) { throw new RuntimeException('ICS URL invalid.'); }
    $key=calendar_ics_crypto_decode_key(calendar_ics_crypto_config('APP_ICS_URL_KEY_B64'));
    try {
        $nonce=random_bytes(24);
        $cipher=sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($url,calendar_ics_crypto_aad($owner,$id),$nonce,$key);
        return 'v1.'.calendar_ics_crypto_key_id().'.'.calendar_ics_crypto_b64($nonce).'.'.calendar_ics_crypto_b64($cipher);
    } finally { sodium_memzero($key); }
}
function calendar_ics_crypto_decrypt(int $owner,int $id,string $stored): string
{
    $parts=explode('.',$stored);
    if (count($parts)!==4 || $parts[0]!=='v1' || strlen($stored)>3000) { throw new RuntimeException('ICS envelope invalid.'); }
    $nonce=calendar_ics_crypto_unb64($parts[2]);
    $cipher=calendar_ics_crypto_unb64($parts[3]);
    if (strlen($nonce)!==24 || strlen($cipher)<16) { throw new RuntimeException('ICS envelope invalid.'); }
    $key=app_crypto_read_key(calendar_ics_crypto_key_id(),calendar_ics_crypto_config('APP_ICS_URL_KEY_B64'),'APP_ICS_URL_OLD_KEYS_JSON',$parts[1],'calendar_ics_crypto_decode_key');
    try {
        $url=sodium_crypto_aead_xchacha20poly1305_ietf_decrypt($cipher,calendar_ics_crypto_aad($owner,$id),$nonce,$key);
        if (!is_string($url) || calendar_ics_validate_url($url)!==$url) { throw new RuntimeException('ICS envelope invalid.'); }
        return $url;
    } finally { sodium_memzero($key); }
}
function calendar_ics_crypto_read(int $owner,int $id,string $stored): string
{
    if (str_starts_with($stored,'v1.')) { return calendar_ics_crypto_decrypt($owner,$id,$stored); }
    if (calendar_ics_crypto_mode()==='enforce' || calendar_ics_validate_url($stored)!==$stored) {
        throw new RuntimeException('ICS URL protection required.');
    }
    return $stored;
}
function calendar_ics_crypto_write(int $owner,int $id,string $url): string
{
    return calendar_ics_crypto_mode()==='legacy' ? $url : calendar_ics_crypto_encrypt($owner,$id,$url);
}
