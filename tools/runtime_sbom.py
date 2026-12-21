"""Deterministic dependency inventory from the actual Runtime ZIP payload.

Project-specific JSON SBOM, not a CycloneDX or SPDX conformance claim.
All paths are archive-relative; no secrets, local absolute paths or live data.
"""
import hashlib
import json

STATIC = (
    ('bootstrap', '5.3.8', ['MIT'], ['public/css/bootstrap-5.3.8.min.css', 'public/js/bootstrap.bundle-5.3.8.min.js'], ['licenses/bootstrap-MIT.txt'], 'https://github.com/twbs/bootstrap/tree/v5.3.8'),
    ('bootswatch', '5.3.8', ['MIT'], ['public/css/bootstrap-' + name + '-5.3.8.min.css' for name in ('yeti', 'minty', 'flatly', 'journal', 'sketchy', 'solar', 'slate')], ['licenses/bootswatch-MIT.txt'], 'https://github.com/thomaspark/bootswatch/tree/v5.3.8'),
    ('jquery', '3.7.1', ['MIT'], ['public/js/jquery-3.7.1.min.js'], ['licenses/jquery-MIT.txt'], 'https://github.com/jquery/jquery/tree/3.7.1'),
    ('@popperjs/core', '2.11.8', ['MIT'], ['public/js/bootstrap.bundle-5.3.8.min.js'], ['licenses/popper-MIT.txt'], 'https://github.com/twbs/bootstrap/blob/v5.3.8/package-lock.json'),
    ('@fortawesome/fontawesome-free', '6.7.2', ['CC-BY-4.0', 'OFL-1.1', 'MIT'], ['public/css/all.css'] + ['public/webfonts/fa-' + face + '.' + ext for face in ('brands-400', 'regular-400', 'solid-900', 'v4compatibility') for ext in ('ttf', 'woff2')], ['licenses/fontawesome-6.7.2-LICENSE.txt'], 'https://github.com/FortAwesome/Font-Awesome/tree/6.7.2'),
    ('hls.js', '1.7.3', ['Apache-2.0'], ['public/js/hls-1.7.3.min.js'], ['licenses/hls.js-1.7.3-Apache-2.0.txt'], 'https://github.com/video-dev/hls.js/releases/tag/v1.7.3'),
    ('phpmailer/phpmailer', '7.1.1', ['LGPL-2.1-only'], ['app/mail/vendor/phpmailer/phpmailer/VERSION'] + ['app/mail/vendor/phpmailer/phpmailer/src/' + name + '.php' for name in ('Exception', 'OAuthTokenProvider', 'PHPMailer', 'SMTP')], ['app/mail/vendor/phpmailer/phpmailer/LICENSE'], 'https://github.com/PHPMailer/PHPMailer/tree/v7.1.1'),
)
DATA = (
    ('SCOWL filtered English wordlist', '2020.12.07', ['upstream notices'], ['public/js/word-tiles-words-en.js'], ['licenses/word-tiles-scowl-Copyright.txt'], 'https://github.com/en-wl/wordlist/tree/rel-2020.12.07'),
    ('JMdict filtered Japanese readings', '2026-09-30', ['CC-BY-SA-4.0'], ['public/js/word-tiles-words-ja.js'], ['licenses/word-tiles-jmdict-NOTICE.txt', 'licenses/word-tiles-CC-BY-SA-4.0.txt', 'licenses/word-tiles-edrdg-licence.html', 'public/js/word-tiles-dictionary-ja-notice.txt'], 'https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project'),
    ('Common password digest corpus', '2026-11-30 snapshot', ['upstream notices'], ['app/data/common-passwords-8-11.sha256', 'app/data/common-passwords-12-plus.sha256'], ['app/data/common-passwords-NOTICE.txt'], 'https://github.com/danielmiessler/SecLists'),
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def inventory(version, paths, read):
    paths = set(paths)
    components = []
    def add(kind, name, ver, licenses, assets, notices, source, ref=None):
        required = set(assets) | set(notices)
        if not required <= paths or not assets or not notices:
            raise ValueError(f'Incomplete runtime dependency: {name}: {sorted(required - paths)}')
        row = {'kind': kind, 'name': name, 'version': ver, 'licenses': licenses,
               'source': source, 'files': [{'path': p, 'sha256': digest(read(p))} for p in sorted(required)],
               'license_files': sorted(notices)}
        if ref:
            row['source_reference'] = ref
        components.append(row)
    for item in STATIC:
        add('vendored', *item)
    for item in DATA:
        add('data', *item)
    if read('app/mail/vendor/phpmailer/phpmailer/VERSION').decode().strip() != '7.1.1':
        raise ValueError('PHPMailer source version mismatch')
    mail = 'composer.lock' in paths
    if mail:
        if not {'composer.json', 'vendor/autoload.php', 'vendor/composer/installed.json'} <= paths:
            raise ValueError('Incomplete Composer runtime')
        lock = json.loads(read('composer.lock'))
        installed = json.loads(read('vendor/composer/installed.json'))
        packages = {p['name']: p for p in lock['packages']}
        actual = {p['name']: p for p in installed['packages']}
        if set(packages) != set(actual) or lock.get('packages-dev'):
            raise ValueError('Installed Composer packages differ from production lock')
        for name, p in sorted(packages.items()):
            if actual[name]['version'] != p['version'] or actual[name].get('source', {}).get('reference') != p.get('source', {}).get('reference'):
                raise ValueError(f'Composer installed version/reference mismatch: {name}')
            root = 'vendor/' + name + '/'
            assets = sorted(x for x in paths if x.startswith(root))
            notices = [x for x in assets if '/' not in x[len(root):] and x[len(root):].lower().startswith(('license', 'licence', 'copying', 'copyright'))]
            # ImapEngine intentionally export-ignores license.md in its dist archive.
            # Include the actual upstream license from the locked source reference.
            if name == 'directorytree/imapengine' and p.get('source', {}).get('reference') == 'e052d71dfb463a0aa1b956eb165d17a49ee423e8':
                notices.append('licenses/composer/imapengine-1.25.12-MIT.txt')
            if not p.get('license'):
                raise ValueError(f'Missing declared Composer license: {name}')
            add('composer', name, p['version'], p['license'], assets, notices,
                p.get('source', {}).get('url', ''), p.get('source', {}).get('reference'))
    elif any(p.startswith('vendor/') for p in paths):
        raise ValueError('Unexpected Composer vendor without lock')
    return {'format': 'rss-reader-runtime-sbom-v1', 'application_version': version,
            'scope': 'shipped third-party software and reviewed external datasets; excludes PHP/OS/browser and external services',
            'composer_included': mail, 'components': components}


def encode_inventory(version, paths, read):
    return (json.dumps(inventory(version, paths, read), ensure_ascii=True, sort_keys=True, indent=2) + '\n').encode('utf-8')
