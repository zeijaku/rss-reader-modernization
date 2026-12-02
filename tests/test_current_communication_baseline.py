#!/usr/bin/env python3
"""D1 reproducible synthetic HTTP/feed-engine baseline. No external network or production DB."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed, wait, FIRST_COMPLETED
import http.client
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]


def pct(values, q):
    return round(sorted(values)[math.ceil(q * len(values)) - 1], 3) if values else None


def request(port, fields=None):
    start = time.perf_counter()
    path = "/ready" if fields is None else "/fixture?" + urlencode(fields)
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    try:
        conn.request("GET", path)
        resp = conn.getresponse()
        data = resp.read()
        return resp.status, resp.getheader("X-Request-ID"), (json.loads(data) if fields else data), (
            time.perf_counter() - start) * 1000
    finally:
        conn.close()


def run_mode(root, enabled, repetitions, max_per_user=0, card_counts=(1, 5, 10, 20),
             source_root=ROOT, legacy=False, measure=False):
    (root / "var/log").mkdir(parents=True)
    (root / "var/cache/feed").mkdir(parents=True)
    shutil.copytree(source_root / "app", root / "app")
    shutil.copytree(source_root / "config", root / "config", ignore=shutil.ignore_patterns("local.php", ".env"))
    env = {k:v for k,v in os.environ.items()
           if not k.startswith(("APP_", "DB_", "AUTH_", "RSS_", "PHP_CLI_SERVER_WORKERS"))}
    env.update({"APP_ENV":"testing", "APP_DEBUG":"false", "APP_COMM_LOG_ENABLED":"true" if enabled else "false",
                "APP_HASH_KEY":"0123456789abcdef" * 4, "RSS_D1_FIXTURE_ROOT":str(root),
                "PHP_CLI_SERVER_WORKERS":"4", "RSS_D7_LEGACY":"1" if legacy else "0",
                "RSS_D7_MEASURE":"1" if measure else "0"})
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proc = subprocess.Popen(["php", "-S", f"127.0.0.1:{port}", str(ROOT / "tests/d1_fixture_router.php")],
                            cwd=root, env=env, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, start_new_session=True)
    groups = {}
    ref_group = {}
    try:
        for _ in range(100):
            try:
                if request(port)[0] == 200:
                    break
            except OSError:
                time.sleep(0.05)
        else:
            raise AssertionError("fixture server did not start")
        with ThreadPoolExecutor(max_workers=60) as pool:
            for users in (1, 3):
                for cards in card_counts:
                    for cache in ("cold", "warm"):
                        key = f"u{users}-c{cards}-{cache}"
                        g = groups[key] = {"requests":0,"success":0,"http_ms":[],"dashboard_ms":[],
                                           "cache":Counter(),"log_samples":0,"api_ms":[],"peak_in_flight":0,
                                           "cpu_us":[],"php_peak_bytes":[],"workers":set()}
                        pairs = [(owner, card) for owner in range(1,users+1) for card in range(1,cards+1)]
                        def fields(owner, card, run):
                            return {"key":key if cache == "warm" else f"{key}-{run}",
                                    "owner":owner,"card":card}
                        if cache == "warm":
                            for owner, card in pairs:
                                status, _, body, _ = request(port, {**fields(owner,card,0),"prime":1})
                                assert status == 200 and body["cache"] == "miss", ("prime",status,body)
                        for run in range(repetitions):
                            started = time.perf_counter()
                            remaining = Counter(owner for owner,_ in pairs)
                            cap = max_per_user or cards
                            cursors = {owner: 1 for owner in range(1,users+1)}
                            futures = {}
                            def submit_next(owner):
                                card = cursors[owner]
                                if card <= cards:
                                    cursors[owner] += 1
                                    futures[pool.submit(request,port,fields(owner,card,run))] = owner
                            for owner in cursors:
                                for _ in range(min(cap,cards)):
                                    submit_next(owner)
                            g["peak_in_flight"] = max(g["peak_in_flight"],len(futures))
                            # Rolling per-owner dispatch, not batches; the production JS
                            # scheduler is separately tested in the deterministic model.
                            while futures:
                                done, _ = wait(futures, return_when=FIRST_COMPLETED)
                                f = next(iter(done))
                                owner = futures.pop(f)
                                status, ref, body, elapsed = f.result()
                                g["requests"] += 1
                                g["http_ms"].append(elapsed)
                                assert status == 200 and body["ok"] is True, ("fixture",status,body)
                                expected = "hit" if cache == "warm" else "miss"
                                assert body["cache"] == expected, ("cache",expected,body)
                                g["cache"][body["cache"]] += 1
                                g["success"] += 1
                                if measure:
                                    m = body["fixture_metrics"]
                                    assert m["cpu_us"] >= 0 and m["php_peak_bytes"] > 0 and m["worker"] > 0
                                    g["cpu_us"].append(m["cpu_us"])
                                    g["php_peak_bytes"].append(m["php_peak_bytes"])
                                    g["workers"].add(m["worker"])
                                assert ref and re.fullmatch("[a-f0-9]{24}",ref) and ref not in ref_group
                                ref_group[ref] = key
                                remaining[owner] -= 1
                                if not remaining[owner]:
                                    g["dashboard_ms"].append((time.perf_counter()-started)*1000)
                                else:
                                    submit_next(owner)
                                g["peak_in_flight"] = max(g["peak_in_flight"],len(futures))
            for mode, code in (("upstream","rss_http_error"),("parse","invalid_feed")):
                status,ref,body,_ = request(port,{"key":mode,"owner":1,"card":1,"mode":mode})
                assert status == 502 and body["error"]["code"] == code, (mode,status,body)
                assert ref and ref not in ref_group
                ref_group[ref] = mode
        # Shutdown logger can finish after client receives response; wait until
        # the private file set is stable before stopping the server.
        log_dir = root / "var/log/communication"
        time.sleep(0.2)
        seen = set()
        probe_logs = Counter()
        for path in sorted(log_dir.glob("requests-*.log")):
            for line in path.read_text().splitlines():
                row = json.loads(line)
                ref = row["request_id"]
                assert ref in ref_group and ref not in seen
                seen.add(ref)
                key = ref_group[ref]
                if key in groups:
                    g = groups[key]
                    assert row["outcome"] == "success" and row["status"] == 200
                    assert row["cache"] == ("hit" if key.endswith("warm") else "miss")
                    assert row["feed_samples"] == 1 and row["feed_failed"] == 0
                    g["log_samples"] += 1
                    g["api_ms"].append(row["elapsed_ms"])
                else:
                    assert row["outcome"] == "failure" and row["status"] == 502
                    assert row["error"] == ("rss_http_error" if key == "upstream" else "invalid_feed")
                    assert row["upstream_status"] == (503 if key == "upstream" else 200)
                    probe_logs[key] += 1
        if enabled:
            assert all(g["log_samples"] > 0 for g in groups.values()), "no observations for a cell"
            assert probe_logs == {"upstream":1,"parse":1}, "sequential probes missing"
        else:
            assert not seen, "disabled logger wrote events"
        out = {}
        for key, g in groups.items():
            out[key] = {"requests":g["requests"],"success":g["success"],"dashboards":len(g["dashboard_ms"]),
                        "http_p50_ms":pct(g["http_ms"],.5),"http_p95_ms":pct(g["http_ms"],.95),
                        "dashboard_p50_ms":pct(g["dashboard_ms"],.5),"dashboard_p95_ms":pct(g["dashboard_ms"],.95),
                        "log_samples":g["log_samples"],"log_dropped":g["requests"]-g["log_samples"] if enabled else None,
                        "api_p95_ms":pct(g["api_ms"],.95),"cache":dict(g["cache"]),"peak_in_flight":g["peak_in_flight"]}
            if measure:
                out[key].update(cpu_p50_us=pct(g["cpu_us"],.5),cpu_p95_us=pct(g["cpu_us"],.95),
                    php_peak_p95_bytes=pct(g["php_peak_bytes"],.95),php_peak_max_bytes=max(g["php_peak_bytes"]),
                    observed_workers=len(g["workers"]))
        return out
    finally:
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repetitions",type=int,default=30,choices=range(1,31),metavar="1..30")
    p.add_argument("--compare-scheduler",action="store_true",help="D2 healthy loopback HTTP comparison, 20-card cases")
    args=p.parse_args()
    if args.compare_scheduler:
        with tempfile.TemporaryDirectory(prefix="rss-d2-baseline-") as tmp:
            for cap in (0,2,3,4,6):
                result=run_mode(Path(tmp)/f"limit-{cap}",True,args.repetitions,cap,(20,))
                for key,g in result.items():
                    users=int(key[1])
                    assert g["success"] == g["requests"]
                    assert g["peak_in_flight"] <= users*(cap or 20)
                    print("D2_HTTP "+json.dumps({"limit":cap or "unbounded","cell":key,**g},sort_keys=True),flush=True)
        print("PASS: D2 loopback HTTP candidate matrix")
        return
    with tempfile.TemporaryDirectory(prefix="rss-d1-baseline-") as tmp:
        root = Path(tmp)
        off=run_mode(root/"off",False,args.repetitions)
        on=run_mode(root/"on",True,args.repetitions)
        for key in off:
            print("D1_BASELINE " + json.dumps({"cell":key,"off":off[key],"on":on[key]},sort_keys=True))
        total=sum(g["requests"] for g in on.values())
        dropped=sum(g["log_dropped"] for g in on.values())
        print("D1_BASELINE_TOTAL " + json.dumps({"repetitions":args.repetitions,"requests_per_mode":total,
              "success_per_mode":sum(g["success"] for g in on.values()),"logged":total-dropped,
              "dropped":dropped,"worker_setting":4,"fixture_delay_ms":5}))
        # The 30-repeat baseline is an explicit measurement gate; small smoke
        # samples are too noisy for a percentage threshold.
        if args.repetitions == 30:
            assert dropped / total <= 0.01, ("telemetry drop exceeds 1% in healthy fixture", dropped, total)
    print("PASS: D1 synthetic feed HTTP baseline (not production or browser performance)")


if __name__ == "__main__":
    main()
