#!/usr/bin/env python3
"""D14 source contract; browser runtime tests are separate."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cards = (root / 'app/view/dashboard_widgets.php').read_text()
utility = (root / 'public/js/utility-widgets.js').read_text()
core = (root / 'public/js/dashboard-core.js').read_text()
css = (root / 'public/css/utility-widgets.css').read_text()
card = cards.split("if ($widgetType === 'traffic') {", 1)[1].split("if ($widgetType === 'weather') {", 1)[0]
js = utility.split('/* V1.58.0-D14: Traffic card. Rendering and refresh lifecycle. */', 1)[1]
assert 'data-traffic-config="' in card and 'app_html($trafficViewConfig)' in card
assert 'traffic_provider($selection' in card and 'traffic_widget_normalize_config' in card
assert 'traffic-refresh-trigger' in card and 'aria-live="polite"' in card
assert 'information-widget-inner' in card and 'information-widget-header' in card
assert 'traffic.status' in core.split('var scheduledReads = ', 1)[1].split(';', 1)[0]
assert "scheduleDashboardRead('traffic.status'" in js and "common.apiRequest('traffic.status'" in js
assert '.html(' not in js and 'innerHTML' not in js and 'r.official_url' in js
assert 'official($row,saved,cfg)' in js and 'url.protocol !==' in js and 'noopener noreferrer' in js
assert 'setInterval(' not in js and 'clearTimeout' in js and 'visibilitychange' in js
assert 'freshRemaining' in js and '平常運行の保証ではありません' in js
assert 'key(r)===key(cfg.routes[i])' in js and 'traffic-read-pending' in js
assert 'traffic-compact' in css and 'traffic-notice-text' in css
assert 'AUTO_MS = 120000, MANUAL_MS = 30000, RESUME_MS = 60000' in js
assert 's.nextAuto=s.lastComplete+AUTO_MS' in js and 'clock()<s.coolUntil' in js
assert 'document.hidden' in js and "addEventListener('pagehide'" in js and "addEventListener('pageshow'" in js
assert 'req.abort()' in js and 's.generation===generation' in js and 'sameConfig()' in js
assert 'MutationObserver' in js and 'activeCards.delete(element)' in js
print('PASS: Traffic card shared scheduler, fixed links, exact route selection, safe text and freshness source contract')
print('PASS: Traffic refresh cadence, visibility, cooldown and lifecycle source contract')
