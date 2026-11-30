#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import zipfile

sys.dont_write_bytecode = True
from runtime_sbom import encode_inventory

ROOT = Path(__file__).resolve().parents[1]
FIXED_TIME = (1980, 1, 1, 0, 0, 0)
SEMVER = re.compile(r'[0-9]+\.[0-9]+\.[0-9]+')

ROOT_FILES = (
    '.htaccess',
    'README.md',
    'CHANGELOG.md',
    'CONTRIBUTING.md',
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'RELEASE_NOTES.md',
    'SECURITY.md',
)
DIRECTORIES = ('app', 'public', 'config', 'database', 'licenses', 'tools', 'var')
DOC_FILES = (
    'docs/installation.md',
    'docs/update.md',
    'docs/update-history.md',
    'docs/configuration.md',
    'docs/backup-and-restore.md',
    'docs/rollback.md',
    'docs/deployment-checklist.md',
    'docs/security.md',
    'docs/dependencies.md',
    'docs/release-package.md',
    'docs/tag-and-github-release.md',
    'docs/versioning.md',
)
FORBIDDEN_EXACT = {'config/local.php', '.env', 'rss.sql', 'rss.zip'}
FORBIDDEN_SUFFIXES = (
    '.sqlite', '.sqlite3', '.db', '.dump', '.bak', '.backup', '.log', '.pid', '.zip'
)
RUNTIME_DIRS = (
    'var/session',
    'var/log',
    'var/cache',
    'var/db-migration',
    'var/security/login-throttle',
    'var/security/api-throttle',
    'var/m4f-evidence',
)


def fail(message: str) -> None:
    raise SystemExit('ERROR: ' + message)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_release(release: str) -> str:
    if not SEMVER.fullmatch(release):
        fail('--release must be a final semantic version such as X.Y.Z')
    return release


def read_version() -> tuple[str, str, str]:
    text = (ROOT / 'app/version.php').read_text(encoding='utf-8')
    values: dict[str, str] = {}
    for name in ('APP_VERSION', 'APP_VERSION_LABEL', 'APP_ASSET_REVISION'):
        match = re.search(rf"{name}\s*=\s*'([^']+)'", text)
        if not match:
            fail(f'app/version.php does not contain readable {name}')
        values[name] = match.group(1)
    return values['APP_VERSION'], values['APP_VERSION_LABEL'], values['APP_ASSET_REVISION']


def validate_mode(
    mode: str,
    release: str,
    version: str,
    label: str,
    asset_revision: str,
) -> tuple[str, str, str]:
    if mode == 'preview':
        if not re.fullmatch(re.escape(release) + r'-dev\.[1-9][0-9]*', version):
            fail(f'preview mode requires APP_VERSION such as {release}-dev.1')
        if label != f'RSS Reader Modernization {version}':
            fail('preview mode label does not match APP_VERSION')
        return 'PREVIEW', 'no', f'rss-reader-modernization-{release}-preview'

    if mode == 'rc':
        if not re.fullmatch(re.escape(release) + r'-rc[1-9][0-9]*', version):
            fail(f'rc mode requires APP_VERSION such as {release}-rc1')
        if label != f'RSS Reader Modernization {version.upper()}':
            fail('rc mode label does not match APP_VERSION')
        return 'RELEASE_CANDIDATE', 'no', f'rss-reader-modernization-{version}'

    if mode == 'final':
        if version != release:
            fail(f'final mode requires APP_VERSION={release}')
        if label != f'RSS Reader Modernization {release}':
            fail('final mode label does not match the requested release')
        if asset_revision != release:
            fail('final mode requires APP_ASSET_REVISION to equal the requested release')
        return 'FINAL', 'yes', f'rss-reader-modernization-{release}'

    fail('unsupported mode')


def is_generated_runtime_file(rel: str) -> bool:
    posix = PurePosixPath(rel)
    return any(
        rel.startswith(runtime + '/') and posix.name != '.gitkeep'
        for runtime in RUNTIME_DIRS
    )


def collect_source_files(mail_dependencies_dir: Path | None = None) -> dict[str, Path]:
    files: dict[str, Path] = {}
    for rel in ROOT_FILES + DOC_FILES:
        path = ROOT / rel
        if not path.is_file():
            fail(f'required release file is missing: {rel}')
        files[rel] = path

    for dirname in DIRECTORIES:
        base = ROOT / dirname
        if not base.is_dir():
            fail(f'required release directory is missing: {dirname}')
        for path in sorted(base.rglob('*')):
            if not path.is_file():
                continue
            rel = path.relative_to(ROOT).as_posix()
            if path.is_symlink():
                fail(f'symlink is not allowed in release package: {rel}')
            if is_generated_runtime_file(rel):
                continue
            files[rel] = path

    if mail_dependencies_dir is not None:
        mail_root = mail_dependencies_dir.resolve()
        if not mail_root.is_dir():
            fail('Composer Mail dependency directory does not exist')
        for required in ('composer.json', 'composer.lock', 'vendor/autoload.php',
                         'vendor/directorytree/imapengine/composer.json'):
            if not (mail_root / required).is_file():
                fail(f'Mail dependency tree is incomplete: {required}')
        for path in sorted(mail_root.rglob('*')):
            if path.is_symlink():
                fail('symlink in Mail dependency tree is not allowed')
            if not path.is_file():
                continue
            rel = path.relative_to(mail_root).as_posix()
            if rel in ('composer.json', 'composer.lock') or rel.startswith('vendor/'):
                if rel in files:
                    fail(f'duplicate release dependency path: {rel}')
                files[rel] = path

    docs = ROOT / 'docs'
    if not docs.is_dir():
        fail('required release directory is missing: docs')
    for path in sorted(docs.rglob('*')):
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT).as_posix()
        if path.name.startswith('package-manifest') and path.suffix == '.txt':
            continue
        if path.is_symlink():
            fail(f'symlink is not allowed in release package: {rel}')
        files[rel] = path

    for rel in sorted(files):
        posix = PurePosixPath(rel)
        lower = rel.lower()
        if posix.is_absolute() or '..' in posix.parts or '\\' in rel:
            fail(f'unsafe release path: {rel}')
        if rel in FORBIDDEN_EXACT:
            fail(f'private or legacy file is not allowed: {rel}')
        if lower.endswith(FORBIDDEN_SUFFIXES):
            fail(f'forbidden file extension in release package: {rel}')
        if '__pycache__' in posix.parts or lower.endswith(('.pyc', '.pyo')):
            fail(f'Python cache file is not allowed: {rel}')

    generated = [rel for rel in files if is_generated_runtime_file(rel)]
    if generated:
        fail('generated runtime files entered release payload: ' + ', '.join(generated[:5]))

    return dict(sorted(files.items()))


def zip_info(name: str) -> zipfile.ZipInfo:
    info = zipfile.ZipInfo(name, FIXED_TIME)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.create_system = 3
    info.external_attr = (stat.S_IFREG | 0o644) << 16
    return info


def build(mode: str, release: str, output_dir: Path, mail_dependencies_dir: Path | None = None) -> tuple[Path, Path]:
    release = validate_release(release)
    version, label, asset_revision = read_version()
    status, publishable, artifact_stem = validate_mode(
        mode, release, version, label, asset_revision
    )
    intended_tag = f'v{release}'
    source_files = collect_source_files(mail_dependencies_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    zip_path = output_dir / f'{artifact_stem}.zip'
    sidecar_path = output_dir / f'{artifact_stem}.zip.sha256'
    top = artifact_stem

    build_text = '\n'.join([
        f'package_status={status}',
        f'application_version={version}',
        f'application_label={label}',
        f'application_asset_revision={asset_revision}',
        f'intended_release={release}',
        f'intended_tag={intended_tag}',
        f'publishable={publishable}',
        'validation_scope=automated-regression-and-package',
        'manual_evidence=not-recorded-in-distribution',
        'runtime_data=excluded',
        'mail_dependencies=' + ('composer-pinned' if mail_dependencies_dir else 'absent'),
        'manifest=RELEASE_MANIFEST.sha256',
        '',
    ]).encode('utf-8')

    payload: dict[str, bytes] = {
        rel: path.read_bytes() for rel, path in source_files.items()
    }
    payload['RELEASE_BUILD.txt'] = build_text
    payload['RUNTIME_SBOM.json'] = encode_inventory(version, payload, payload.__getitem__)
    manifest_lines = [
        f'{sha256_bytes(data)}  {rel}' for rel, data in sorted(payload.items())
    ]
    payload['RELEASE_MANIFEST.sha256'] = ('\n'.join(manifest_lines) + '\n').encode('utf-8')

    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for rel, data in sorted(payload.items()):
            archive.writestr(zip_info(f'{top}/{rel}'), data)

    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    sidecar_path.write_text(f'{digest}  {zip_path.name}\n', encoding='ascii', newline='\n')
    print(f'Created: {zip_path}')
    print(f'SHA-256: {digest}')
    print(f'Files: {len(payload)}')
    print(f'Status: {status}')
    return zip_path, sidecar_path


def main() -> int:
    parser = argparse.ArgumentParser(description='Build deterministic RSS Reader release package.')
    parser.add_argument('--release', required=True, help='Intended final version, for example X.Y.Z')
    parser.add_argument('--mode', choices=('preview', 'rc', 'final'), default='preview')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'dist')
    parser.add_argument('--mail-dependencies-dir', type=Path,
                        help='Composer output directory containing composer.json/lock and vendor/')
    args = parser.parse_args()
    build(args.mode, args.release, args.output_dir.resolve(), args.mail_dependencies_dir)
    return 0


if __name__ == '__main__':
    sys.exit(main())
