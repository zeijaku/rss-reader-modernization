<?php
declare(strict_types=1);

// Isolated handler test; no database, production accounts or live factors.
const AUTH_PASSWORD_MIN_LENGTH = 8;
const AUTH_PASSWORD_MAX_LENGTH = 72;
$GLOBALS['policy'] = ['enabled' => true];
$GLOBALS['sessionUser'] = 42;
$GLOBALS['grant'] = false;
$GLOBALS['calls'] = [];
$GLOBALS['passwordOk'] = true;
function auth_totp_status(int $userId): array {
    if ($GLOBALS['policy'] instanceof Throwable) { throw $GLOBALS['policy']; }
    return $GLOBALS['policy'];
}
function app_session_user_id(): ?int { return $GLOBALS['sessionUser']; }
function app_session_step_up_is_valid(): bool { return $GLOBALS['grant']; }
function api_string(array $input,string $key,string $default = ''): string { return is_string($input[$key] ?? null) ? $input[$key] : $default; }
function api_error(string $code,string $message,int $status): array { return ['status'=>$status,'body'=>['error'=>['code'=>$code]]]; }
function api_validation_error(string $message): array { return api_error('validation_error',$message,422); }
function api_success(array $data): array { return ['status'=>200,'body'=>['data'=>$data]]; }
function auth_email_is_valid(string $email): bool { return filter_var($email,FILTER_VALIDATE_EMAIL) !== false; }
function account_settings_current_password_is_valid(string $password): bool { return $password !== ''; }
function auth_password_is_valid_for_registration(string $password): bool { return strlen($password) >= 8; }
function account_settings_throttle_identity(int $userId): string { return (string)$userId; }
function login_throttle_status(string $id,string $ip,?int $now=null,bool $reserve=false): array { $GLOBALS['calls'][]='reserve'; return ['blocked'=>false]; }
function login_throttle_record_failure(string $id,string $ip): void { $GLOBALS['calls'][]='failure'; }
function login_throttle_record_success(string $id,string $ip): void { $GLOBALS['calls'][]='success'; }
function account_settings_change_email(int $userId,string $email,string $password): array {
    $GLOBALS['calls'][]='email';
    return $GLOBALS['passwordOk'] ? ['ok'=>true] : ['ok'=>false,'reason'=>'invalid_current_password'];
}
function account_settings_change_password(int $userId,string $password,string $new,string $confirmation): array {
    $GLOBALS['calls'][]='password';
    return $GLOBALS['passwordOk'] ? ['ok'=>true] : ['ok'=>false,'reason'=>'invalid_current_password'];
}
function persistent_login_clear_cookie(): void {}
require dirname(__DIR__).'/app/api/account.php';
function check(bool $condition,string $message): void {
    if (!$condition) { throw new RuntimeException('FAIL: '.$message); }
    echo 'PASS: '.$message.PHP_EOL;
}
$email = ['new_email'=>'fixture@example.invalid','current_password'=>'fixture-current'];
$password = ['new_password'=>'fixture-new-2026','new_password_confirmation'=>'fixture-new-2026','current_password'=>'fixture-current'];
foreach (['email'=>$email,'password'=>$password] as $kind=>$input) {
    $fn = 'api_account_'.$kind.'_update';
    $GLOBALS['policy']=['enabled'=>true];
    $GLOBALS['sessionUser']=42;
    $GLOBALS['grant']=false;
    $GLOBALS['calls']=[];
    $result=$fn(42,$input+['step_up'=>true,'user_id'=>99]);
    check($result['status']===403 && $result['body']['error']['code']==='step_up_required' && $GLOBALS['calls']===[], "$kind requires server-side MFA step-up before mutation");
    $GLOBALS['grant']=true;
    $GLOBALS['sessionUser']=99;
    check($fn(42,$input)['status']===403 && $GLOBALS['calls']===[], "$kind rejects another user's grant");
    $GLOBALS['sessionUser']=42;
    $GLOBALS['passwordOk']=false;
    check($fn(42,$input)['status']===403 && in_array('failure',$GLOBALS['calls'],true), "$kind still requires correct current password after step-up");
    $GLOBALS['passwordOk']=true;
    $GLOBALS['calls']=[];
    check($fn(42,$input)['status']===200 && in_array($kind,$GLOBALS['calls'],true), "$kind permits verified owner");
    $GLOBALS['grant']=false;
    $GLOBALS['policy']=['enabled'=>false];
    check($fn(42,$input)['status']===200, "$kind preserves non-MFA current-password flow");
    $GLOBALS['calls']=[];
    foreach ([[],new RuntimeException('synthetic private error')] as $policy) {
        $GLOBALS['policy']=$policy;
        check($fn(42,$input)['status']===503 && $GLOBALS['calls']===[], "$kind fails closed when MFA status unavailable");
    }
}
