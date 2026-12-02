<?php
declare(strict_types=1);
// Focused unit test for both mutation handlers, independent of DB and live sessions.
$GLOBALS['calls']=[];
$GLOBALS['blocked']=false;
$GLOBALS['valid']=true;
$GLOBALS['throws']=false;
function api_string(array $input,string $key,string $default=''): string { return is_string($input[$key]??null)?$input[$key]:$default; }
function api_positive_int(array $input,string $key): ?int { $x=$input[$key]??null; return is_scalar($x)&&preg_match('/\A[1-9][0-9]*\z/D',(string)$x)?(int)$x:null; }
function api_error(string $code,string $message,int $status): array { return ['status'=>$status,'body'=>['error'=>['code'=>$code]]]; }
function api_validation_error(string $message): array { return api_error('validation_error',$message,422); }
function api_success(array $data): array { return ['status'=>200,'body'=>['data'=>$data]]; }
function account_settings_current_password_is_valid(string $p): bool { return $p!==''; }
function api_account_settings_rate_status(int $id): array { $GLOBALS['calls'][]='reserve';return ['blocked'=>$GLOBALS['blocked']]; }
function auth_step_up_verify_password(int $id,string $password): bool { $GLOBALS['calls'][]='verify'; if($GLOBALS['throws'])throw new RuntimeException('fixture');return $GLOBALS['valid']; }
function api_account_settings_record_failure(int $id): void { $GLOBALS['calls'][]='failure'; }
function api_account_settings_record_success(int $id): void { $GLOBALS['calls'][]='success'; }
function auth_session_registry_revoke_one(int $id,int $session): array { $GLOBALS['calls'][]='revoke';return $id===42&&$session===7?['ok'=>true]:['ok'=>false,'reason'=>'not_found']; }
function auth_session_registry_revoke_others(int $id): int { $GLOBALS['calls'][]='revoke'; return 1; }
function auth_audit_log_record(...$args): bool { return true; }
require dirname(__DIR__).'/app/api/account_session.php';
function check(bool $ok,string $message): void { if(!$ok)throw new RuntimeException('FAIL: '.$message);echo 'PASS: '.$message.PHP_EOL; }
foreach(['account.session.revoke','account.session.revoke_others'] as $action){
    $input=['session_id'=>'7','user_id'=>99];
    $GLOBALS['calls']=[];
    check(api_account_session_dispatch($action,42,$input)['status']===403 && $GLOBALS['calls']===[], "$action missing password cannot revoke");
    $input['current_password']='fixture';
    $GLOBALS['blocked']=true;
    check(api_account_session_dispatch($action,42,$input)['status']===429 && !in_array('verify',$GLOBALS['calls'],true), "$action throttled before password verify");
    $GLOBALS['blocked']=false;$GLOBALS['valid']=false;$GLOBALS['calls']=[];
    check(api_account_session_dispatch($action,42,$input)['status']===403 && $GLOBALS['calls']===['reserve','verify','failure'], "$action wrong password cannot revoke");
    $GLOBALS['valid']=true;$GLOBALS['throws']=true;$GLOBALS['calls']=[];
    check(api_account_session_dispatch($action,42,$input)['status']===503 && !in_array('revoke',$GLOBALS['calls'],true), "$action authentication failure fails closed");
    $GLOBALS['throws']=false;$GLOBALS['calls']=[];
    check(api_account_session_dispatch($action,42,$input)['status']===200 && $GLOBALS['calls']===['reserve','verify','success','revoke'], "$action fresh factor authorizes owner-scoped service");
}
check(api_account_session_revoke(42,['session_id'=>'7junk','current_password'=>'fixture'])['status']===422,'malformed session identifier rejected');
check(api_account_session_revoke(42,['session_id'=>'8','current_password'=>'fixture'])['status']===404,'correct password cannot revoke foreign session');
