from pathlib import Path
import json
import sys
import tempfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from communication_summary import summarize

with tempfile.TemporaryDirectory() as root:
    directory = Path(root)
    base = {"schema": 1, "action": "feed.fetch", "cache": "hit",
            "outcome": "success", "error": "none", "status": 200,
            "upstream_status": 0, "elapsed_ms": 10}
    rows = [
        base,
        {**base, "cache": "stale", "elapsed_ms": 100, "feed_samples": 2, "feed_cache_stale": 1,
         "feed_ms_max": 77, "transport_count": 1, "transport_ms_max": 50, "cache_lock_count": 1,
         "cache_lock_ms_max": 7, "cache_lock_ms_total": 7,
         "feed_cache_bypass": 1, "feed_retry_wait": 2, "feed_lock_retry_wait": 1},
        {**base, "outcome": "failure", "error": "invalid_feed",
         "status": 502, "upstream_status": 200, "elapsed_ms": 1000},
        {**base, "action": "PRIVATE_CANARY", "error": "PRIVATE_CANARY",
         "cache": "PRIVATE_CANARY", "request_id": "PRIVATE_CANARY"},
    ]
    (directory / "requests-0.log").write_text(
        "".join(json.dumps(row) + "\n" for row in rows)
        + "invalid\n" + ("x" * 1200) + "\n" + json.dumps(base) + "\n",
        encoding="utf-8",
    )
    result = summarize(directory)
    assert result["samples"] == 5 and result["malformed"] == 2
    feed = result["actions"]["feed.fetch"]
    assert feed["samples"] == 4
    assert feed["api_success_rate"] == 0.75
    assert feed["p50_ms"] == 10 and feed["p95_ms"] == 1000
    assert feed["cache"]["stale"] == 1
    assert feed["feed_metrics"]["feed_samples"] == 2 and feed["feed_metrics"]["feed_cache_stale"] == 1
    assert feed["feed_request_max_p95_ms"] == 77 and feed["transport_request_max_p95_ms"] == 50
    assert feed["feed_metrics"]["cache_lock_count"] == 1 and feed["cache_lock_request_max_p95_ms"] == 7
    assert feed["feed_metrics"]["feed_cache_bypass"] == 1
    assert feed["feed_metrics"]["feed_retry_wait"] == 2 and feed["feed_metrics"]["feed_lock_retry_wait"] == 1
    assert feed["errors"]["invalid_feed"] == 1
    assert feed["status"][502] == 1
    assert "PRIVATE_CANARY" not in json.dumps(result)
    assert result["actions"]["other"]["samples"] == 1
print("PASS: D1 metadata summary")
