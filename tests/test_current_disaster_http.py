#!/usr/bin/env python3
"""Real owner-scoped HTTP API against isolated source or extracted Runtime, offline fixture."""
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import time
import urllib.parse

SOURCE=Path(__file__).resolve().parents[1]
ROOT=Path(os.environ.get('RSS_RUNTIME_TEST_ROOT',str(SOURCE))).resolve()
def check(ok,label):
    if not ok: raise AssertionError(label)
    print('PASS: '+label)
with tempfile.TemporaryDirectory(prefix='rss-disaster-http-') as tmp:
    tmp=Path(tmp)
    # Only isolated copy gets fixture data; never alter an existing runtime.
    root=tmp/'runtime'
    shutil.copytree(ROOT,root,ignore=shutil.ignore_patterns('.git','var','dist','build','deliverables','__pycache__','.d7-baseline'))
    db=tmp/'fixture.sqlite'
    env=dict(os.environ, APP_ENV='testing',APP_DEBUG='false',APP_LOG_ENABLED='false',
             APP_HASH_KEY='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
             DB_DRIVER='sqlite',DB_SQLITE_PATH=str(db),DB_TABLE_PREFIX='ig_',APP_API_RATE_LIMIT_ENABLED='false',
             RSS_RUNTIME_TEST_ROOT=str(root))
    subprocess.run(['python3',str(SOURCE/'tests/fixtures/memo_integration_db.py'),str(db)],check=True)
    subprocess.run(['php',str(SOURCE/'tests/fixtures/disaster_http_seed.php'),str(root)],env=env,check=True)
    cache=root/'var/cache/jma'
    def source_cache():
        return {p.name:p.read_bytes() for p in cache.iterdir() if p.name.endswith('.cache') or p.name=='retry.json'}
    initial=source_cache()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    with open(tmp/'server.log','w+') as log:
        proc=subprocess.Popen(['php','-S',f'127.0.0.1:{port}','-t',str(root/'public'),str(SOURCE/'tests/api_http_router.php')],cwd=root,env=env,stdout=log,stderr=log)
        cookie=None;csrf=None
        def call(method='POST',fields=None,auth=True,path='/api_v1.php'):
            headers={}
            if auth and cookie:headers['Cookie']=cookie
            body=None
            if fields is not None:
                body=urllib.parse.urlencode(fields).encode()
                headers['Content-Type']='application/x-www-form-urlencoded'
            c=http.client.HTTPConnection('127.0.0.1',port,timeout=35)
            try:
                c.request(method,path,body,headers);r=c.getresponse()
                return r.status,dict(r.getheaders()),r.read()
            finally:c.close()
        def api(action,**fields):
            status,headers,raw=call(fields={'action':action,'csrf_token':csrf,**fields})
            assert 'no-store' in headers.get('Cache-Control',''),headers
            return status,json.loads(raw)
        try:
            for _ in range(80):
                try:
                    status,headers,raw=call('GET',path='/__test_login')
                    if status==200:
                        csrf=raw.decode().strip();cookie=headers.get('Set-Cookie','').split(';',1)[0]
                        if re.fullmatch('[a-f0-9]{64}',csrf) and cookie:break
                except OSError:time.sleep(.05)
            else:raise RuntimeError('HTTP login failed')
            check(call('GET')[0]==405,'Disaster HTTP POST only')
            check(call(fields={'action':'disaster.status','widget_id':1},auth=False)[0]==401,'authentication boundary')
            check(call(fields={'action':'disaster.regions','csrf_token':'0'*64})[0]==403,'CSRF boundary')
            status,r=api('disaster.regions')
            check(status==200 and len(r['data']['regions'])>=2000,'authenticated packaged region catalog')
            h=r['data']['hierarchy'];keys=[k for p in h['prefectures'] for k in p['keys']]+h['unmapped']
            check(len(h['prefectures'])==47 and len(keys)==len(set(keys))==len(r['data']['regions']),'packaged tree covers catalog exactly')
            cfg={'schema':1,'title':'D8 fixture','regions':[{'scope':'municipality','code':'3410100'}],'categories':['earthquake']}
            fields=dict(widget_location=0,widget_width=2,widget_height=1,widget_style='info',disaster_config=json.dumps(cfg))
            status,r=api('widget.disaster.create',**fields)
            check(status==201,'real HTTP create')
            wid=int(r['data']['widget_id'])
            check(api('widget.disaster.get',widget_id=wid)[1]['data']['config']==cfg,'stored config round trip')
            with sqlite3.connect(db) as c:
                c.execute("INSERT INTO ig_dashboard_widget(widget_owner,widget_location,widget_type,widget_reference_id,widget_sort_order,widget_width,widget_height,widget_style,widget_config,widget_flag,widget_created_at,widget_updated_at) SELECT 99,widget_location,widget_type,widget_reference_id,widget_sort_order,widget_width,widget_height,widget_style,widget_config,widget_flag,widget_created_at,widget_updated_at FROM ig_dashboard_widget WHERE widget_id=?",(wid,))
                foreign=c.execute("SELECT max(widget_id) FROM ig_dashboard_widget").fetchone()[0]
            for action in ['disaster.status','widget.disaster.get','widget.disaster.update','widget.disaster.delete']:
                check(api(action,widget_id=foreign,**fields)[0]==404,'foreign owner denied '+action)
            check(api('disaster.status',widget_id=1)[0]==404,'cross-type status denied')
            check(api('disaster.status',widget_id=wid,force='bad')[0]==422,'invalid refresh denied')
            check(source_cache()==initial and not list(cache.glob('history-*.json')),'denied requests do not touch JMA evidence or history')
            status,r=api('disaster.status',widget_id=wid,force=1,owner=99,regions='[]',categories='["tsunami"]',url='https://example.invalid/')
            d=r['data']
            check(status==200 and d['categories']==['earthquake'] and d['widget_id']==wid,'status uses only stored owner selection')
            check(len(d['reports'])==1 and d['reports'][0]['local_observations'][0]['code']=='3410100','real HTTP source and regional result')
            v=d['voice'];p=d['presentation']
            check(v['schema']==1 and len(v['items'])==1 and v['items'][0]['official']['magnitude']==4.3 and not v['automatic_delivery_allowed'] and not v['complete'],'real HTTP voice contract')
            check(p['history']['storage_status']=='stored' and len(p['history']['records'])==1,'real HTTP history persistence')
            status,r=api('disaster.status',widget_id=wid,force=1)
            check(status==200 and r['data']['voice']['items'][0]['deduplication_key']==v['items'][0]['deduplication_key'] and source_cache()==initial,'manual refresh shares cache and stable voice ID')
            for path in ['/var/cache/jma/retry.json','/app/data/disaster_jma_regions.json','/app/disaster_voice.php']:
                check(call('GET',path=path)[0]==404,'private path unavailable '+path)
            check(api('widget.disaster.update',widget_id=wid,**dict(fields,widget_width=3))[0]==200,'real HTTP update')
            check(api('widget.disaster.delete',widget_id=wid)[0]==200 and api('disaster.status',widget_id=wid)[0]==404,'deleted widget cannot retrieve')
            print('PASS: D8 real HTTP owner boundary and full status contract')
        finally:
            proc.terminate()
            try:proc.wait(timeout=5)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
