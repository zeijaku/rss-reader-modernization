#!/usr/bin/env python3
"""Synthetic multi-process admission checks, no accounts or live credentials."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import tempfile
import shutil

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = r'''
define('INI_HASH_KEY', str_repeat('c', 64));
define('LOGIN_RATE_MAX_PAIR', 3);
define('LOGIN_RATE_MAX_IP', 6);
define('LOGIN_RATE_WINDOW', 300);
define('LOGIN_RATE_BLOCK_SECONDS', 120);
define('AUTH_2FA_RATE_MAX_PAIR', 3);
define('AUTH_2FA_RATE_MAX_IP', 6);
define('AUTH_2FA_RATE_WINDOW', 300);
define('AUTH_2FA_RATE_BLOCK_SECONDS', 120);
require $argv[1];
$kind = $argv[2];
$i = (int)$argv[3];
$ip = '192.0.2.193';
$key = $kind === 'unique' ? str_pad((string)$i, 64, 'a') : str_repeat('b',64);
if ($kind === 'factor') {
    $result = auth_2fa_throttle_status(123, $ip, 1000, true);
} elseif ($kind === 'success') {
    login_throttle_record_success($key, $ip);
    $result = login_throttle_status($key, $ip, 1001, true);
} else {
    $result = login_throttle_status($key, $ip, 1000, true);
}
echo $result['blocked'] ? '0' : '1';
'''
with tempfile.TemporaryDirectory(prefix='rss-auth-admission-') as tmp:
    root = Path(tmp)
    (root / 'app').mkdir()
    limiter = root / 'app/login_throttle.php'
    shutil.copy2(ROOT / 'app/login_throttle.php', limiter)
    store = root / 'var/security/login-throttle'
    def worker(kind, i):
        r = subprocess.run(['php', '-r', SCRIPT, str(limiter), kind, str(i)],
                           capture_output=True, text=True, timeout=15, check=True)
        return int(r.stdout)
    for kind, expected in [('same', 3), ('unique', 6), ('factor', 3)]:
        shutil.rmtree(store, ignore_errors=True)
        with ThreadPoolExecutor(max_workers=12) as pool:
            admitted = sum(pool.map(lambda i: worker(kind, i), range(24)))
        assert admitted == expected, f'{kind}: admitted {admitted} instead of {expected}'
        print(f'PASS: {kind} concurrent admission permits exactly {expected}/24 attempts')
    shutil.rmtree(store, ignore_errors=True)
    assert worker('same', 0) == 1
    assert worker('same', 0) == 1
    assert worker('same', 0) == 1
    assert worker('success', 0) == 1
    assert worker('same', 0) == 1
    assert worker('same', 0) == 1
    assert worker('success', 0) == 0
    print('PASS: successful authentication resets pair but cannot reset IP admission')
    # Every state is keyed; damage all fixture state files and verify fail-closed.
    for path in store.glob('*.json'):
        path.write_text('broken')
    bad = subprocess.run(['php','-r',SCRIPT,str(limiter),'same','0'],capture_output=True,text=True,timeout=15)
    assert bad.returncode != 0
    print('PASS: damaged throttle state does not permit credential verification')
