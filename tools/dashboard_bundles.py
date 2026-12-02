"""Generate only reviewed first-party dashboard groups from the entrypoint.

Original source files remain separate. Never bundle conditional GPT assets,
third-party code or loaders that use document.currentScript.
"""
import re

GROUPS = ('games', 'controllers', 'feeds', 'account', 'utility')
TAG = re.compile(r"""<script src="<\?php echo htmlspecialchars\(app_asset_url\('js/([a-z0-9-]+\.js)'\), ENT_QUOTES, 'UTF-8'\); \?>"></script>""")
REVISION = re.compile(r'[A-Za-z0-9._-]+')
BUNDLE_PATH = re.compile(r'public/js/dashboard-(?:games|controllers|feeds|account|utility)\.bundle\.[A-Za-z0-9._-]+\.js')


def is_dashboard_bundle(path):
    return BUNDLE_PATH.fullmatch(path) is not None


def build_dashboard_bundles(index, revision, read):
    if not REVISION.fullmatch(revision):
        raise ValueError('Invalid asset revision')
    bundles = {}
    seen = set()
    for group in GROUPS:
        begin = '<!-- dashboard-bundle:' + group + ':begin -->'
        end = '<!-- dashboard-bundle:' + group + ':end -->'
        if index.count(begin) != 1 or index.count(end) != 1:
            raise ValueError('Missing or duplicate dashboard group: ' + group)
        body = index.split(begin, 1)[1].split(end, 1)[0]
        names = TAG.findall(body)
        if len(names) < 2 or TAG.sub('', body).strip():
            raise ValueError('Unexpected markup in dashboard group: ' + group)
        parts = [b'/* Generated dashboard bundle. Edit individual source files, not this file. */\n']
        for name in names:
            if name in seen or name in ('article-openai.js', 'openai-widget.js',
                                        'game-widget.js', 'memo-counter.js', 'calendar.js') or '.min.' in name:
                raise ValueError('Unsafe or duplicate bundle member: ' + name)
            seen.add(name)
            data = read('public/js/' + name)
            source = data.decode('utf-8')
            if any(token in source for token in ('currentScript', 'sourceMappingURL', 'sourceURL', 'document.write')):
                raise ValueError('Script requires separate execution: ' + name)
            # Keep each IIFE in the original order. A separating semicolon and
            # newline prevent ASI / trailing-comment interaction.
            parts.extend((('\n;/* ' + name + ' */\n').encode('ascii'), data, b'\n;\n'))
        bundles['public/js/dashboard-' + group + '.bundle.' + revision + '.js'] = b''.join(parts)
    return bundles
