#!/usr/bin/env python3
"""D7 paired synthetic D0/current HTTP fixture, same runner and data; no live network."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import platform
from test_current_communication_baseline import ROOT, run_mode

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("--baseline", required=True, type=Path)
p.add_argument("--repetitions", type=int, default=30, choices=range(1,31))
args = p.parse_args()
baseline = args.baseline.resolve()
assert (baseline / "app/version.php").is_file()
assert "'1.55.1'" in (baseline / "app/version.php").read_text()
assert baseline != ROOT
print("D7_ENV " + json.dumps({"php":subprocess.check_output(["php","-r","echo PHP_VERSION;"],text=True),
    "machine":platform.machine(),"system":platform.system(),"worker_setting":4,
    "fixture_delay_ms":5,"repetitions":args.repetitions}), flush=True)
with tempfile.TemporaryDirectory(prefix="rss-d7-paired-") as tmp:
    modes = [("d0-no-log-unbounded",baseline,False,0,True),
             ("current-no-log-unbounded",ROOT,False,0,False),
             ("current-log-unbounded",ROOT,True,0,False),
             ("current-log-cap3",ROOT,True,3,False)]
    for label, source, enabled, cap, legacy in modes:
        results = run_mode(Path(tmp)/label, enabled, args.repetitions, cap, (20,),
                           source_root=source, legacy=legacy, measure=True)
        for cell, row in results.items():
            assert row["requests"] == row["success"]
            assert row["peak_in_flight"] <= int(cell[1])*(cap or 20)
            assert 1 <= row["observed_workers"] <= 5
            print("D7_PAIRED " + json.dumps({"mode":label,"cell":cell,**row},sort_keys=True),flush=True)
        if enabled and args.repetitions == 30:
            assert sum(r["log_dropped"] for r in results.values()) / sum(r["requests"] for r in results.values()) <= .01
print("PASS: D7 paired D0/current loopback fixture; CPU and PHP allocator peaks are request metrics, not host utilization")
