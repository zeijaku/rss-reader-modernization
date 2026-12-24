#!/usr/bin/env python3
"""D3 real HTTP boundary, synthetic two-user fixture, no external connections."""
import csv
import base64
import hashlib
import hmac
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
from urllib.parse import urlencode
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
ROWS = list(csv.DictReader((ROOT/"docs/v1.56.0-d3-action-inventory.tsv").open(), delimiter="\t"))
COUNTS = Counter()

def check(condition, message):
    if not condition:
        raise AssertionError(message)

def seed(db):
    # Use current column names from the sanitized MySQL DDL. SQLite fixture is
    # deliberately not a schema compatibility claim; defaults/constraints not under test.
    schema=(ROOT/"database/schema.sql").read_text()
    fixture_password_hash = subprocess.check_output(['php','-r','echo password_hash("fixture-session-password", PASSWORD_DEFAULT);'], text=True)
    with sqlite3.connect(db) as conn:
        for match in re.finditer(r"'CREATE TABLE ', @t_([a-z_]+), ' \(',\n(.*?)\n  '\) ENGINE=",schema,re.S):
            table, block=match.groups()
            cols=[]
            for name,sql in re.findall(r"^  '`([a-z0-9_]+)` ([^\n]+)",block,re.M):
                typ="INTEGER" if re.match(r"(?:TINYINT|SMALLINT|MEDIUMINT|INT|BIGINT)\b",sql) else "TEXT"
                spec=typ
                if "AUTO_INCREMENT" in sql:
                    spec="INTEGER PRIMARY KEY AUTOINCREMENT"
                elif re.search(r"DEFAULT 0\b",sql):
                    spec+=" DEFAULT 0"
                elif re.search(r"DEFAULT 1\b",sql):
                    spec+=" DEFAULT 1"
                cols.append(f'"{name}" {spec}')
            if cols:
                conn.execute(f'CREATE TABLE ig_{table} ('+",".join(cols)+")")
        # SQLite UPSERT for metadata requires the actual MySQL unique key.
        conn.execute("CREATE UNIQUE INDEX fixture_metadata_pk ON ig_feed_metadata(metadata_content_id)")
        def add(table, **fields):
            conn.execute(f"INSERT INTO ig_{table} ("+",".join(fields)+") VALUES ("+
                         ",".join("?" for _ in fields)+")",tuple(fields.values()))
        for owner,idx in ((42,1),(99,2)):
            add("user_info",user_id=owner,user_flag=0,user_date="2026-01-01",
                user_email="fixture"+str(owner),user_password=fixture_password_hash)
            add("content",content_id=idx,content_owner=owner,content_flag=0,content_date="2026-01-01",
                content_location=0,content_style="success",content_value="https://example.invalid/"+str(owner))
            add("content_stock",stock_id=idx,stock_owner=owner,stock_flag=0)
            add("memo",memo_id=idx,memo_owner=owner,memo_flag=0,memo_title="owner"+str(owner),
                memo_body="MEMO_PRIVATE_"+str(owner),memo_format="text")
            for widget,type_,reference in ((idx,"memo",idx),(idx+10,"mail",idx),(idx+20,"openai_chat",None)):
                add("dashboard_widget",widget_id=widget,widget_owner=owner,widget_type=type_,
                    widget_location=0,widget_reference_id=reference,widget_flag=0,widget_width=1,
                    widget_height=1,widget_style="success",widget_sort_order=widget*10,
                    widget_config='{}',widget_created_at="2026-01-01",widget_updated_at="2026-01-01")
            add("user_file",file_id=idx,file_owner=owner,file_flag=0,file_original_name="FILE_PRIVATE_"+str(owner)+".txt",
                file_stored_name="fixture.txt",file_extension="txt",file_mime_type="text/plain",file_size=7)
            add("remote_connection",remote_connection_id=idx,remote_connection_owner=owner,
                remote_connection_flag=0,remote_connection_enabled=1,remote_connection_name="REMOTE_PRIVATE_"+str(owner),
                remote_connection_protocol="sftp",remote_connection_host="example.invalid",remote_connection_port=22,
                remote_connection_username="fixture",remote_connection_auth_type="password",
                remote_connection_base_path="/",remote_connection_allow_private=0)
            add("mail_account",mail_account_id=idx,mail_account_owner=owner,mail_account_flag=0,
                mail_account_enabled=1,mail_account_display_name="MAIL_PRIVATE_"+str(owner),
                mail_account_host="example.invalid",mail_account_port=993,mail_account_encryption="ssl",
                mail_account_username="fixture",mail_account_auth_type="password",mail_account_smtp_enabled=0)
        add("task",task_id=1,task_owner=42,task_flag=0,task_title="TASK_PRIVATE_42",task_widget_id=1)
        add("link_item",link_id=1,link_owner=42,link_flag=0,link_title="LINK_PRIVATE_42",link_widget_id=1)
        add("rss_rule",rule_id=1,rule_owner=42,rule_flag=0,rule_name="RULE_PRIVATE_42")
        add("stock_tag",tag_id=1,tag_owner=42,tag_flag=0,tag_name="TAG_PRIVATE_42")
        add("notification",notification_id=1,notification_owner=42,notification_title="NOTICE_PRIVATE_42",
            notification_due_at="2020-01-01 00:00:00")
        add("calendar_source",calendar_source_id=1,calendar_source_owner=42,calendar_source_flag=0,
            calendar_source_name="CALENDAR_PRIVATE_42",calendar_source_color="blue",calendar_source_default=0)
        add("calendar_source",calendar_source_id=2,calendar_source_owner=99,calendar_source_flag=0,
            calendar_source_name="CALENDAR_PRIVATE_99",calendar_source_color="blue",calendar_source_default=1)
        conn.commit()

def call(port, method, path, fields=None, cookie="", json_body=False, extra_headers=None):
    headers=dict(extra_headers or {})
    body=None
    if fields is not None:
        body=json.dumps(fields) if json_body else urlencode(fields,doseq=True)
        headers["Content-Type"]="application/json" if json_body else "application/x-www-form-urlencoded"
    if cookie: headers["Cookie"]=cookie
    client=http.client.HTTPConnection("127.0.0.1",port,timeout=10)
    try:
        client.request(method,path,body,headers)
        response=client.getresponse()
        return response.status,{k.lower():v for k,v in response.getheaders()},response.read().decode(errors="replace")
    finally: client.close()

def api(port, action, session=None, fields=None, expected=None, code=None, endpoint="/api_v1.php"):
    data={"action":action,**(fields or {})}
    if session: data.setdefault("csrf_token",session[1])
    status,headers,body=call(port,"POST",endpoint,data,session[0] if session else "")
    check(status==expected,(endpoint,action,expected,status,body[:160]))
    obj=json.loads(body)
    if code: check(obj.get("error",{}).get("code")==code,(action,code,obj))
    COUNTS["api"]+=1
    return obj

def opml_multipart(port, session, xml):
    boundary="rss-d5-opml-fixture"
    parts=[]
    for key,value in (("action","opml.import"),("csrf_token",session[1])):
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="opml_file"; filename="fixture.opml"\r\nContent-Type: text/x-opml\r\n\r\n'.encode()+xml.encode()+b"\r\n")
    parts.append(f'--{boundary}--\r\n'.encode())
    client=http.client.HTTPConnection("127.0.0.1",port,timeout=10)
    try:
        client.request("POST","/api_v1.php",b"".join(parts),{"Content-Type":"multipart/form-data; boundary="+boundary,"Cookie":session[0]})
        response=client.getresponse()
        return response.status,json.loads(response.read())
    finally: client.close()

def mfa_api(port, action, session, fields, expected, code=None):
    # Never print a secret, password, or Recovery Code even on assertion failure.
    data={"action":action,"csrf_token":session[1],**fields}
    status,headers,body=call(port,"POST","/api_v1.php",data,session[0])
    check(status==expected,("MFA HTTP",action,expected,status))
    check("no-store" in headers.get("cache-control","").lower(),("MFA no-store",action,status))
    obj=json.loads(body)
    if code: check(obj.get("error",{}).get("code")==code,("MFA code",action,code))
    if expected!=200:
        check(not any(k in obj.get("data",{}) for k in ("secret","otpauth_uri","recovery_codes")),("MFA disclosure",action))
    COUNTS["api"]+=1
    return obj

def fixture_totp(secret, step):
    digest=hmac.new(secret,step.to_bytes(8,"big"),hashlib.sha1).digest()
    offset=digest[-1]&15
    return f"{(int.from_bytes(digest[offset:offset+4],'big')&0x7fffffff)%1000000:06d}"

def start(root, policy, enable_rate=False):
    env={k:v for k,v in os.environ.items() if not k.startswith(("APP_","DB_","AUTH_","SESSION_","RSS_","OPENAI_"))}
    env.update({"APP_ENV":"testing","APP_DEBUG":"false","APP_HASH_KEY":"0123456789abcdef"*4,
        "DB_DRIVER":"sqlite","DB_SQLITE_PATH":str(root/"fixture.sqlite"),"DB_TABLE_PREFIX":"ig_",
        "RSS_D3_ROOT":str(root),"APP_API_RATE_LIMIT_ENABLED":"false","APP_OPENAI_USER_ID":"42",
        "APP_MAIL_ALLOWED_USER_IDS":policy,"APP_REMOTE_ALLOWED_USER_IDS":policy,
        "APP_TOTP_SECRET_KEY_ID":"http-test-key",
        "APP_TOTP_SECRET_KEY_B64":base64.b64encode(bytes(range(32))).decode("ascii")})
    if enable_rate:
        env.update({"APP_API_RATE_LIMIT_ENABLED":"true","APP_API_RATE_TOTAL_MAX":"2","APP_API_RATE_WINDOW":"60"})
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
    proc=subprocess.Popen(["php","-S",f"127.0.0.1:{port}","-t",str(root/"public"),str(ROOT/"tests/d3_authorization_router.php")],
        env=env,cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(80):
        try:
            if call(port,"GET","/ready")[0]==200: return proc,port
        except OSError: time.sleep(.05)
    proc.terminate();proc.wait();raise AssertionError("fixture server failed")

def login(port, name):
    status,headers,body=call(port,"GET","/login-"+name)
    check(status==200 and re.fullmatch("[a-f0-9]{64}",body.strip()),("login",status,body[:100]))
    return headers["set-cookie"].split(";",1)[0],body.strip()

def stop(proc):
    proc.terminate()
    try: proc.wait(timeout=5)
    except subprocess.TimeoutExpired: proc.kill();proc.wait()

def direct(port,session,method,path,expected,fields=None,json_body=False):
    status,headers,body=call(port,method,path,fields,session[0] if session else "",json_body)
    check(status==expected,(method,path,expected,status,body[:150]))
    check(not any(s in body for s in ("MEMO_PRIVATE_42","FILE_PRIVATE_42","REMOTE_PRIVATE_42","MAIL_PRIVATE_42")),
          ("foreign data leaked",path))
    COUNTS["direct"]+=1
    return body

with tempfile.TemporaryDirectory(prefix="rss-d3-auth-") as tmp:
    root=Path(tmp)
    shutil.copytree(ROOT/"app",root/"app")
    shutil.copytree(ROOT/"public",root/"public",ignore=shutil.ignore_patterns("js","css","webfonts"))
    (root/"config").mkdir()
    shutil.copy2(ROOT/"config/common_feeds.php",root/"config/common_feeds.php")
    (root/"var/log").mkdir(parents=True);(root/"var/session").mkdir()
    seed(root/"fixture.sqlite")
    proc,port=start(root,"42")
    try:
        a,b=login(port,"a"),login(port,"b")
        # Every inventoried action: anonymous and invalid CSRF. No handler executes.
        for row in ROWS:
            endpoint="/"+row["endpoint"].split("/")[-1]
            api(port,row["action"],expected=401,code="unauthenticated",endpoint=endpoint)
            api(port,row["action"],b,{"csrf_token":"0"*64},403,"csrf_invalid",endpoint)
            if row["capability"] in ("mail","remote","openai"):
                expected=404 if row["capability"]=="openai" else 403
                api(port,row["action"],b,{"user_id":"42","owner_id":"42"},expected,
                    "not_found" if expected==404 else "feature_forbidden",endpoint)
        api(port,"x.config.status",b,expected=200)
        api(port,"widget.reorder",b,{"widget_location":"0","previous_widget_ids":"[2]","widget_ids":"[2]"},200)
        api(port,"widget.reorder",b,{"widget_location":"0","previous_widget_ids":"[2,12]","widget_ids":"[12,2]"},409,"widget_order_conflict")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT widget_sort_order FROM ig_dashboard_widget WHERE widget_id=12").fetchone()[0]==120,"hidden mail order modified")
        api(port,"mail.account.list",a,expected=200)
        api(port,"remote.connection.list",a,expected=200)
        for path in ("/remote-files.php","/remote-editor.php","/remote_file_content.php",
                     "/remote_file_preview_api.php","/remote_file_editor_api.php","/mail_oauth_google.php"):
            direct(port,b,"GET",path,403)
        for path in ("/remote_file_upload_api.php","/remote_file_bulk_zip.php"):
            direct(port,b,"POST",path,403,{"csrf_token":b[1]})
        direct(port,b,"POST","/remote_file_editor_api.php",403,{"csrf_token":b[1]},True)
        # Direct entry points: valid query token must never substitute for a
        # POST/body token; wrong methods must fail before resource operations.
        with sqlite3.connect(root/"fixture.sqlite") as db:
            protected_tables=("ig_user_file","ig_remote_connection","ig_mail_account","ig_content_stock")
            before={t:db.execute("SELECT * FROM "+t+" ORDER BY 1").fetchall() for t in protected_tables}
        post_only=("/api_v1.php","/calendar_color_api.php","/calendar_recurrence_api.php",
                   "/calendar_source_api.php","/file_upload_api.php","/remote_file_upload_api.php",
                   "/remote_file_bulk_zip.php","/logout.php")
        origin={"Origin":"https://foreign.example.invalid"}
        for endpoint in post_only:
            for method in ("GET","PUT","OPTIONS"):
                status,headers,body=call(port,method,endpoint,cookie=a[0],extra_headers=origin)
                check(status==405 and headers.get("allow")=="POST",("method boundary",endpoint,method,status))
                check("no-store" in headers.get("cache-control",""),("cache boundary",endpoint))
                check("access-control-allow-origin" not in headers,("unexpected application CORS header",endpoint))
                COUNTS["direct"]+=1
            status,headers,body=call(port,"POST",endpoint+"?"+urlencode({"csrf_token":a[1]}),
                                    {"action":"delete","file_id":"1"},a[0],extra_headers=origin)
            check(status==403,("query-only CSRF was accepted",endpoint,status))
            COUNTS["direct"]+=1
        get_only=("/file_content.php","/file_preview_api.php","/remote_file_content.php",
                  "/remote_file_preview_api.php","/reader_image.php","/connection_probe.php","/mail_oauth_google.php")
        for endpoint in get_only:
            for method in ("POST","PUT","OPTIONS"):
                status,headers,body=call(port,method,endpoint,{"csrf_token":a[1]},a[0],extra_headers=origin)
                check(status==405 and headers.get("allow")=="GET",("GET boundary",endpoint,method,status))
                check("no-store" in headers.get("cache-control",""),("GET cache boundary",endpoint))
                COUNTS["direct"]+=1
        direct(port,a,"POST","/remote_file_editor_api.php?"+urlencode({"csrf_token":a[1]}),403,
               {"remote_connection_id":"1","path":"/fixture.txt"},True)
        direct(port,a,"PUT","/remote_file_editor_api.php",405)
        direct(port,b,"POST","/file-library.php?"+urlencode({"csrf_token":b[1]}),403,
               {"action":"delete","file_id":"2"})
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(all(db.execute("SELECT * FROM "+t+" ORDER BY 1").fetchall()==v for t,v in before.items()),
                  "rejected direct requests changed protected data")
        api(port,"x.config.status",a,expected=200)
        print("PASS: D5 direct endpoint method/CSRF/cache boundaries, unchanged protected data and retained session")
        print("PASS: D3 every inventoried action has anonymous/CSRF rejection; configured features deny all foreign-account action paths")
    finally: stop(proc)
    proc,port=start(root,"*")
    try:
        # Existing sessions observe changed policy without a new login.
        api(port,"mail.account.list",b,expected=200)
        api(port,"remote.connection.list",b,expected=200)
        a,b=login(port,"a"),login(port,"b")
        # Enabled capability is NOT permission to access another user's resource.
        for action,fields in [
            ("content.update",{"content_id":"1","content_value":"https://example.invalid/changed","content_style":"success"}),
            ("content.delete",{"content_id":"1"}),("feed.fetch",{"content_id":"1"}),
            ("stock.delete",{"stock_id":"1"}),("widget.memo.delete",{"widget_id":"1"}),
            ("task.item.delete",{"task_id":"1"}),("link.item.delete",{"link_id":"1"}),
            ("rss.rule.delete",{"rule_id":"1"}),("stock.tag.delete",{"tag_id":"1"}),
            ("notification.read",{"notification_id":"1"}),("notification.hide",{"notification_id":"1"}),
            ("remote.connection.delete",{"remote_connection_id":"1"}),
            ("remote.file.list",{"remote_connection_id":"1","path":"/"}),
            ("mail.account.delete",{"mail_account_id":"1"}),
            ("mail.widget.delete",{"widget_id":"11"}),
            ("widget.openai.get",{"widget_id":"21"}),
        ]:
            api(port,action,b,{**fields,"user_id":"42","owner_id":"42"},404)
        api(port,"calendar.source.delete",b,{"calendar_source_id":"1"},404,"not_found",
            endpoint="/calendar_source_api.php")
        # Mail MIME part requests must check both the Widget and its referenced account.
        mail={"widget_id":"11","mail_uid":"1","mail_folder":"INBOX","part_id":"1"}
        api(port,"mail.message.attachments",b,mail,404,"not_found")
        direct(port,b,"POST","/api_v1.php",404,{"action":"mail.message.attachment.download","csrf_token":b[1],**mail})
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("UPDATE ig_dashboard_widget SET widget_reference_id=1 WHERE widget_id=12")
        try:
            mail["widget_id"]="12"
            api(port,"mail.message.attachments",b,mail,404,"not_found")
            direct(port,b,"POST","/api_v1.php",404,{"action":"mail.message.attachment.download","csrf_token":b[1],**mail})
        finally:
            with sqlite3.connect(root/"fixture.sqlite") as db:
                db.execute("UPDATE ig_dashboard_widget SET widget_reference_id=2 WHERE widget_id=12")
        # Exercise additional valid-shaped requests before any external connection.
        with sqlite3.connect(root/"fixture.sqlite") as db:
            remote_before=db.execute("SELECT * FROM ig_remote_connection ORDER BY 1").fetchall()
            mail_before=db.execute("SELECT * FROM ig_mail_account ORDER BY 1").fetchall()
            files_before=db.execute("SELECT * FROM ig_user_file ORDER BY 1").fetchall()
        for action,fields in (
            ("remote.connection.test",{}),
            ("remote.permission.capabilities",{}),
            ("remote.file.mkdir",{"path":"/newdir"}),
            ("remote.file.move",{"from_path":"/secret.txt","to_path":"/renamed.txt"}),
            ("remote.file.delete",{"path":"/secret.txt"}),
            ("remote.file.chmod",{"path":"/secret.txt","mode":"644"}),
        ):
            api(port,action,b,{"remote_connection_id":"1","owner_id":"42",**fields},404,"not_found")
        for connection in ("imap","smtp"):
            api(port,"mail.account.test",b,{"mail_account_id":"1","connection":connection,"owner_id":"42"},404,"not_found")
        api(port,"mail.message.send",b,{"mail_account_id":"1","to":"fixture@example.invalid","subject":"fixture","body":"fixture","owner_id":"42"},404,"not_found")
        status,headers,_=call(port,"POST","/file-library.php",{"action":"delete","file_id":"1","csrf_token":b[1],"owner_id":"42"},b[0])
        check(status in (302,303) and "result=not_found" in headers.get("location",""),("foreign library delete",status,headers.get("location")))
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_remote_connection ORDER BY 1").fetchall()==remote_before,"foreign remote action changed connection")
            check(db.execute("SELECT * FROM ig_mail_account ORDER BY 1").fetchall()==mail_before,"foreign mail action changed account")
            check(db.execute("SELECT * FROM ig_user_file ORDER BY 1").fetchall()==files_before,"foreign library action changed file")
        # Count only the authenticated owner's saved articles, regardless of request filters.
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("INSERT INTO ig_content_stock (stock_id,stock_owner,stock_flag,stock_archived) VALUES (3,42,0,1)")
            db.execute("INSERT INTO ig_content_stock (stock_id,stock_owner,stock_flag) VALUES (4,99,1)")
        check(api(port,"stock.count",b,{"owner_id":"42","user_id":"42","archive":"archived"},200)["data"]=={"count":1},"Stock count leaked foreign or deleted rows")
        check(api(port,"stock.count",a,{"owner_id":"99"},200)["data"]=={"count":2},"Stock count omitted archived owned row")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("DELETE FROM ig_content_stock WHERE stock_id IN (3,4)")
        # Mixed owned/foreign IDs must not partially update even the owned row.
        api(port,"stock.state.list",b,{"stock_ids[]":["1","2"]},404,"not_found")
        api(port,"stock.state.bulk",b,{"stock_ids[]":["1","2"],"state":"important","value":"1"},404,"not_found")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT stock_important FROM ig_content_stock ORDER BY stock_id").fetchall()==[(0,),(0,)],"mixed bulk changed rows")
        api(port,"stock.state.bulk",b,{"stock_ids[]":["2"],"state":"important","value":"1"},200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT stock_important FROM ig_content_stock ORDER BY stock_id").fetchall()==[(0,),(1,)],"owned bulk changed foreign row")
        # Remote transfer crosses both connection and File Library boundaries.
        api(port,"remote.file.import",b,{"remote_connection_id":"1","path":"/secret.txt"},404,"not_found")
        api(port,"remote.file.export",b,{"remote_connection_id":"2","file_id":"1","path":"/secret.txt"},404,"not_found")
        direct(port,b,"POST","/remote_file_bulk_zip.php",404,{"csrf_token":b[1],"remote_connection_id":"1","path":"/","names[]":["secret.txt"]})
        # OPML export ignores forged owner and contains only the session owner's feed.
        opml=api(port,"opml.export",b,{"owner_id":"42"},200)["data"]["content"]
        check("example.invalid/99" in opml and "example.invalid/42" not in opml,"OPML leaked another owner's feed")
        status, imported=opml_multipart(port,b,opml)
        check(status==200 and imported.get("data",{}).get("added")==0 and imported.get("data",{}).get("duplicate",0)>0,"D5 real OPML HTTP reimport did not preserve duplicate behavior")
        print("PASS: D5 real multipart OPML upload and duplicate preservation")
        api(port,"calendar.transfer.export",b,{"scope":"single","source_id":"1"},404,"not_found")
        exported=api(port,"calendar.transfer.export",b,{"scope":"single","source_id":"2"},200)["data"]["ics"]
        check("CALENDAR_PRIVATE_99" in exported and "CALENDAR_PRIVATE_42" not in exported,"ICS leaked another owner's calendar")
        ics="BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:d3-ownership\r\nDTSTART;VALUE=DATE:20261128\r\nDTEND;VALUE=DATE:20261129\r\nSUMMARY:D3 fixture\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
        options={"ics":ics,"target":"existing","source_id":"1","mode":"add"}
        api(port,"calendar.transfer.preview",b,options,404,"not_found")
        # An A-issued preview cannot be applied by B even for a new calendar.
        options={"ics":ics,"target":"new","name":"D3 fixture","color":"blue","mode":"add"}
        token=api(port,"calendar.transfer.preview",a,options,200)["data"]["preview_token"]
        api(port,"calendar.transfer.import",b,{**options,"preview_token":token},409,"calendar_import_stale")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT COUNT(*) FROM ig_calendar_event").fetchone()[0]==0,"foreign ICS token changed events")
            check(db.execute("SELECT COUNT(*) FROM ig_calendar_source").fetchone()[0]==2,"foreign ICS token created calendar")
        print("PASS: D3 attachment ownership, mixed bulk atomicity, remote transfer and export/import isolation")
        # Additional D3: valid-shaped requests with forged owner or parent references.
        # Snapshot all targeted tables before and after rejected mutations.
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("INSERT INTO ig_dashboard_widget (widget_id,widget_owner,widget_type,widget_location,widget_flag,widget_width,widget_height,widget_style,widget_sort_order,widget_config) VALUES (31,42,'task',1,0,1,1,'success',10,'{}'),(32,42,'links',1,0,1,1,'success',20,'{}'),(33,42,'search',1,0,1,1,'success',30,'{}')")
            db.execute("INSERT INTO ig_calendar_event (calendar_event_id,calendar_event_owner,calendar_event_flag,calendar_event_source_id,calendar_event_title,calendar_event_start_date,calendar_event_end_date,calendar_event_note,calendar_event_color,calendar_event_all_day,calendar_event_repeat_type) VALUES (1,42,0,1,'CALENDAR_EVENT_PRIVATE_42','2026-11-28','2026-11-28','','blue',1,'none'),(2,99,0,2,'CALENDAR_EVENT_PRIVATE_99','2026-11-28','2026-11-28','','blue',1,'none')")
            tables=("content","feed_metadata","content_stock","dashboard_widget","memo","task","link_item","rss_rule","stock_tag","stock_tag_map","calendar_event","calendar_event_exception")
            before={t:db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall() for t in tables}
        identity="m1i:v1:"+"a"*64
        for action,fields,code in [
            ("feed.reader",{"content_id":"1","item_identity":identity},"not_found"),
            ("feed.reader.fulltext",{"content_id":"1","item_identity":identity},"not_found"),
            ("feed.reader",{"search_widget_id":"33","common_source_key":"a"*64,"item_identity":identity},"not_found"),
            ("feed.new.clear",{"content_id":"1"},"not_found"),
            ("feed.health.get",{"content_id":"1"},"not_found"),
            ("feed.health.recheck",{"content_id":"1"},"not_found"),
            ("feed.category.set",{"content_id":"1","category_path":"Changed"},"feed_not_found"),
            ("widget.memo.body.update",{"widget_id":"1","memo_body":"Changed","expected_sha256":"a"*64},"not_found"),
            ("widget.memo.duplicate",{"widget_id":"1","expected_revision":"a"*64},"not_found"),
            ("task.item.create",{"widget_id":"31","task_title":"Changed","task_priority":"normal"},"not_found"),
            ("task.item.update",{"task_id":"1","task_title":"Changed","task_priority":"normal"},"not_found"),
            ("task.item.toggle",{"task_id":"1","task_completed":"1"},"not_found"),
            ("link.item.create",{"widget_id":"32","link_title":"Changed","link_url":"https://example.invalid/"},"not_found"),
            ("link.item.update",{"link_id":"1","link_title":"Changed","link_url":"https://example.invalid/"},"not_found"),
            ("stock.tag.attach",{"stock_id":"2","tag_id":"1"},"not_found"),
            ("stock.tag.attach",{"stock_id":"1","tag_name":"Changed"},"not_found"),
            ("rss.rule.toggle",{"rule_id":"1","enabled":"1"},"not_found"),
            ("widget.search.fetch",{"widget_id":"33"},"not_found"),
            ("mail.message.reply.context",{"widget_id":"11","mail_uid":"1","mail_folder":"INBOX"},"not_found"),
            ("mail.widget.folders",{"widget_id":"11"},"not_found"),
        ]:
            api(port,action,b,{**fields,"owner_id":"42","user_id":"42"},404,code)
        api(port,"rss.rule.create",b,{"rule_name":"Changed","match_mode":"all","rule_action":"hide","scope_content_id":"1","conditions_json":'[{"field":"title","operator":"contains","value":"fixture"}]'},422,"validation_error")
        event={"calendar_event_title":"Changed","calendar_event_start_date":"2026-11-28","calendar_event_end_date":"2026-11-28","calendar_event_color":"blue","calendar_event_all_day":"1"}
        api(port,"calendar.event.update",b,{**event,"event_id":"1"},404,"not_found")
        api(port,"calendar.event.delete",b,{"event_id":"1"},404,"not_found")
        for prefix,endpoint in (("calendar.color","/calendar_color_api.php"),("calendar.recurrence","/calendar_recurrence_api.php")):
            api(port,prefix+".update",b,{**event,"event_id":"1"},404,"not_found",endpoint=endpoint)
            api(port,prefix+".create",b,{**event,"calendar_source_id":"1"},422,"validation_error",endpoint=endpoint)
            api(port,prefix+".update",b,{**event,"event_id":"2","calendar_source_id":"1"},422,"validation_error",endpoint=endpoint)
        for action in ("calendar.occurrence.cancel","calendar.occurrence.restore","calendar.occurrence.update"):
            api(port,action,b,{**event,"event_id":"1","original_occurrence_start_date":"2026-11-28","occurrence_revision":"a"*64},404,"not_found",endpoint="/calendar_recurrence_api.php")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for table,rows in before.items():
                check(db.execute("SELECT * FROM ig_"+table+" ORDER BY 1").fetchall()==rows,("rejected action modified table",table))
        # D3-R5: exercise actual subscription routes without remote traffic.
        source_api="/calendar_source_api.php"
        forged={"owner_id":"42","user_id":"42"}
        source_list=api(port,"calendar.source.list",b,forged,200,endpoint=source_api)
        source_json=json.dumps(source_list)
        check("CALENDAR_PRIVATE_99" in source_json and "CALENDAR_PRIVATE_42" not in source_json,"calendar source list owner isolation")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            sources_before=db.execute("SELECT * FROM ig_calendar_source ORDER BY 1").fetchall()
        api(port,"calendar.source.update",b,{**forged,"calendar_source_id":"1","calendar_source_name":"Changed","calendar_source_color":"blue"},404,"not_found",endpoint=source_api)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_calendar_source ORDER BY 1").fetchall()==sources_before,"foreign calendar source update changed data")
            db.execute("INSERT INTO ig_calendar_ics_subscription (ics_id,ics_owner,ics_name,ics_color,ics_url,ics_status,ics_last_checked_at) VALUES (1,42,'ICS_PRIVATE_42','blue','https://example.invalid/private42?token=SECRET42','pending',NULL),(2,99,'ICS_PRIVATE_99','blue','https://example.invalid/private99?token=SECRET99','pending',?)",(time.strftime("%Y-%m-%d %H:%M:%S"),))
            subscriptions_before=db.execute("SELECT * FROM ig_calendar_ics_subscription ORDER BY 1").fetchall()
            sources_before=db.execute("SELECT * FROM ig_calendar_source ORDER BY 1").fetchall()
        listed=api(port,"calendar.ics.list",b,forged,200,endpoint=source_api)
        raw=json.dumps(listed)
        check("ICS_PRIVATE_99" in raw and all(s not in raw for s in ("ICS_PRIVATE_42","SECRET42","SECRET99","private99")),"ICS list owner and URL secrecy")
        for action,fields in (("calendar.ics.update",{"ics_name":"Changed","ics_color":"blue","ics_url":"https://example.invalid/changed"}),("calendar.ics.delete",{}),("calendar.ics.refresh",{})):
            api(port,action,b,{**forged,"ics_id":"1",**fields},404,"not_found",endpoint=source_api)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_calendar_ics_subscription ORDER BY 1").fetchall()==subscriptions_before,"foreign ICS request changed subscription")
            check(db.execute("SELECT * FROM ig_calendar_source ORDER BY 1").fetchall()==sources_before,"ICS request changed sources")
        created_ics=api(port,"calendar.ics.create",b,{**forged,"ics_name":"D3 owned","ics_color":"blue","ics_url":"https://example.invalid/new?token=SECRET_NEW"},201,endpoint=source_api)
        created_id=created_ics["data"]["ics_id"]
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT ics_owner FROM ig_calendar_ics_subscription WHERE ics_id=?",(created_id,)).fetchone()==(99,),"ICS creation accepted forged owner")
        api(port,"calendar.ics.delete",b,{"ics_id":str(created_id)},200,endpoint=source_api)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_calendar_ics_subscription ORDER BY 1").fetchall()==subscriptions_before,"owned ICS lifecycle affected existing subscriptions")
        print("PASS: D3 valid-shaped foreign resource, parent and recurrence requests; rejected writes leave complete table snapshots unchanged")
        # D3-R6: same-name metadata and child resources remain owner-scoped.
        forged={"owner_id":"42","user_id":"42"}
        for content_id in ("1","2"):
            api(port,"feed.category.set",a if content_id=="1" else b,{"content_id":content_id,"category_path":"D3 shared"},200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("INSERT INTO ig_feed_keyword (keyword_id,keyword_owner,keyword_flag,keyword_value) VALUES (1,42,0,'D3 shared')")
            db.execute("INSERT INTO ig_rss_rule_condition (condition_rule_id,condition_order,condition_field,condition_operator,condition_value) VALUES (1,0,'title','contains','D3_PRIVATE_RULE')")
            tables=("content_stock","stock_tag","stock_tag_map","rss_rule","rss_rule_condition","feed_keyword")
            rss_before={t:db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall() for t in tables}
        api(port,"feed.category.rename",b,{**forged,"category_path":"D3 shared","new_category_path":"D3 renamed"},200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT category_path FROM ig_feed_metadata WHERE metadata_content_id IN (1,2) ORDER BY metadata_content_id").fetchall()==[("D3 shared",),("D3 renamed",)],"category rename crossed owners")
        api(port,"feed.category.delete",b,{**forged,"category_path":"D3 shared"},200)
        api(port,"feed.category.delete",b,{**forged,"category_path":"D3 renamed"},200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT category_path FROM ig_feed_metadata WHERE metadata_content_id IN (1,2) ORDER BY metadata_content_id").fetchall()==[("D3 shared",),("",)],"category delete crossed owners")
        api(port,"feed.keyword.delete",b,{**forged,"keyword_id":"1"},404,"not_found")
        api(port,"stock.state.update",b,{**forged,"stock_id":"1","state":"archived","value":"1"},404,"not_found")
        api(port,"stock.tag.rename",b,{**forged,"tag_id":"1","tag_name":"Changed"},404,"not_found")
        api(port,"stock.tag.detach",b,{**forged,"stock_id":"1","tag_id":"1"},404,"not_found")
        rule={"rule_id":"1","rule_name":"Changed","match_mode":"all","rule_action":"hide","scope_content_id":"2","conditions_json":'[{"field":"title","operator":"contains","value":"changed"}]'}
        api(port,"rss.rule.update",b,{**forged,**rule},404,"not_found")
        listed=api(port,"rss.rule.list",b,forged,200)
        check("D3_PRIVATE_RULE" not in json.dumps(listed) and "RULE_PRIVATE_42" not in json.dumps(listed),"foreign RSS rule leaked")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for t,rows in rss_before.items():
                check(db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall()==rows,("rejected RSS operation modified",t))
        listed=api(port,"opml.list",b,forged,200)
        check("example.invalid/99" in json.dumps(listed) and "example.invalid/42" not in json.dumps(listed),"OPML list crossed owners")
        # D3-R7: foreign widget IDs must not mutate any widget or child row.
        forged={"owner_id":"42","user_id":"42"}
        families={"clock":"clock","calculator":"calculator","blindspot":"blind_spot","calendar":"calendar",
                  "game":"game","task":"task","links":"links","search":"search","weather":"weather",
                  "sunmoon":"sun_moon","airquality":"air_quality","earthquake":"earthquake",
                  "healthprobe":"health_probe","x":"x_timeline"}
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for idx,kind in enumerate(families.values(),100):
                db.execute("INSERT INTO ig_dashboard_widget (widget_id,widget_owner,widget_type,widget_location,widget_flag,widget_width,widget_height,widget_style,widget_sort_order,widget_config) VALUES (?,42,?,3,0,1,1,'success',?,'{}')",(idx,kind,idx*10))
            db.execute("INSERT INTO ig_dashboard_widget (widget_id,widget_owner,widget_type,widget_location,widget_flag,widget_width,widget_height,widget_style,widget_sort_order,widget_config) VALUES (150,99,'clock',3,0,1,1,'success',10,'{}')")
            db.execute("INSERT INTO ig_notification (notification_id,notification_owner,notification_title,notification_due_at) VALUES (2,99,'NOTICE_PRIVATE_99','2020-01-01 00:00:00')")
            tables=("dashboard_widget","memo","task","link_item")
            widget_before={t:db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall() for t in tables}
        for idx,family in enumerate(families,100):
            api(port,"widget."+family+".delete",b,{**forged,"widget_id":str(idx)},404,"not_found")
        for family in ("allrss","infoboard"):
            api(port,"widget."+family+".delete",b,{**forged,"widget_id":"33"},404,"not_found")
            api(port,"widget."+family+".fetch",b,{**forged,"widget_id":"33"},404,"not_found")
        api(port,"widget.calculator.delete",b,{"widget_id":"150"},404,"not_found")
        api(port,"widget.reorder",b,{**forged,"widget_location":"3","previous_widget_ids":"[150,100]","widget_ids":"[100,150]"},409,"widget_order_conflict")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for t,rows in widget_before.items():
                check(db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall()==rows,("rejected widget request changed",t))
        api(port,"notification.readall",b,forged,200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT notification_read_at FROM ig_notification WHERE notification_id=1").fetchone()==(None,),"notification readall crossed owners")
            check(db.execute("SELECT notification_read_at FROM ig_notification WHERE notification_id=2").fetchone()[0] is not None,"owned notification not marked read")
        # D3-R8-2: camera lifecycle and private configuration, before any outbound fetch.
        camera={"widget_location":"3","widget_width":"1","widget_height":"1","widget_style":"success",
                "camera_title":"CAMERA_PRIVATE_42","camera_source_type":"snapshot",
                "camera_url":"https://example.invalid/camera42.jpg","camera_refresh_seconds":"60"}
        ca=api(port,"camera.widget.create",a,{**camera,"owner_id":"99","user_id":"99"},201)["data"]["widget_id"]
        cb=api(port,"camera.widget.create",b,{**camera,"camera_title":"CAMERA_PRIVATE_99",
               "camera_url":"https://example.invalid/camera99.jpg","owner_id":"42","user_id":"42"},201)["data"]["widget_id"]
        with sqlite3.connect(root/"fixture.sqlite") as db:
            camera_before=db.execute("SELECT * FROM ig_dashboard_widget WHERE widget_type='camera_video' ORDER BY widget_id").fetchall()
            check(db.execute("SELECT widget_owner FROM ig_dashboard_widget WHERE widget_id IN (?,?) ORDER BY widget_id",(ca,cb)).fetchall()==[(42,),(99,)],"camera create accepted forged owner")
        for session,own,foreign in ((a,"42","99"),(b,"99","42")):
            listed=api(port,"camera.widget.list",session,{"widget_location":"3","owner_id":foreign},200)
            raw=json.dumps(listed)
            check("CAMERA_PRIVATE_"+own in raw and "CAMERA_PRIVATE_"+foreign not in raw,"camera list crossed owners")
        api(port,"camera.widget.update",b,{**camera,"widget_id":str(ca),"owner_id":"42"},404,"not_found")
        api(port,"camera.widget.delete",b,{"widget_id":str(ca),"owner_id":"42"},404,"not_found")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_dashboard_widget WHERE widget_type='camera_video' ORDER BY widget_id").fetchall()==camera_before,"foreign camera mutation")
        api(port,"camera.widget.update",b,{**camera,"widget_id":str(cb),"camera_title":"Owned camera"},200)
        api(port,"camera.widget.delete",b,{"widget_id":str(cb)},200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_dashboard_widget WHERE widget_id=?",(ca,)).fetchone()==camera_before[0],"owned camera lifecycle changed foreign row")
        # Information endpoints must reject foreign widget before cache/provider access.
        for action,family in (("weather.forecast","weather"),("sunmoon.current","sunmoon"),
                ("airquality.current","airquality"),("earthquake.latest","earthquake"),
                ("x.timeline.fetch","x"),("blindspot.fetch","blindspot")):
            idx=100+list(families).index(family)
            api(port,action,b,{"widget_id":str(idx),"owner_id":"42"},404,"not_found")
        api(port,"calendar.month.list",b,{"widget_id":str(100+list(families).index("calendar")),
            "calendar_year":"2026","calendar_month":"11","owner_id":"42"},404,"not_found")
        # R8-2 continuation: valid-shaped widget changes and owner-bound creates.
        base={"widget_location":"3","widget_style":"success","widget_width":"1","widget_height":"1","owner_id":"42","user_id":"42"}
        configs={
            "clock":{"clock_title":"D3 clock","clock_hour_format":"24","clock_show_seconds":"1","clock_show_date":"1"},
            "calculator":{}, "blindspot":{}, "earthquake":{}, "healthprobe":{},
            "calendar":{"calendar_title":"D3 calendar","calendar_show_completed_tasks":"0"},
            "task":{"task_widget_title":"D3 task"}, "links":{"links_title":"D3 links"},
            "memo":{"memo_title":"D3 memo","memo_body":"D3 body","memo_format":"text"},
            "search":{"search_query":"fixture","search_scope":"owned","search_condition":"and","search_limit":"5"},
            "allrss":{"recent_limit":"5","recent_category_filter":"all"},
            "infoboard":{"info_board_feed_mode":"all","info_board_limit":"5","info_board_speed":"normal","info_board_show_summary":"0","info_board_summary_max":"100"},
            "weather":{"weather_title":"D3 weather","weather_location":"Tokyo","weather_forecast_days":"3"},
            "sunmoon":{"sun_moon_title":"D3 sun","sun_moon_location":"Tokyo"},
            "airquality":{"air_quality_title":"D3 air","air_quality_location":"Tokyo"},
            "x":{"x_title":"D3 X","x_username":"fixture","x_display_count":"5","x_show_replies":"0","x_show_reposts":"0"},
        }
        with sqlite3.connect(root/"fixture.sqlite") as db:
            tables=("dashboard_widget","memo","task","link_item")
            before={t:db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall() for t in tables}
        for family,config in configs.items():
            idx=1 if family=="memo" else 33 if family in ("allrss","infoboard") else 100+list(families).index(family)
            api(port,"widget."+family+".update",b,{**base,**config,"widget_id":str(idx)},404,"not_found")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for t,rows in before.items():
                check(db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall()==rows,("foreign widget update changed",t))
        for family,config in configs.items():
            if family in ("weather","sunmoon","airquality","x"):
                continue # Creation may require external provider configuration or lookup.
            created=api(port,"widget."+family+".create",b,{**base,**config},201)["data"]
            wid=created["widget_id"]
            with sqlite3.connect(root/"fixture.sqlite") as db:
                check(db.execute("SELECT widget_owner FROM ig_dashboard_widget WHERE widget_id=?",(wid,)).fetchone()==(99,),("forged widget owner",family))
                if family=="memo":
                    check(db.execute("SELECT m.memo_owner FROM ig_memo m JOIN ig_dashboard_widget w ON w.widget_reference_id=m.memo_id WHERE w.widget_id=?",(wid,)).fetchone()==(99,),"forged memo owner")
        # Exercise foreign IDs with actual matching subtypes, not just generic search rows.
        for family in ("allrss","infoboard"):
            wid=api(port,"widget."+family+".create",a,{**base,**configs[family]},201)["data"]["widget_id"]
            with sqlite3.connect(root/"fixture.sqlite") as db:
                row_before=db.execute("SELECT * FROM ig_dashboard_widget WHERE widget_id=?",(wid,)).fetchone()
                check(row_before is not None,"missing foreign subtype fixture")
            for operation in ("update","delete","fetch"):
                api(port,"widget."+family+"."+operation,b,{**base,**configs[family],"widget_id":str(wid)},404,"not_found")
            with sqlite3.connect(root/"fixture.sqlite") as db:
                check(db.execute("SELECT * FROM ig_dashboard_widget WHERE widget_id=?",(wid,)).fetchone()==row_before,("foreign subtype modified",family))
        api(port,"feed.keyword.create",b,{"keyword_value":"D3 R8 keyword","owner_id":"42","user_id":"42"},201)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT keyword_owner FROM ig_feed_keyword WHERE keyword_value='D3 R8 keyword'").fetchall()==[(99,)],"keyword create accepted forged owner")
            db.execute("INSERT INTO ig_user_conf (user_id,conf_style_tabname1) VALUES (42,'Private A'),(99,'Private B')")
            conf_before=db.execute("SELECT * FROM ig_user_conf WHERE user_id=42").fetchall()
        api(port,"tabs.update",b,{"owner_id":"42","user_id":"42",**{"conf_style_tabname"+str(i):"Tab "+str(i) for i in range(1,5)}},200)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_user_conf WHERE user_id=42").fetchall()==conf_before,"tabs update crossed owners")
            check(db.execute("SELECT conf_style_tabname1 FROM ig_user_conf WHERE user_id=99").fetchone()==("Tab 1",),"owned tabs not updated")
        # R8-2: mail parent ownership and account/connection update denial.
        forged={"owner_id":"42","user_id":"42"}
        mailcfg={"widget_location":"3","widget_width":"1","widget_height":"1","widget_style":"success",
                 "mail_title":"D3 mail","mail_item_limit":"5","mail_folder":"INBOX","mail_account_id":"1"}
        with sqlite3.connect(root/"fixture.sqlite") as db:
            tables=("dashboard_widget","mail_account","remote_connection")
            before={t:db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall() for t in tables}
        api(port,"mail.widget.create",b,{**forged,**mailcfg},422,"validation_error")
        api(port,"mail.widget.update",b,{**forged,**mailcfg,"widget_id":"12"},404,"not_found")
        api(port,"mail.widget.update",b,{**forged,**mailcfg,"widget_id":"11","mail_account_id":"2"},404,"not_found")
        for action in ("mail.widget.fetch","mail.widget.folder.update","mail.widget.message"):
            api(port,action,b,{**forged,"widget_id":"11","mail_folder":"INBOX","mail_uid":"1"},404,"not_found")
        listed=api(port,"mail.widget.list",b,{**forged,"widget_location":"0"},200)
        check("MAIL_PRIVATE_99" in json.dumps(listed) and "MAIL_PRIVATE_42" not in json.dumps(listed),"mail widget list crossed owners")
        api(port,"mail.account.update",b,{**forged,"mail_account_id":"1","display_name":"Changed",
            "host":"imap.example.com","port":"993","encryption":"ssl","username":"fixture","enabled":"1"},404,"not_found")
        api(port,"remote.connection.update",b,{**forged,"remote_connection_id":"1","name":"Changed",
            "protocol":"sftp","host":"example.invalid","port":"22","username":"fixture","auth_type":"password"},404,"not_found")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for t,rows in before.items():
                check(db.execute("SELECT * FROM ig_"+t+" ORDER BY 1").fetchall()==rows,("foreign mail/remote operation changed",t))
        # Core create operations bind owner from the authenticated session.
        created=api(port,"content.create",b,{**forged,"content_value":"https://example.invalid/r8-new","content_style":"success","content_location":"3","feed_item_limit":"auto"},201)["data"]["content_id"]
        stock=api(port,"stock.create",b,{**forged,"stock_data":"https://example.invalid/r8-stock","stock_title":"D3 stock"},201)["data"]["stock_id"]
        event=api(port,"calendar.event.create",b,{**forged,"calendar_event_title":"D3 event",
            "calendar_event_start_date":"2026-11-29","calendar_event_end_date":"2026-11-29"},201)["data"]["event_id"]
        with sqlite3.connect(root/"fixture.sqlite") as db:
            for table,key,owner,idx in (("content","content_id","content_owner",created),("content_stock","stock_id","stock_owner",stock),("calendar_event","calendar_event_id","calendar_event_owner",event)):
                check(db.execute(f"SELECT {owner} FROM ig_{table} WHERE {key}=?",(idx,)).fetchone()==(99,),("forged create owner",table))
            db.execute("INSERT INTO ig_feed_health (health_content_id) VALUES (1),(2)")
        health=api(port,"feed.health.list",b,forged,200)["data"]["health"]
        check([row["content_id"] for row in health]==[2],"feed health list crossed owners")
        widgets=api(port,"widget.list",b,{**forged,"widget_location":"0"},200)["data"]["widgets"]
        check(any(w["widget_id"]==2 for w in widgets) and all(w["widget_id"]!=1 for w in widgets),"widget list crossed owners")
        # Final D3 calendar reads: same-month recurring events, forged owner selectors.
        import datetime
        # Use the endpoint's own application date, not the CI runner's timezone.
        # Tomorrow also keeps the fixture in the upcoming window across midnight.
        application_today=api(port,"calendar.upcoming.list",b,forged,200,endpoint="/calendar_recurrence_api.php")["data"]["today"]
        today=datetime.date.fromisoformat(application_today)+datetime.timedelta(days=1)
        day=today.isoformat()
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("UPDATE ig_calendar_event SET calendar_event_start_date=?,calendar_event_end_date=?,calendar_event_repeat_type='daily' WHERE calendar_event_id=?",(day,day,event))
            db.execute("UPDATE ig_calendar_event SET calendar_event_repeat_until=? WHERE calendar_event_id=?",(day,event))
            foreign=db.execute("SELECT calendar_event_id FROM ig_calendar_event WHERE calendar_event_owner=42 AND calendar_event_flag=0 LIMIT 1").fetchone()[0]
            db.execute("UPDATE ig_calendar_event SET calendar_event_start_date=?,calendar_event_end_date=?,calendar_event_repeat_type='daily',calendar_event_repeat_until=? WHERE calendar_event_id=?",(day,day,day,foreign))
        for action,endpoint,key in (
            ("calendar.color.list","/calendar_color_api.php","colors"),
            ("calendar.event.meta.list","/calendar_color_api.php","events"),
            ("calendar.recurrence.list","/calendar_recurrence_api.php","events"),
            ("calendar.upcoming.list","/calendar_recurrence_api.php","events"),
        ):
            result=api(port,action,b,{**forged,"calendar_year":str(today.year),"calendar_month":str(today.month)},200,endpoint=endpoint)["data"][key]
            ids={row["event_id"] for row in result}
            check(event in ids and foreign not in ids,("calendar list owner isolation",action,ids))
        # Configured GPT owner cannot read the other account's row either.
        api(port,"widget.openai.get",a,{"widget_id":"22"},404,"not_found")
        for action,field,marker in (("mail.account.list","accounts","MAIL_PRIVATE_"),("remote.connection.list","connections","REMOTE_PRIVATE_")):
            obj=api(port,action,b,{"owner_id":"42"},200)
            raw=json.dumps(obj,ensure_ascii=False)
            check(marker+"99" in raw and marker+"42" not in raw,("list ownership",action,raw))
        for path in ("/file_content.php?id=1&mode=download","/file_preview_api.php?id=1&mode=detail",
                     "/remote_file_content.php?remote_connection_id=1&path=%2Fsecret.txt",
                     "/remote_file_preview_api.php?remote_connection_id=1&path=%2Fsecret.txt&mode=text",
                     "/remote_file_editor_api.php?remote_connection_id=1&path=%2Fsecret.txt"):
            direct(port,b,"GET",path,404)
        with sqlite3.connect(root/"fixture.sqlite") as db:
            session_id=db.execute("SELECT auth_session_id FROM ig_auth_session WHERE auth_session_user_id=42 ORDER BY auth_session_id DESC LIMIT 1").fetchone()[0]
        api(port,"account.session.revoke",b,{"session_id":str(session_id)},403,"current_password_invalid")
        api(port,"account.session.revoke",b,{"session_id":str(session_id),"current_password":"fixture-session-password"},404,"session_not_found")
        api(port,"account.session.revoke",b,{"session_id":str(session_id)+"x","current_password":"fixture-session-password"},422,"validation_error")
        api(port,"x.config.status",a,expected=200)
        other_a=login(port,"a")
        api(port,"account.session.revoke_others",a,expected=403,code="current_password_invalid")
        api(port,"account.session.revoke_others",a,{"current_password":"wrong-fixture-password"},403,"current_password_invalid")
        api(port,"x.config.status",other_a,expected=200)
        api(port,"account.session.revoke_others",a,{"current_password":"fixture-session-password"},expected=200)
        api(port,"x.config.status",other_a,expected=401,code="unauthenticated")
        api(port,"x.config.status",a,expected=200)
        api(port,"x.config.status",b,expected=200)
        # Account operations must ignore forged owner selectors and reject invalid credentials.
        with sqlite3.connect(root/"fixture.sqlite") as db:
            account_before=db.execute("SELECT * FROM ig_user_info ORDER BY user_id").fetchall()
        forged={"user_id":"42","owner_id":"42"}
        api(port,"account.email.update",b,{**forged,"new_email":"changed@example.invalid","current_password":"wrong-fixture-password"},403,"current_password_invalid")
        api(port,"account.password.update",b,{**forged,"current_password":"wrong-fixture-password","new_password":"New-fixture-password-2026!","new_password_confirmation":"New-fixture-password-2026!"},403,"current_password_invalid")
        api(port,"account.security.totp.disable",b,forged,403,"step_up_required")
        api(port,"account.totp.begin",b,forged,403,"current_password_invalid")
        api(port,"account.totp.provisioning",b,forged,409,"totp_not_pending")
        api(port,"account.totp.confirm",b,{**forged,"code":"123456"},409,"totp_not_pending")
        api(port,"account.totp.recovery.generate",b,{**forged,"code":"123456"},409,"totp_not_enabled")
        api(port,"account.security.stepup.verify",b,{**forged,"current_password":"wrong-fixture-password","factor_type":"totp","factor_code":"123456"},409,"totp_not_enabled")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_user_info ORDER BY user_id").fetchall()==account_before,"rejected account requests changed user records")
            check(db.execute("SELECT COUNT(*) FROM ig_auth_totp").fetchone()[0]==0,"rejected account requests created TOTP state")
            check(db.execute("SELECT COUNT(*) FROM ig_auth_recovery_code").fetchone()[0]==0,"rejected account requests created recovery state")
        # Real loopback HTTP + SQLite state (synthetic credentials only). Exercise
        # the new MFA reauthentication boundary and actual secret/code lifecycle.
        pw={"current_password":"fixture-session-password"}
        wrong={"current_password":"wrong-fixture-password"}
        mfa_api(port,"account.totp.begin",a,wrong,403,"current_password_invalid")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT COUNT(*) FROM ig_auth_totp").fetchone()[0]==0,"wrong password created enrollment")
        started=mfa_api(port,"account.totp.begin",a,pw,200)["data"]
        check(started.get("state")=="pending" and "secret" not in started,"begin must not return provisioning secret")
        mfa_api(port,"account.totp.provisioning",a,{},403,"current_password_invalid")
        mfa_api(port,"account.totp.provisioning",a,wrong,403,"current_password_invalid")
        mfa_api(port,"account.totp.provisioning",b,{**pw,"user_id":"42","owner_id":"42"},409,"totp_not_pending")
        # A separately logged-in owner session must independently prove the password.
        owner_resume=login(port,"a")
        mfa_api(port,"account.totp.provisioning",owner_resume,{},403,"current_password_invalid")
        provision=mfa_api(port,"account.totp.provisioning",owner_resume,pw,200)["data"]
        secret=base64.b32decode(provision["secret"])
        check(len(secret)==20 and provision["otpauth_uri"].startswith("otpauth://totp/"),"fixture provisioning shape")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            pending=db.execute("SELECT auth_totp_user_id,auth_totp_secret,auth_totp_enabled_at,auth_totp_last_used_step FROM ig_auth_totp").fetchall()
        check(len(pending)==1 and pending[0][0]==42 and pending[0][2] is None and pending[0][3] is None,"owner pending state")
        check(provision["secret"] not in pending[0][1],"plaintext secret stored")
        step=int(time.time())//30
        code=fixture_totp(secret,step)
        mfa_api(port,"account.totp.confirm",a,{"code":code},403,"current_password_invalid")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT auth_totp_enabled_at,auth_totp_last_used_step FROM ig_auth_totp").fetchone()==(None,None),"missing password enabled MFA")
        # Recompute immediately before the positive request; the existing window
        # permits an adjacent step and the subsequent code is strictly newer.
        step=int(time.time())//30
        code=fixture_totp(secret,step)
        mfa_api(port,"account.totp.confirm",a,{**pw,"code":code},200)
        mfa_api(port,"account.totp.provisioning",a,pw,409,"totp_already_enabled")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            enabled=db.execute("SELECT auth_totp_enabled_at,auth_totp_last_used_step FROM ig_auth_totp").fetchone()
        check(enabled[0] is not None and enabled[1]>=step-1,"MFA enabled and factor consumed")
        next_step=max(int(time.time())//30,enabled[1]+1)
        next_code=fixture_totp(secret,next_step)
        # Rare adjacent collision: use next valid time step only if necessary.
        if next_code==code:
            next_step+=1
            remaining=max(0,next_step*30-time.time()-29)
            if remaining>0: time.sleep(min(remaining+0.1,31))
            next_code=fixture_totp(secret,next_step)
        mfa_api(port,"account.totp.recovery.generate",a,{**wrong,"code":next_code},403,"current_password_invalid")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT auth_totp_last_used_step FROM ig_auth_totp").fetchone()[0]==enabled[1],"wrong password consumed factor")
            check(db.execute("SELECT COUNT(*) FROM ig_auth_recovery_code").fetchone()[0]==0,"wrong password generated codes")
        recovery=mfa_api(port,"account.totp.recovery.generate",a,{**pw,"code":next_code},200)["data"]
        codes=recovery["recovery_codes"]
        check(len(codes)==10 and len(set(codes))==10 and recovery["remaining"]==10,"ten unique recovery codes")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            code_rows=db.execute("SELECT auth_recovery_code_user_id,auth_recovery_code_hash,auth_recovery_code_used_at FROM ig_auth_recovery_code ORDER BY auth_recovery_code_id").fetchall()
        check(len(code_rows)==10 and all(row[0]==42 and re.fullmatch("[a-f0-9]{64}",row[1]) and row[2] is None for row in code_rows),"owner-scoped hashed recovery storage")
        mfa_api(port,"account.totp.recovery.generate",a,{**pw,"code":next_code},403,"totp_code_invalid")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT auth_recovery_code_user_id,auth_recovery_code_hash,auth_recovery_code_used_at FROM ig_auth_recovery_code ORDER BY auth_recovery_code_id").fetchall()==code_rows,"replay replaced recovery set")
        print("PASS: D5 real HTTP MFA password checks, owner-scoped pending QR, no-store, factor replay and hashed recovery state")
        # Disabled account with a previously valid session must be rejected on next request.
        with sqlite3.connect(root/"fixture.sqlite") as db:
            db.execute("UPDATE ig_user_info SET user_flag=1 WHERE user_id=99")
            for table,flag,key in (("content","content_flag","content_id"),("content_stock","stock_flag","stock_id"),
                ("dashboard_widget","widget_flag","widget_id"),("remote_connection","remote_connection_flag","remote_connection_id"),
                ("mail_account","mail_account_flag","mail_account_id"),("task","task_flag","task_id"),
                ("link_item","link_flag","link_id"),("rss_rule","rule_flag","rule_id"),
                ("stock_tag","tag_flag","tag_id"),("calendar_source","calendar_source_flag","calendar_source_id")):
                check(db.execute(f"SELECT {flag} FROM ig_{table} WHERE {key}=1").fetchone()[0]==0,("foreign mutation",table))
            check(db.execute("SELECT notification_read_at,notification_hidden_at FROM ig_notification WHERE notification_id=1").fetchone()==(None,None),"foreign notification changed")
        api(port,"x.config.status",b,expected=401,code="unauthenticated")
        check(call(port,"GET","/expire",cookie=a[0])[0]==200,"expire fixture")
        api(port,"x.config.status",a,expected=401,code="unauthenticated")
        print("PASS: D3 allowed features retain owner checks, foreign writes unchanged, disabled/expired sessions rejected")
    finally: stop(proc)
    with sqlite3.connect(root/"fixture.sqlite") as db:
        db.execute("UPDATE ig_user_info SET user_flag=0 WHERE user_id=99")
    for policy,allowed in (("none",False),("",False),("42,bad",False),("42,99",True)):
        proc,port=start(root,policy)
        try:
            a=login(port,"a")
            for action in ("mail.account.list","remote.connection.list"):
                api(port,action,a,expected=200 if allowed else 403,code=None if allowed else "feature_forbidden")
        finally: stop(proc)
    # The HTML upload/delete form must share the same owner budget as the JSON endpoint.
    proc,port=start(root,"*",enable_rate=True)
    try:
        a=login(port,"a")
        for _ in range(2):
            api(port,"feed.fake",a,expected=400,code="unknown_action")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            before=db.execute("SELECT * FROM ig_user_file ORDER BY 1").fetchall()
        for fields in ({"action":"upload"},{"action":"delete","file_id":"1"}):
            status,headers,body=call(port,"POST","/file-library.php",{**fields,"csrf_token":a[1]},a[0])
            check(status==429 and 1<=int(headers.get("retry-after","0"))<=60 and "操作回数が上限" in body,"File Library HTML form bypassed shared budget")
            check("no-store" in headers.get("cache-control",""),"rate-limited form response is cacheable")
        with sqlite3.connect(root/"fixture.sqlite") as db:
            check(db.execute("SELECT * FROM ig_user_file ORDER BY 1").fetchall()==before,"rate-limited HTML form changed files")
        print("PASS: D5 HTML File Library upload/delete share API budget and preserve files")
    finally: stop(proc)
print("D3_AUTHORIZATION "+json.dumps({"action_rows":len(ROWS),**COUNTS},sort_keys=True))
