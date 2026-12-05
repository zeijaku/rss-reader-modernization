#!/usr/bin/env python3
"""D13 source contract: verify isolated modal, fixed dispatch and safe text rendering."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
modals = (root / 'app/view/dashboard_modals.php').read_text()
cards = (root / 'app/view/dashboard_widgets.php').read_text()
index = (root / 'public/index.php').read_text()
utility = (root / 'public/js/utility-widgets.js').read_text()
modal = modals.split('<!-- Traffic Widget settings (shared create/edit) -->', 1)[1].split('<!-- Weather Widget -->', 1)[0]
js = utility.split('/* V1.58.0-D13: Traffic settings; status rendering is a separate step. */', 1)[1]
ids = re.findall(r'\bid="([^"]+)"', modal)
assert len(ids) == len(set(ids))
for field in ('trafficTitle','trafficProvider','trafficSearch','trafficWidth','trafficHeight','trafficStyle',
              'trafficCompact','trafficUpdated','trafficOfficial','trafficSettingsForm','trafficDelete'):
    assert field in ids and '#' + field in js, field
assert 'data-drawer-modal-target="#registerTrafficWidget"' in index
assert "take('#registerTrafficWidget', 'Traffic')" in utility
assert 'data-dashboard-widget-type="traffic"' in cards
assert 'data-traffic-edit-id=' in cards and 'app_html($trafficTitle)' in cards
assert '.html(' not in js and 'innerHTML' not in js and '$.ajax(' not in js
assert 'common.apiRequest(' in js and '.text(label(r))' in js
assert 'selected.length < 10' in js and 'routes.length > 10' in js and '4096' in js
assert 'n < 41' in js and 'matches.slice(0,100)' in js
assert 'routeEpoch' in js and 'session !== epoch' in js and '.abort()' in js
assert 'pending || !ready' in js and 'window.confirm(' in js
for action in ('traffic.providers','traffic.routes','widget.traffic.get','widget.traffic.create','widget.traffic.update','widget.traffic.delete'):
    assert "'" + action + "'" in js
assert "p.kind === 'link_only'" in js and '（自動取得未対応）' in js
assert "action !== 'widget.traffic.update'" in js and "traffic:settings-changed" in js
print('PASS: Traffic settings modal, selection limits, shared API, safe text and race guards source contract')
