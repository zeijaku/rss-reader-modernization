#!/usr/bin/env python3
"""Real API boundary integration without production data or external services."""
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]


def call(port, method, fields=None, cookie="", endpoint="/api_v1.php"):
    path = endpoint + "?unused=PRIVATE_CANARY" if fields is not None else "/__test_login"
    body = urlencode(fields) if fields is not None else None
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    if cookie:
        headers["Cookie"] = cookie
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        conn.request(method, path, body, headers)
        response = conn.getresponse()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read().decode()
    finally:
        conn.close()


with tempfile.TemporaryDirectory(prefix="rss-comm-http-") as tmp:
    root = Path(tmp)
    shutil.copytree(ROOT / "app", root / "app")
    (root / "config").mkdir()
    shutil.copy2(ROOT / "config/common_feeds.php", root / "config/common_feeds.php")
    (root / "public").mkdir()
    shutil.copy2(ROOT / "public/api_v1.php", root / "public/api_v1.php")
    shutil.copy2(ROOT / "public/calendar_color_api.php", root / "public/calendar_color_api.php")
    (root / "var/log").mkdir(parents=True)
    (root / "var/session").mkdir()
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(("APP_", "DB_", "RSS_", "AUTH_", "SESSION_", "REGISTRATION_"))}
    env.update({"APP_ENV": "testing", "APP_DEBUG": "false", "APP_COMM_LOG_ENABLED": "true",
                "APP_HASH_KEY": "0123456789abcdef" * 4, "DB_DRIVER": "sqlite",
                "DB_SQLITE_PATH": str(root / "fixture.sqlite"),
                "RSS_RUNTIME_TEST_ROOT": str(root), "APP_API_RATE_LIMIT_ENABLED": "false"})
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proc = subprocess.Popen(["php", "-S", f"127.0.0.1:{port}", str(ROOT / "tests/api_http_router.php")],
                            cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(80):
            try:
                status, headers, csrf = call(port, "GET")
                if status == 200 and re.fullmatch("[a-f0-9]{64}", csrf.strip()):
                    break
            except OSError:
                time.sleep(0.05)
        else:
            raise AssertionError("fixture did not start")
        cookie = headers["set-cookie"].split(";", 1)[0]
        ids = {}
        cases = [
            ({"action": "x.config.status"}, "", 401, "unauthenticated"),
            ({"action": "x.config.status", "csrf_token": "PRIVATE_CANARY"}, cookie, 403, "csrf_invalid"),
            ({"action": "private.canary", "csrf_token": csrf.strip()}, cookie, 400, "unknown_action"),
            ({"action": "feed.fetch", "csrf_token": csrf.strip(), "content_id": "PRIVATE_CANARY"},
             cookie, 422, "validation_error"),
            ({"action": "x.config.status", "csrf_token": csrf.strip()}, cookie, 200, "none"),
        ]
        for fields, auth, expected, error in cases:
            status, headers, body = call(port, "POST", fields, auth)
            assert status == expected, (expected, status)
            response = json.loads(body)
            assert response["ok"] is (expected == 200)
            if error != "none":
                assert response["error"]["code"] == error
            ref = headers["x-request-id"]
            assert re.fullmatch("[a-f0-9]{24}", ref) and ref not in ids
            ids[ref] = (status, error)
        status, headers, body = call(port, "POST", {"action":"calendar.color.list"}, "", "/calendar_color_api.php")
        assert status == 401 and json.loads(body)["error"]["code"] == "unauthenticated"
        direct_ref = headers["x-request-id"]
        assert re.fullmatch("[a-f0-9]{24}", direct_ref) and direct_ref not in ids
        ids[direct_ref] = (401, "unclassified")
        log = root / "var/log/communication/requests-0.log"
        for _ in range(80):
            if log.is_file() and len(log.read_text().splitlines()) >= len(ids):
                break
            time.sleep(0.05)
        raw = log.read_text()
        assert "PRIVATE_CANARY" not in raw and csrf.strip() not in raw and cookie not in raw
        rows = [json.loads(line) for line in raw.splitlines()]
        assert len(rows) == len(ids)
        for row in rows:
            is_direct = row["request_id"] == direct_ref
            expected, error = ids.pop(row["request_id"])
            assert row["status"] == expected and row["error"] == error
            assert row["outcome"] == ("http_failure" if is_direct else ("success" if expected == 200 else "failure"))
            if is_direct:
                assert row["action"] == "http.calendar_color"
            assert row["elapsed_ms"] >= 0
        assert not ids
        print("PASS: D1 real HTTP API metadata and request correlation")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
