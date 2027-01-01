#!/usr/bin/env python3
"""Clean-source fixture with synthetic private files; exercise real build and verify."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def run(*args, ok=True):
    result = subprocess.run([sys.executable, *map(str, args)], capture_output=True, text=True, timeout=120)
    if (result.returncode == 0) != ok:
        raise AssertionError(result.stdout[-2000:] + result.stderr[-2000:])
    return result.stdout + result.stderr


def digest(data):
    return hashlib.sha256(data).hexdigest()


with tempfile.TemporaryDirectory(prefix='rss-package-private-') as tmp:
    root = Path(tmp) / 'source'
    out = Path(tmp) / 'out'
    # Only copy the CI checkout, not any production environment.
    shutil.copytree(ROOT, root, ignore=shutil.ignore_patterns('.git', 'dist', 'build', 'deliverables', '__pycache__', '*.pyc'))
    version = subprocess.check_output(['php', '-r', 'require $argv[1]; echo APP_VERSION;', str(root / 'app/version.php')], text=True)
    fake = ['var/uploads/private.txt', 'var/remote-tmp/private.bin',
            'var/security/api-throttle/123.json', 'var/new-runtime/private.json',
            'var/new-runtime/.gitkeep', 'var/private.txt',
            'var/cache/traffic/hiroden-static.bin', 'var/cache/traffic/hiroden-trip_updates.state',
            'var/cache/traffic/hiroden-alerts.lock', 'var/cache/traffic/.traffic-partial',
            'var/cache/traffic/.gitkeep', 'var/cache/jma/retry.json', 'var/cache/jma/refresh.lock',
            'var/cache/jma/feed-eqvol.cache', 'var/cache/jma/history-'+'a'*64+'.json', 'var/cache/jma/region-catalog.json']
    for rel in fake:
        dest = root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text('SYNTHETIC_PRIVATE_MARKER', encoding='utf-8')
    # D18-D: all shipped Traffic implementation modules must survive packaging.
    traffic_runtime = sorted(p.relative_to(root).as_posix() for p in (root / 'app').glob('traffic*.php'))
    assert 'app/traffic.php' in traffic_runtime and 'app/traffic_cache.php' in traffic_runtime
    traffic_runtime += ['app/api/traffic.php', 'public/js/utility-widgets.js', 'public/css/utility-widgets.css']
    traffic_tests = ['tests/fixtures/traffic_sample_20261204.php', 'tests/test_current_traffic_real_sample.php',
                     'tests/test_current_traffic_http.py', 'tests/traffic_http_router.php',
                     'tests/test_current_traffic_load.php', 'tests/test_current_traffic_concurrency.py']
    disaster_runtime = sorted(p.relative_to(root).as_posix() for p in (root/'app').glob('disaster*.php'))
    disaster_runtime += ['app/jma_xml.php','app/jma_xml_cache.php','app/api/disaster.php','app/data/disaster_jma_regions.json','app/data/disaster_jma_seismic_regions.json','app/data/disaster_jma_prefectures.json','public/js/disaster-status.js','public/js/disaster-widget.js']
    disaster_tests = ['tests/test_current_disaster_http.py','tests/fixtures/disaster_http_seed.php','tests/test_current_disaster_voice.php']
    # Voice assets and integration entry points must survive both package modes.
    voice_runtime = ['public/css/voice-registration.css', 'public/settings.php', 'app/view/voice_registration.php',
                     'public/css/voice-assistant.css', 'public/index.php', 'public/.htaccess',
                     'app/view/widget_openai_card.php', 'public/js/dashboard-tab-swipe.js',
                     'public/js/disaster-status.js', 'public/js/openai-widget.js', 'public/js/utility-widgets.js']
    voice_runtime += ['public/js/voice-' + name + '.js' for name in
                      ('assistant', 'audio', 'dashboard', 'disaster', 'engine', 'input',
                       'standby', 'wake-worker', 'wake-worklet', 'registration', 'registration-worker',
                       'parser', 'router', 'settings', 'synthesis', 'traffic', 'weather', 'widgets')]
    voice_tests = ['tests/test_current_voice_' + name + '_runtime.js' for name in
                   ('audio', 'dashboard', 'disaster', 'engine', 'input', 'parser',
                    'router', 'settings', 'synthesis', 'traffic', 'weather', 'widgets')]
    voice_tests += ['tests/test_current_voice_assistant_browser.js', 'tests/voice_registration_cases.js']
    for kind in ('runtime', 'complete'):
        complete = kind == 'complete'
        builder = root / 'tools' / ('build_complete_package.py' if complete else 'build_release_package.py')
        verifier = root / 'tools' / ('verify_complete_package.py' if complete else 'verify_release_package.py')
        build_args = [builder, '--release', version, '--output-dir', out]
        if not complete:
            build_args += ['--mode', 'final']
        run(*build_args)
        name = f'rss-reader-modernization-{version}' + ('-complete' if complete else '')
        archive_path = out / (name + '.zip')
        sidecar = out / (name + '.zip.sha256')
        run(verifier, '--release', version, archive_path, sidecar)
        with zipfile.ZipFile(archive_path) as z:
            payload = {p: z.read(p) for p in z.namelist()}
        assert all(name + '/' + p not in payload for p in fake)
        assert name + '/var/uploads/.gitkeep' in payload and name + '/var/remote-tmp/.gitkeep' in payload
        print(f'PASS: {kind} builder excludes synthetic private uploads/temp/unknown state and retains empty placeholders')
        assert all(payload[name + '/' + p] == (root / p).read_bytes() for p in traffic_runtime)
        assert not any(p.startswith(name + '/var/cache/traffic/') for p in payload)
        if complete:
            assert all(payload[name + '/' + p] == (root / p).read_bytes() for p in traffic_tests)
        else:
            assert all(name + '/' + p not in payload for p in traffic_tests)
        print(f'PASS: {kind} Traffic runtime modules intact; test scope and cache exclusion correct')
        assert all(payload[name+'/'+p]==(root/p).read_bytes() for p in disaster_runtime)
        assert not any(p.startswith(name+'/var/cache/jma/') for p in payload)
        assert all((name+'/'+p in payload)==complete for p in disaster_tests)
        print(f'PASS: {kind} Disaster modules and catalogs intact; private history and JMA cache excluded')
        assert all(payload[name+'/'+p] == (root/p).read_bytes() for p in voice_runtime)
        assert all((name+'/'+p in payload) == complete for p in voice_tests)
        if complete:
            assert all(payload[name+'/'+p] == (root/p).read_bytes() for p in voice_tests)
        print(f'PASS: {kind} Voice assets and entry points intact; voice test scope correct')
        if not complete:
            inv = json.loads(payload[name + '/RUNTIME_SBOM.json'])
            assert inv['composer_included'] is False
            assert len(inv['components']) == 10
        # Simulate an archive with a perfectly recomputed manifest and sidecar;
        # verifier must reject private state on policy, not only integrity.
        manifest_name = name + ('/SOURCE_MANIFEST.sha256' if complete else '/RELEASE_MANIFEST.sha256')
        for injected in ('var/uploads/private.txt', 'var/cache/traffic/hiroden-static.bin', 'var/cache/jma/history-'+'a'*64+'.json'):
            modified = dict(payload)
            modified[name + '/' + injected] = b'SYNTHETIC_PRIVATE_MARKER'
            modified[manifest_name] = ('\n'.join(digest(v) + '  ' + p[len(name)+1:] for p,v in sorted(modified.items()) if p != manifest_name) + '\n').encode()
            with zipfile.ZipFile(archive_path, 'w', zipfile.ZIP_DEFLATED) as z:
                for p, v in modified.items():
                    z.writestr(p, v)
            sidecar.write_text(digest(archive_path.read_bytes()) + '  ' + archive_path.name + '\n', encoding='ascii')
            log = run(verifier, '--release', version, archive_path, sidecar, ok=False)
            assert 'excludes generated runtime' in log, log[-1000:]
            print(f'PASS: {kind} verifier rejects {injected} even with valid recomputed hashes')
    # Exercise both non-publishable preview builders in this disposable source.
    # Derive a test-only next minor so this contract stays current-following.
    # Never modify the real checkout or publish the resulting packages.
    major, minor, _ = map(int, version.split('.'))
    release = f'{major}.{minor + 1}.0'
    preview = release + '-dev.1'
    version_file = root / 'app/version.php'
    notes_file = root / 'RELEASE_NOTES.md'
    original_version = version_file.read_text(encoding='utf-8')
    original_notes = notes_file.read_text(encoding='utf-8')
    try:
        staged = original_version
        for constant, old, new in (
            ('APP_VERSION', version, preview),
            ('APP_VERSION_LABEL', 'RSS Reader Modernization ' + version,
             'RSS Reader Modernization ' + preview),
            ('APP_ASSET_REVISION', version, preview),
        ):
            before = f"const {constant} = '{old}';"
            assert staged.count(before) == 1, constant
            staged = staged.replace(before, f"const {constant} = '{new}';")
        version_file.write_text(staged, encoding='utf-8')
        notes_file.write_text(f'# RSS Reader Modernization {preview}\n\n正式Releaseではありません。\n'
                              'Verification limits: isolated package fixture only.\n', encoding='utf-8')
        for kind, target, stem in (
            ('runtime', release, f'rss-reader-modernization-{release}-preview'),
            ('complete', preview, f'rss-reader-modernization-{preview}-complete'),
        ):
            complete = kind == 'complete'
            builder = root/'tools'/('build_complete_package.py' if complete else 'build_release_package.py')
            verifier = root/'tools'/('verify_complete_package.py' if complete else 'verify_release_package.py')
            run(builder, '--release', target, '--mode', 'preview', '--output-dir', out)
            archive_path = out/(stem + '.zip')
            verify_args = [verifier, '--release', target]
            if complete:
                verify_args += ['--mode', 'preview']
            run(*verify_args, archive_path, out/(stem + '.zip.sha256'))
            with zipfile.ZipFile(archive_path) as z:
                payload = {p: z.read(p) for p in z.namelist()}
            assert all(payload[stem+'/'+p] == (root/p).read_bytes() for p in voice_runtime)
            assert all((stem+'/'+p in payload) == complete for p in voice_tests)
            assert all(stem+'/'+p not in payload for p in fake)
            assert payload[stem+'/app/version.php'] == staged.encode('utf-8')
            print(f'PASS: {kind} non-publishable preview version, Voice assets and private-state exclusion')
    finally:
        version_file.write_text(original_version, encoding='utf-8')
        notes_file.write_text(original_notes, encoding='utf-8')
    # A known placeholder containing real data must never be shipped.
    (root / 'var/uploads/.gitkeep').write_text('SYNTHETIC_PRIVATE_MARKER')
    log = run(root/'tools/build_release_package.py', '--release', version, '--mode', 'final', '--output-dir', out, ok=False)
    assert 'Non-empty runtime placeholder' in log
    print('PASS: non-empty known runtime placeholder fails closed')
