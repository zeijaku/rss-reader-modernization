#!/usr/bin/env python3
"""D18-B: real HTTP boundary, SQLite and two independent authenticated owners.

Only fixed link-only routes are used for successful requests: no live network
dependency. GTFS bytes/parser and hostile DNS/redirect cases are covered by
test_current_traffic_real_sample.php and test_current_traffic_fetch.php.
"""
from __future__ import annotations

import http.client
import json
import os
from pathlib import Path
import socket
import sqlite3
import subprocess
import tempfile
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]
ROUTER = ROOT / 'tests' / 'traffic_http_router.php'
OWNERS = (581842, 581843)
THROTTLE = ROOT / 'var' / 'security' / 'api-throttle'


def check(condition, name):
    if not condition:
        raise AssertionError(name)
    print('PASS: ' + name)


def request(port, method, path, fields=None, cookie=None):
    body = None
    headers = {}
    if fields is not None:
        body = urllib.parse.urlencode(fields)
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
    if cookie:
        headers['Cookie'] = cookie
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
    try:
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        return response.status, dict(response.getheaders()), response.read().decode('utf-8')
    finally:
        conn.close()


def run(port, db):
    def login(path):
        status, headers, token = request(port, 'GET', path)
        cookie = headers.get('Set-Cookie', '').split(';', 1)[0]
        check(status == 200 and cookie.startswith('iguguru_session=') and len(token) == 64, path + ' real session')
        return cookie, token

    def api(action, expected, auth=None, fields=None, csrf=True, method='POST', code=None):
        params = {'action': action, **(fields or {})}
        if auth and csrf:
            params['csrf_token'] = auth[1]
        status, headers, raw = request(port, method, '/api_v1.php', params, auth[0] if auth else None)
        check(status == expected, f'{action} HTTP {expected} (actual {status})')
        check(headers.get('Content-Type', '').startswith('application/json'), 'JSON content type')
        check('no-store' in headers.get('Cache-Control', '').lower(), 'no-store response')
        payload = json.loads(raw)
        check(payload.get('ok') is (expected < 400), 'response envelope')
        if code:
            check(payload.get('error', {}).get('code') == code, code)
        check(str(db) not in raw and 'Stack trace' not in raw and 'DB_PASSWORD' not in raw, 'no diagnostic leak')
        return payload, raw

    actions = ('traffic.providers', 'traffic.routes', 'traffic.status',
               'widget.traffic.get', 'widget.traffic.create',
               'widget.traffic.update', 'widget.traffic.delete')
    for action in actions:
        api(action, 401, code='unauthenticated')
    api('traffic.providers', 405, method='GET', code='method_not_allowed')
    a = login('/__traffic_owner_a')
    b = login('/__traffic_owner_b')
    check(a[0] != b[0] and a[1] != b[1], 'independent owner sessions')
    for action in actions:
        api(action, 403, a, csrf=False, code='csrf_invalid')
    api('traffic.providers', 403, (a[0], b[1]), code='csrf_invalid')
    providers = api('traffic.providers', 200, a)[0]['data']['providers']
    check(len(providers) == 6 and all('feeds' not in p for p in providers), 'public provider metadata only')
    routes = api('traffic.routes', 200, a, {'provider_id': 'jr_west'})[0]['data']
    check(routes['total'] == 4 and any(r['route_id'] == 'kure' for r in routes['routes']), 'fixed JR route catalog')
    tram_routes = api('traffic.routes', 200, a, {'provider_id': 'hiroden_tram'})[0]['data']
    check(tram_routes['total'] == 2 and {r['route_id'] for r in tram_routes['routes']} == {'city', 'miyajima'},
          'fixed tram route catalog')
    for value in ('https://127.0.0.1/', 'http://169.254.169.254/', 'file:///etc/passwd', 'unknown'):
        api('traffic.routes', 422, a, {'provider_id': value}, code='validation_error')
    api('traffic.routes', 422, a, {'provider_id': 'jr_west', 'page': '42'}, code='validation_error')
    rail = {'provider_id': 'jr_west', 'agency_id': 'jr_west', 'route_id': 'kure'}
    title = '<svg onload=alert(1)>'
    cfg = {'schema': 1, 'title': title, 'routes': [rail]}
    def fields(config):
        return {'widget_location': '0', 'widget_width': '2', 'widget_height': '1',
                'widget_style': 'info', 'traffic_config': json.dumps(config, ensure_ascii=False)}
    for invalid in (
        {**cfg, 'url': 'http://127.0.0.1/'},
        {**cfg, 'routes': [{**rail, 'url': 'http://127.0.0.1/'}]},
        {**cfg, 'routes': [{**rail, 'provider_id': 'http://127.0.0.1/'}]},
        {**cfg, 'routes': [{**rail, 'route_id': 'unknown'}]},
        {**cfg, 'routes': [rail, rail]},
        {**cfg, 'routes': [rail] * 11},
        {**cfg, 'title': 'a' * 33},
    ):
        api('widget.traffic.create', 422, a, fields(invalid), code='validation_error')
    created, raw = api('widget.traffic.create', 201, a, {
        **fields(cfg), 'user_id': str(OWNERS[1]), 'widget_owner': str(OWNERS[1]),
    })
    check(created['data']['config']['title'] == title and '<svg' not in raw and r'\u003C' in raw,
          'untrusted title round-trips as JSON-escaped text')
    widget_id = created['data']['widget_id']
    req = {'widget_id': widget_id}
    get = api('widget.traffic.get', 200, a, req)[0]['data']
    check(get['config']['routes'] == [rail] and get['widget_width'] == 2, 'create and owner read')
    other = api('widget.traffic.create', 201, b, fields({**cfg, 'title': 'owner B'}))[0]['data']['widget_id']
    check(widget_id != other, 'independent records')
    for action in ('widget.traffic.get', 'traffic.status', 'widget.traffic.update', 'widget.traffic.delete'):
        api(action, 404, b, {**fields(cfg), **req, 'include_voice': '1'}, code='not_found')
        api(action, 404, a, {**fields(cfg), 'widget_id': other}, code='not_found')
    api('widget.traffic.update', 403, a, {**fields({**cfg, 'title': 'bad CSRF'}), **req}, csrf=False, code='csrf_invalid')
    api('widget.traffic.delete', 403, a, req, csrf=False, code='csrf_invalid')
    check(api('widget.traffic.get', 200, a, req)[0]['data']['config']['title'] == title, 'denied writes preserve original record')
    status = api('traffic.status', 200, a, {**req, 'provider_id': 'http://127.0.0.1/',
                 'url': 'http://169.254.169.254/', 'routes': 'ignored'})[0]['data']
    check(len(status['routes']) == 1 and status['routes'][0]['route_id'] == 'kure'
          and status['routes'][0]['data_status'] == 'not_provided'
          and status['routes'][0]['official_url'] == 'https://trafficinfo.westjr.co.jp/'
          and 'voice' not in status, 'stored route only; request URLs do not override registry')
    api('traffic.status', 422, a, {**req, 'force': 'bad'}, code='validation_error')
    api('traffic.status', 422, a, {**req, 'include_voice': 'bad'}, code='validation_error')
    spoken = api('traffic.status', 200, a, {**req, 'include_voice': '1'})[0]['data']
    check(spoken['voice']['routes'][0]['data_status'] == 'not_provided', 'opt-in voice through public endpoint')
    attempted, raw = api('traffic.status', 200, a, {**req, 'force': '1', 'include_voice': '1',
                 'railCandidateTest': '1', 'rail_candidate_test': '1', 'enabled': '1',
                 'feed': 'rail_status', 'observed_at': '1796374102', 'status': 'no_abnormal_reports'})
    data = attempted['data']
    check(data['routes'][0]['status'] == 'unknown' and data['routes'][0]['data_status'] == 'not_provided'
          and data['voice']['routes'][0]['status'] == 'unknown'
          and data['voice']['valid_until'] is None and not data['providers'][0]['sources']
          and 'candidate-' not in raw and 'train-guide.westjr.co.jp/api/' not in raw,
          'public HTTP cannot activate rail diagnostic mode or inject evidence')
    changed = {**cfg, 'title': '変更済', 'display': {'compact': True}}
    api('widget.traffic.update', 200, a, {**fields(changed), **req})
    get = api('widget.traffic.get', 200, a, req)[0]['data']
    check(get['config']['title'] == '変更済' and get['config']['display']['compact'] is True, 'owner update persists')
    # Seed a same-owner different-type record via the isolated DB, not production.
    with sqlite3.connect(db) as con:
        tables = [x[0] for x in con.execute("SELECT name FROM sqlite_master WHERE type='table'") if x[0].endswith('dashboard_widget')]
        check(len(tables) == 1, 'one isolated widget table')
        table = '"' + tables[0].replace('"', '""') + '"'
        con.execute(f"UPDATE {table} SET widget_type='weather' WHERE widget_id=?", (widget_id,))
    for action in ('widget.traffic.get', 'traffic.status', 'widget.traffic.update', 'widget.traffic.delete'):
        api(action, 404, a, {**fields(cfg), **req}, code='not_found')
    with sqlite3.connect(db) as con:
        con.execute(f"UPDATE {table} SET widget_type='traffic' WHERE widget_id=?", (widget_id,))
    api('widget.traffic.delete', 200, a, req)
    for action in ('widget.traffic.get', 'traffic.status', 'widget.traffic.update', 'widget.traffic.delete'):
        api(action, 404, a, {**fields(cfg), **req}, code='not_found')
    check(api('widget.traffic.get', 200, b, {'widget_id': other})[0]['data']['config']['title'] == 'owner B', 'other owner unaffected')
    api('widget.traffic.delete', 200, b, {'widget_id': other})
    with sqlite3.connect(db) as con:
        rows = con.execute(f'SELECT widget_owner,widget_flag FROM {table} ORDER BY widget_id').fetchall()
        check(rows == [(OWNERS[0], 1), (OWNERS[1], 1)], 'only expected owners and soft-deleted records persisted')


def main():
    throttle_files = [THROTTLE / f'{bucket}-{owner}.json' for owner in OWNERS for bucket in ('all', 'network')]
    # These owner IDs are reserved exclusively for this isolated fixture.
    for file in throttle_files:
        file.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(prefix='traffic-d18b-') as tmp:
        db = Path(tmp) / 'fixture.sqlite'
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        env = {**os.environ, 'APP_ENV': 'testing', 'APP_DEBUG': 'false',
               'APP_TRAFFIC_JR_PUBLICATION_ENABLED': 'false', 'APP_TRAFFIC_HIRODEN_TRAM_PUBLICATION_ENABLED': 'false',
               'APP_HASH_KEY': '0123456789abcdef' * 4, 'DB_DRIVER': 'sqlite',
               'DB_SQLITE_PATH': str(db)}
        with open(Path(tmp) / 'server.log', 'w+', encoding='utf-8') as log:
            proc = subprocess.Popen(['php', '-S', f'127.0.0.1:{port}', '-t', str(ROOT / 'public'), str(ROUTER)],
                                    cwd=ROOT, env=env, stdout=log, stderr=log)
            try:
                for _ in range(60):
                    try:
                        if request(port, 'GET', '/api_v1.php')[0] == 405:
                            break
                    except OSError:
                        time.sleep(0.05)
                else:
                    raise RuntimeError('Traffic HTTP test server failed to start')
                run(port, db)
                print('PASS: D18-B public Traffic HTTP security and CRUD')
            finally:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
                for file in throttle_files:
                    file.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
