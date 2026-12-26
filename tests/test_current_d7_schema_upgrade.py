#!/usr/bin/env python3
"""Full-schema synthetic migration/restore, inside the D4 isolated socket server.

Never run against an existing or production database. All values are synthetic
type-compatible sentinels; feature-level behavior is covered separately.
"""
from pathlib import Path
import hashlib
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SOCKET = Path(sys.argv[1]).resolve()
WORK = Path(sys.argv[2]).resolve()
BASELINE = Path(sys.argv[3]).resolve()
assert WORK.parent == Path("/tmp") and WORK.name.startswith("rss-transfer-mariadb.")
assert SOCKET == WORK / "db.sock" and SOCKET.is_socket()
assert (WORK / "data").is_dir() and (WORK / "db.pid").is_file()
assert "'1.55.1'" in (BASELINE / "app/version.php").read_text()
DBS = {"rss_d7_old", "rss_d7_fresh", "rss_d7_rollback"}
CLIENT = ["mariadb", "--no-defaults", "--protocol=SOCKET", "--socket=" + str(SOCKET), "-u", "root",
          "--default-character-set=utf8mb4", "--batch", "--raw", "--skip-column-names"]
DUMP = ["mariadb-dump", "--no-defaults", "--protocol=SOCKET", "--socket=" + str(SOCKET), "-u", "root",
        "--default-character-set=utf8mb4", "--single-transaction", "--skip-lock-tables"]
def run(sql, db=None):
    assert db is None or db in DBS
    result = subprocess.run(CLIENT + ([db] if db else []),
                            input=sql.encode("utf-8") if isinstance(sql,str) else sql,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=60)
    if result.returncode:
        # Only synthetic inputs; do not print SQL or data.
        raise RuntimeError("Isolated MariaDB client failed (exit %d)" % result.returncode)
    return result.stdout
def rows(sql, db=None):
    return [line.split("\t") for line in run(sql, db).decode("utf-8").splitlines()]
def ident(s):
    assert re.fullmatch(r"[a-zA-Z_][a-zA-Z_0-9]*", s), s
    return chr(96) + s + chr(96)
def lit(s):
    return "CONVERT(0x" + s.encode("utf-8").hex() + " USING utf8mb4)"
def tables(db):
    return [r[0] for r in rows("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME",db)]
def columns(db,t):
    return rows("SELECT COLUMN_NAME, DATA_TYPE, IFNULL(CHARACTER_MAXIMUM_LENGTH,0), IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=" + lit(t) + " ORDER BY ORDINAL_POSITION",db)
def schema(db):
    # SHOW CREATE includes the column definitions, indexes, charset, engine
    # and table comments. Ignore auto-increment counters, not actual schema.
    return {t:re.sub(rb" AUTO_INCREMENT=\d+",b"",run("SHOW CREATE TABLE "+ident(t),db)) for t in tables(db)}
def fingerprints(db, projection=None):
    result={}
    for t in tables(db):
        names=projection[t] if projection is not None else [c[0] for c in columns(db,t)]
        expr=["IF("+ident(n)+" IS NULL,'N',CONCAT('V',HEX(CAST("+ident(n)+" AS BINARY))))" for n in names]
        data=run("SELECT "+",".join(expr)+" FROM "+ident(t),db).splitlines()
        result[t]=(len(data),hashlib.sha256(b"\n".join(sorted(data))).hexdigest())
    return result
def value(name, typ, size, nullable, n):
    if name=="ics_url":
        url="https://calendar.example.test/fixture/"+str(n)+"?key="
        return lit(url+"x"*(2048-len(url)))
    if nullable=="YES" and n==1:
        return "NULL"
    if typ in {"bigint","int","smallint","tinyint"}:
        return str(n)
    if typ=="datetime":
        return "'2026-01-0%d 12:34:56'" % n
    if typ=="date":
        return "'2026-01-0%d'" % n
    if typ=="time":
        return "'12:34:0%d'" % n
    if typ in {"char","varchar","text","mediumtext","varbinary"}:
        s=("fixture%d" % n)
        # Preserve UTF-8 in known Unicode columns; ASCII-only fields remain ASCII.
        if name in {"memo_body","memo_title","calendar_event_note","ics_raw","stock_title","file_original_name"}:
            s+=" 日本語"
        if name=="widget_config":
            s='{"fixture":%d}' % n
        if name=="file_original_name":
            s+=".txt"
        return lit(s[:int(size)] if int(size)>0 else s)
    raise AssertionError("Unhandled fixture type "+typ)

# Fixed DB names and strict CREATE (no IF NOT EXISTS) prevent reuse.
run(";".join("CREATE DATABASE "+ident(db)+" CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" for db in sorted(DBS))+";")
old="rss_d7_old"; fresh="rss_d7_fresh"; rollback="rss_d7_rollback"
run((BASELINE/"database/schema.sql").read_bytes(),old)
run((ROOT/"database/schema.sql").read_bytes(),fresh)
assert len(tables(old))==30 and tables(old)==tables(fresh)
original_schema=schema(old)
for t in tables(old):
    c=columns(old,t)
    names=",".join(ident(row[0]) for row in c)
    vals=["("+",".join(value(*row,n) for row in c)+")" for n in (1,2)]
    run("INSERT INTO "+ident(t)+" ("+names+") VALUES "+",".join(vals),old)
original_columns={t:[c[0] for c in columns(old,t)] for t in tables(old)}
original_rows=fingerprints(old)
assert len(original_rows)==30 and all(count==2 for count,_ in original_rows.values())
snapshot=subprocess.check_output(DUMP+[old],stderr=subprocess.PIPE,timeout=60)
assert snapshot and len(snapshot)<4*1024*1024
migration=(ROOT/"database/migrations/039_v1_56_ics_url_capacity.sql").read_text()
assert migration.count("SET @table_prefix = 'ig_';")==1
migration=migration.replace("SET @table_prefix = 'ig_';","SET @table_prefix = 'rss_';")
for _ in range(2):
    run(migration,old)
    assert fingerprints(old)==original_rows, "Migration changed pre-existing fixture data"
status_migration=(ROOT/"database/migrations/040_calendar_status.sql").read_text()
assert status_migration.count("SET @table_prefix = 'ig_';")==1
status_migration=status_migration.replace("SET @table_prefix = 'ig_';","SET @table_prefix = 'rss_';")
expected=schema(fresh)
for _ in range(2):
    run(status_migration,old)
    assert fingerprints(old,original_columns)==original_rows, "Migration 040 changed pre-existing fixture data"
    assert run("SELECT COUNT(*) FROM rss_calendar_event WHERE calendar_event_status='confirmed' AND calendar_event_status_before_cancel IS NULL AND calendar_event_resumed_at IS NULL",old).strip()==b"2"
    assert run("SELECT COUNT(*) FROM rss_calendar_event_exception WHERE calendar_event_exception_status IS NULL AND calendar_event_exception_status_before_cancel IS NULL AND calendar_event_exception_resumed_at IS NULL",old).strip()==b"2"
    upgraded=schema(old)
    assert upgraded.keys()==expected.keys()
    mismatch=[t for t in upgraded if upgraded[t]!=expected[t]]
    assert not mismatch, "Upgraded schema differs from fresh schema in " + ", ".join(mismatch)
upgraded_rows=fingerprints(old)
print("PASS: D7 actual V1.55.1 schema, 30 tables / 60 rows preserved after repeated Migrations 039 and 040; matches fresh install")
# New writes can exceed the old URL capacity. This deliberately demonstrates
# why a coordinated restore, rather than blindly narrowing a column, is needed.
run("UPDATE rss_calendar_ics_subscription SET ics_url=REPEAT('x',4096) WHERE ics_id=1",old)
assert run("SELECT OCTET_LENGTH(ics_url) FROM rss_calendar_ics_subscription WHERE ics_id=1",old).strip()==b"4096"
assert fingerprints(old)!=upgraded_rows
run(snapshot,rollback)
assert schema(rollback)==original_schema, "Rollback schema differs from baseline"
assert fingerprints(rollback)==original_rows, "Rollback row values differ from baseline"
print("PASS: D7 isolated pre-upgrade snapshot restore preserves 30 tables / 60 rows and original column capacity")
print("PASS: D7 full-schema synthetic upgrade/rollback; no provider traffic or production database")
