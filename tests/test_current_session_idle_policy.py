"""Check actual PHP settings and DB mirror bounds with an isolated, private config."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PHP = """
require $argv[1] . '/common/common_conf.php';
function app_session_authenticated_at(): int {return 1000;}
require $argv[1] . '/auth_session_registry.php';
require $argv[1] . '/remember_token.php';
echo json_encode([SESSION_IDLE_TIMEOUT, SESSION_ABSOLUTE_TIMEOUT,
    AUTH_REMEMBER_2FA_TRUST_SECONDS, AUTH_STEP_UP_TIMEOUT, AUTH_2FA_PENDING_TIMEOUT,
    REMEMBER_TOKEN_TTL_SECONDS, auth_session_registry_expiry_timestamp(1100),
    auth_session_registry_expiry_timestamp(990 + SESSION_ABSOLUTE_TIMEOUT)], JSON_THROW_ON_ERROR);
"""
with tempfile.TemporaryDirectory(prefix='rr-session-config-') as temp:
    stage = Path(temp)
    (stage / 'app/common').mkdir(parents=True)
    (stage / 'config').mkdir()
    for name in ('common/common_conf.php', 'auth_session_registry.php', 'remember_token.php'):
        shutil.copyfile(ROOT / 'app' / name, stage / 'app' / name)
    for label, local, env, idle, absolute in (
        ('default', '', {}, 14400, 43200),
        ('private override', "'SESSION_IDLE_TIMEOUT'=>'7200'", {}, 7200, 43200),
        ('environment override', "'SESSION_IDLE_TIMEOUT'=>'7200'", {'SESSION_IDLE_TIMEOUT':'1800'}, 1800, 43200),
        ('shorter absolute cap', "'SESSION_ABSOLUTE_TIMEOUT'=>'10800'", {}, 10800, 10800),
    ):
        (stage / 'config/local.php').write_text('<?php return [' + local + '];', encoding='utf-8')
        # Respect the test PHP runner without inheriting deployment credentials or timeouts.
        e = {k:v for k,v in os.environ.items() if k in ('PATH','LD_LIBRARY_PATH','SYSTEMROOT','WINDIR','TEMP','TMPDIR')}
        e.update(APP_ENV='testing', APP_HASH_KEY=os.urandom(32).hex(), **env)
        result = subprocess.run(['php', '-r', PHP, str(stage / 'app')], env=e, check=True,
                                capture_output=True, text=True, timeout=10)
        expected = [idle, absolute, 86400, 300, 300, 2592000, min(1100+idle, 1000+absolute), 1000+absolute]
        if json.loads(result.stdout) != expected:
            raise RuntimeError('Incorrect timeout or registry expiry for ' + label)
        print('PASS: ' + label)
