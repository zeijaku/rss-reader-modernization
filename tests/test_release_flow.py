#!/usr/bin/env python3
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
checks: list[bool] = []


def check(condition: bool, message: str) -> None:
    checks.append(bool(condition))
    print(('PASS' if condition else 'FAIL') + ': ' + message)


def text(path: str) -> str:
    return (ROOT / path).read_text(encoding='utf-8')


workflow = text('.github/workflows/release.yml')
tool_paths = [
    'tools/build_release_package.py',
    'tools/verify_release_package.py',
    'tools/build_complete_package.py',
    'tools/verify_complete_package.py',
    'tools/check_release_ready.py',
]

check('workflow_dispatch:' in workflow, 'Release workflow keeps manual dispatch support')
check('version:' in workflow and 'required: true' in workflow, 'Manual Release requires explicit version input')
check('\n  push:' in workflow, 'Release workflow has browser-only request-file fallback')
check("- '.github/release-request.txt'" in workflow, 'Browser fallback watches only the release request file')
check('RELEASE_REQUEST_FILE: .github/release-request.txt' in workflow, 'Release workflow reads the browser request file')
check('if [ "${GITHUB_EVENT_NAME}" = \'push\' ]; then' in workflow, 'Release context distinguishes request-file pushes from manual dispatch')
check("tr -d '[:space:]' < \"${RELEASE_REQUEST_FILE}\"" in workflow, 'Browser request version is read from the request file')
check('GITHUB_REF_NAME' in workflow and "'main'" in workflow, 'Release workflow requires main as source ref')
check('main moved after this Release run started' in workflow, 'Release workflow checks main SHA before long verification')
check('main moved during Release verification' in workflow, 'Release workflow rechecks main SHA before publication')
check('Require successful main CI for exact release commit' in workflow
      and '-f event=push -f head_sha=' in workflow
      and 'all seven core jobs succeeded' in workflow
      and "release blocked." in workflow,
      'Release requires the exact main push CI and all seven core jobs, fails closed')
check(workflow.find('Require successful main CI for exact release commit') < workflow.find('Build and verify release packages'),
      'Main CI gate precedes final build and publication')
check('git ls-remote --exit-code --tags origin' in workflow, 'Release workflow checks existing tag before publication')
check('already exists on a different commit. Refusing to overwrite it.' in workflow, 'Release workflow refuses tag overwrite')
check('gh release view "${TAG}"' in workflow, 'Release workflow checks existing GitHub Release')
check('leaving it unchanged.' in workflow, 'Existing GitHub Release is left unchanged')
check('git tag -f' not in workflow and 'git push --force' not in workflow and 'git push -f' not in workflow, 'Release workflow contains no force tag/ref update')
check('tools/check_release_ready.py --release "${RELEASE_VERSION}"' in workflow, 'Release workflow validates release-ready source against resolved version')

version_runner = re.compile(r'\b(?:bash|sh)\s+tests/run-v\d', flags=re.IGNORECASE)
check(not version_runner.search(workflow), 'Release workflow does not accumulate historical run-v*.sh gates')
check(workflow.count('bash tests/run-current.sh') == 2, 'Release workflow runs current regression on PHP 8.3 and 8.4')
check(workflow.count('bash tests/run-current-features.sh') == 2, 'Release workflow runs durable current feature contracts on PHP 8.3 and 8.4')
check('group: release-main' in workflow, 'Release workflow serializes final publication runs')
check('rss-reader-modernization-final-${{ github.run_id }}' in workflow, 'Actions artifact name does not depend on workflow_dispatch-only inputs')
check('\n  verify:' in workflow and '\n  publish:' in workflow, 'Release workflow separates verification from publication jobs')
check('needs: verify' in workflow, 'Publication waits for verified release artifacts')
check("PYTHONDONTWRITEBYTECODE: '1'" in workflow.split('\n  publish:', 1)[0],
      'Release verification prevents Python import caches from polluting package input')
verify_section = workflow.split('\n  publish:', 1)[0]
publish_section = workflow.split('\n  publish:', 1)[1] if '\n  publish:' in workflow else ''
check('contents: write' not in verify_section, 'Verification job cannot write repository contents')
check(workflow.count('contents: write') == 1 and 'contents: write' in publish_section, 'Only publication job can write repository contents')
check('id-token: write' in verify_section and 'attestations: write' in verify_section, 'Verification job can mint signed provenance')
check('attestations: read' in publish_section and 'attestations: write' not in publish_section, 'Publication job verifies provenance without minting it')
check(workflow.count('actions/attest@') == 2, 'Runtime and Complete Source ZIPs each receive build provenance attestations')
check('subject-path: dist/${{ env.RUNTIME_STEM }}.zip' in workflow, 'Runtime ZIP is the attested Runtime subject')
check('subject-path: dist/${{ env.COMPLETE_STEM }}.zip' in workflow, 'Complete Source ZIP is the attested Source subject')
check('actions/download-artifact@' in publish_section, 'Publication downloads artifacts produced by verification job')
check(publish_section.count('gh attestation verify ') == 2, 'Publication verifies both release ZIP attestations before release')
check(publish_section.find('gh attestation verify ') < publish_section.find('gh release create "${TAG}"'), 'Attestation verification occurs before GitHub Release publication')
check(workflow.count('(cd dist && sha256sum -c "${RUNTIME_STEM}.zip.sha256")') == 2, 'Runtime SHA-256 is checked before handoff and again before publication')
check(workflow.count('(cd dist && sha256sum -c "${COMPLETE_STEM}.zip.sha256")') == 2, 'Complete Source SHA-256 is checked before handoff and again before publication')

for command in (
    'tools/build_release_package.py',
    'tools/verify_release_package.py',
    'tools/build_complete_package.py',
    'tools/verify_complete_package.py',
):
    offset = workflow.find(command)
    nearby = workflow[offset:offset + 220] if offset >= 0 else ''
    check(
        offset >= 0 and '--release "${RELEASE_VERSION}"' in nearby,
        f'Release workflow passes resolved version to {command}',
    )

check('config/local.php' in workflow, 'Release workflow checks private local config exclusion')
check('High-signal source secret scan' in workflow, 'Release workflow retains source secret scan')
check('Runtime package clean-room checks' in workflow, 'Release workflow retains Runtime clean-room checks')
check('Complete Source package clean-room checks' in workflow, 'Release workflow retains Complete Source clean-room checks')
check('tests/run-current-features.sh' in workflow, 'Complete Source clean-room checks require the current feature runner')
check(bool(re.search(r'actions/upload-artifact@[^\\s#]+', workflow)), 'Release workflow retains packaged asset artifact upload')
check('gh release create "${TAG}"' in workflow, 'Release workflow publishes GitHub Release only after verification')

for path in tool_paths:
    body = text(path)
    check("'1.22.0'" not in body and '"1.22.0"' not in body, f'generic release tooling has no V1.22 release pin: {path}')
    check('--release' in body, f'generic release tooling accepts explicit release input: {path}')

build_runtime = text('tools/build_release_package.py')
verify_runtime = text('tools/verify_release_package.py')
build_complete = text('tools/build_complete_package.py')
verify_complete = text('tools/verify_complete_package.py')
release_package_doc = text('docs/release-package.md')

check("f'intended_release={release}'" in build_runtime, 'Runtime builder writes requested intended_release metadata')
check("metadata.get('intended_release') == release" in verify_runtime, 'Runtime verifier independently checks requested intended_release')
check("'docs/update-history.md'" in build_runtime, 'Runtime builder includes historical update documentation referenced by installation/update guides')
check("'docs/update-history.md'" in verify_runtime, 'Runtime verifier requires historical update documentation')
check("f'intended_tag=v{release}'" in build_complete, 'Complete builder writes requested intended_tag metadata')
check("metadata.get('intended_tag') == f'v{release}'" in verify_complete, 'Complete verifier independently checks requested intended_tag')
check("'.github/workflows/release.yml'" in build_complete, 'Complete Source builder requires generic release workflow')
check("'.github/workflows/release.yml'" in verify_complete, 'Complete Source verifier requires generic release workflow')
check('GitHub Artifact Attestation' in release_package_doc, 'Release package documentation explains artifact provenance')
check(release_package_doc.count('gh attestation verify') >= 2, 'Release package documentation shows Runtime and Complete attestation verification')

# V1.47: a generated per-user rate counter must never enter either
# Runtime or Complete Source release archive even if present in the tree.
for path in (
    'tools/build_release_package.py',
    'tools/verify_release_package.py',
    'tools/build_complete_package.py',
    'tools/verify_complete_package.py',
):
    check('from package_runtime_state import is_generated_runtime_file, check_empty_placeholder' in text(path)
          and 'is_generated_runtime_file(rel)' in text(path),
          f'{path} excludes or rejects all non-placeholder private runtime state')

failed = len(checks) - sum(checks)
print(f'RESULT: PASS {sum(checks)} / FAIL {failed} / SKIP 0')
raise SystemExit(1 if failed else 0)

assert 'Actual ZIP PHP 8.3 autoload and HTTP gate' in workflow
assert 'Actual ZIP PHP 8.4 HTTP gate' in workflow
