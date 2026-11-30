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
from package_runtime_state import is_generated_runtime_file, check_empty_placeholder

ROOT = Path(__file__).resolve().parents[1]
FIXED_TIME = (1980, 1, 1, 0, 0, 0)
SEMVER = re.compile(r'[0-9]+\.[0-9]+\.[0-9]+')
PREVIEW_VERSION = re.compile(r'[0-9]+\.[0-9]+\.[0-9]+-dev\.[1-9][0-9]*')
FORBIDDEN_EXACT = {'config/local.php', '.env', 'rss.sql', 'rss.zip'}
FORBIDDEN_SUFFIXES = ('.sqlite', '.sqlite3', '.db', '.dump', '.bak', '.backup', '.log', '.pid', '.zip')
EXCLUDED_TOP = {'.git', 'dist', 'build', 'deliverables', '.idea', '.vscode'}


def fail(message: str) -> None:
    raise SystemExit('ERROR: ' + message)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_release(value: str, mode: str = 'final') -> str:
    pattern = PREVIEW_VERSION if mode == 'preview' else SEMVER
    if not pattern.fullmatch(value):
        fail('--release must match the explicitly selected package mode')
    return value


def read_version() -> tuple[str, str, str]:
    text = (ROOT / 'app/version.php').read_text(encoding='utf-8')
    values: dict[str, str] = {}
    for name in ('APP_VERSION', 'APP_VERSION_LABEL', 'APP_ASSET_REVISION'):
        match = re.search(rf"{name}\s*=\s*'([^']+)'", text)
        if not match:
            fail(f'app/version.php does not contain readable {name}')
        values[name] = match.group(1)
    return values['APP_VERSION'], values['APP_VERSION_LABEL'], values['APP_ASSET_REVISION']


def collect(release: str, mode: str = 'final') -> tuple[str, dict[str, bytes]]:
    validate_release(release, mode)
    version, label, asset_revision = read_version()
    if version != release:
        fail(f'complete package requires APP_VERSION={release}')
    if label != f'RSS Reader Modernization {release}':
        fail('complete package label does not match requested release')
    if asset_revision != release:
        fail('complete package requires APP_ASSET_REVISION to match requested release')

    artifact = f'rss-reader-modernization-{release}-complete'
    payload: dict[str, bytes] = {}
    for path in sorted(ROOT.rglob('*')):
        if not path.is_file() or path.is_symlink():
            continue
        rel = path.relative_to(ROOT).as_posix()
        posix = PurePosixPath(rel)
        lower = rel.lower()
        if posix.parts[0] in EXCLUDED_TOP:
            continue
        if rel in {'SOURCE_BUILD.txt', 'SOURCE_MANIFEST.sha256'}:
            continue
        if '__pycache__' in posix.parts or lower.endswith(('.pyc', '.pyo')):
            continue
        if is_generated_runtime_file(rel):
            continue
        check_empty_placeholder(rel, path.stat().st_size)
        if rel in FORBIDDEN_EXACT or lower.endswith(FORBIDDEN_SUFFIXES):
            fail(f'forbidden file in complete package: {rel}')
        if posix.is_absolute() or '..' in posix.parts or '\\' in rel:
            fail(f'unsafe path: {rel}')
        payload[rel] = path.read_bytes()

    generated = [rel for rel in payload if is_generated_runtime_file(rel)]
    if generated:
        fail('generated runtime files entered complete package: ' + ', '.join(generated[:5]))

    required = {
        '.github/workflows/ci.yml',
        '.github/workflows/release.yml',
        'tests/run.sh',
        'app/version.php',
        'database/schema.sql',
    }
    if not required <= set(payload):
        fail('complete package is missing current workflow/source/test files')

    build = '\n'.join([
        'package_type=complete-source',
        f'application_version={release}',
        f'application_label=RSS Reader Modernization {release}',
        f'application_asset_revision={release}',
        f'intended_release={release}',
        f'intended_tag=v{release}' if mode == 'final' else 'intended_tag=none',
        'package_status=FINAL' if mode == 'final' else 'package_status=PREVIEW',
        'publishable=yes' if mode == 'final' else 'publishable=no',
        'runtime_data=excluded',
        'manifest=SOURCE_MANIFEST.sha256',
        '',
    ]).encode('utf-8')
    payload['SOURCE_BUILD.txt'] = build
    manifest = '\n'.join(f'{sha256(data)}  {rel}' for rel, data in sorted(payload.items())) + '\n'
    payload['SOURCE_MANIFEST.sha256'] = manifest.encode('utf-8')
    return artifact, payload


def info(name: str) -> zipfile.ZipInfo:
    result = zipfile.ZipInfo(name, FIXED_TIME)
    result.compress_type = zipfile.ZIP_DEFLATED
    result.create_system = 3
    result.external_attr = (stat.S_IFREG | 0o644) << 16
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description='Build deterministic complete RSS Reader source package.')
    parser.add_argument('--release', required=True, help='Final X.Y.Z or explicit preview X.Y.Z-dev.N')
    parser.add_argument('--mode', choices=('final', 'preview'), default='final')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'dist')
    args = parser.parse_args()
    release = validate_release(args.release, args.mode)
    output = args.output_dir.resolve()
    output.mkdir(parents=True, exist_ok=True)
    artifact, payload = collect(release, args.mode)
    zip_path = output / f'{artifact}.zip'
    sidecar = output / f'{artifact}.zip.sha256'
    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for rel, data in sorted(payload.items()):
            archive.writestr(info(f'{artifact}/{rel}'), data)
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    sidecar.write_text(f'{digest}  {zip_path.name}\n', encoding='ascii', newline='\n')
    print(f'Created: {zip_path}')
    print(f'SHA-256: {digest}')
    print(f'Files: {len(payload)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
