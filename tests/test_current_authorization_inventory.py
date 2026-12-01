#!/usr/bin/env python3
"""D3: reconcile the committed exact action inventory with current dispatch declarations.
Lexical source contract, not a PHP parser or a proof of downstream authorization.
"""
import csv
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ACTION = r"[a-z]+(?:\.[a-z_]+)+"
rows = list(csv.DictReader((ROOT / "docs/v1.56.0-d3-action-inventory.tsv").open(), delimiter="\t"))
expected = {(r["endpoint"], r["action"]) for r in rows}
assert len(expected) == len(rows), "duplicate action inventory row"
actual = set()
api = "public/api_v1.php"

def read(path):
    return (ROOT / path).read_text()

def add(endpoint, action):
    assert re.fullmatch(ACTION, action), action
    actual.add((endpoint, action))

# Explicit dispatchers, including nested feed/category and OPML dispatch.
for path in ("app/api.php", "public/api_v1.php", "app/api/feed_category.php",
             "app/api/opml.php", "app/api/account_session.php", "app/api/account_security.php",
             "app/api/account_totp.php", "app/stock_state.php", "app/camera_video.php",
             "app/api/info_board.php", "app/api/all_rss_recent.php", "app/remote_file/remote_api.php"):
    for match in re.finditer(r"((?:'" + ACTION + r"'\s*,\s*)*'" + ACTION + r"')\s*=>\s*[a-z_]\w*\(", read(path)):
        for action in re.findall(r"'([^']+)'", match[1]):
            if path == api and not action.startswith("mail."):
                continue
            add(api, action)
# Direct special branches (the outer API prefix routes are not actions).
for action in re.findall(r"\$action === '(mail\.(?:oauth|message)\.[a-z.]+)'", read(api)):
    add(api, action)
for action in re.findall(r"\$action === '(mail\.widget\.[a-z.]+)'", read("app/mail/mail_widget.php")):
    add(api, action)
# GPT has an explicit action allowlist plus the article/create branches.
for action in re.findall(r"'(widget\.openai\.[a-z.]+)'", read("app/api/openai_widget.php")):
    add(api, action)
for path in ("public/calendar_color_api.php", "public/calendar_recurrence_api.php", "public/calendar_source_api.php"):
    whitelist = re.search(r"if \(!in_array\(\$action,\s*\[([\s\S]*?)\], true\)\)", read(path))
    assert whitelist, path + " explicit action whitelist not found"
    for action in re.findall(r"'([^']+)'", whitelist[1]):
        add(path, action)
assert expected == actual, ("unlisted source actions", sorted(actual-expected), "stale inventory actions", sorted(expected-actual))
for row in rows:
    action=row["action"]
    capability=next((value for prefix,value in (("mail.","mail"),("remote.","remote"),("widget.openai.","openai")) if action.startswith(prefix)), "core")
    assert row["capability"] == capability, (action,row["capability"],capability)
print(f"PASS: D3 action inventory matches all {len(actual)} explicit source routes; capability classification matches")


# D7: reconcile the independent trace and table classification. This is a
# lexical coverage check, not evidence that every downstream branch was run.
with (ROOT / "docs/v1.56.0-d3-ownership-trace.tsv").open() as handle:
    trace = list(csv.DictReader(handle, delimiter="\t"))
trace_keys = {(row["endpoint"], row["action"]) for row in trace}
assert len(trace) == len(trace_keys) and trace_keys == actual, "ownership trace drift"
assert all(row["ownership_boundary"] and row["verification_scope"] for row in trace)
print(f"PASS: D7 ownership trace reconciled for {len(trace_keys)} action keys")
schema_tables = set(re.findall(r"^SET @t_[a-z_]+ = CONCAT\('\x60', @table_prefix, '([a-z_]+)\x60'\);$", read("database/schema.sql"), re.M))
classified = set(re.findall(r"^\| ([a-z_]+) \| [HPO/]+ \|", read("docs/v1.56.0-d4-a-audit.md"), re.M))
assert len(schema_tables) == 30 and schema_tables == classified, ("D7 table classification drift", schema_tables - classified, classified - schema_tables)
print("PASS: D7 all 30 schema tables have data classification")
