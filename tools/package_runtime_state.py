"""Private runtime data is never a source/package input.

Keep only known, empty directory placeholders. New runtime subdirectories
are denied by default. This policy is independent of .gitignore.
"""
from pathlib import PurePosixPath

RUNTIME_PLACEHOLDERS = frozenset({
    'var/.gitkeep',
    'var/cache/.gitkeep',
    'var/cache/feed/.gitkeep',
    'var/db-migration/.gitkeep',
    'var/log/.gitkeep',
    'var/m4f-evidence/.gitkeep',
    'var/remote-tmp/.gitkeep',
    'var/session/.gitkeep',
    'var/uploads/.gitkeep',
})


def is_generated_runtime_file(rel: str) -> bool:
    return (rel == 'var' or rel.startswith('var/')) and rel not in RUNTIME_PLACEHOLDERS


def check_empty_placeholder(rel: str, size: int) -> None:
    if rel in RUNTIME_PLACEHOLDERS and size != 0:
        raise ValueError(f'Non-empty runtime placeholder: {rel}')
