#!/usr/bin/env python3
"""Offline metadata summary; never print original lines, IDs or user content."""
import argparse
from collections import Counter, defaultdict
import json
import math
import os
from pathlib import Path
import stat

MAX_FILE = 10 * 1024 * 1024
MAX_LINE = 1024
ACTIONS = {
    "unclassified", "other", "feed.fetch", "feed.reader", "feed.reader.fulltext",
    "widget.search.fetch", "widget.allrss.fetch", "widget.infoboard.fetch",
    "weather.forecast", "sunmoon.current", "airquality.current", "earthquake.latest",
    "x.timeline.fetch", "blindspot.fetch", "widget.openai.send", "widget.openai.article",
} | {f"{name}.other" for name in (
    "account", "mail", "remote", "widget", "feed", "calendar", "stock", "content",
    "notification", "rss", "opml", "task", "link", "camera", "settings", "tabs", "x"
)}
ACTIONS |= {"http." + label for label in (
    "dashboard", "settings", "stock", "rss_management", "file_library", "remote_files",
    "remote_editor", "calendar_color", "calendar_recurrence", "calendar_source", "file_content",
    "file_preview", "file_upload", "remote_content", "remote_zip", "remote_editor_api",
    "remote_preview", "remote_upload", "mail_oauth", "reader_image", "logout",
)}
OUTCOMES = {"success", "failure", "unclassified", "http_success", "http_failure"}
CACHE = {"unknown", "hit", "miss", "revalidated", "stale", "disabled", "bypass", "mixed"}
FEED_METRICS = ("feed_samples", "feed_failed", "feed_cache_hit", "feed_cache_stale", "feed_cache_miss",
                "feed_cache_bypass", "feed_retry_wait", "feed_lock_retry_wait",
                "feed_parse_failed", "feed_ms_total", "transport_count", "transport_ms_total",
                "transport_429", "transport_5xx", "cache_lock_count", "cache_lock_ms_total", "cache_lock_unavailable")
ERRORS = {
    "none", "other", "unclassified", "fatal", "unauthenticated", "csrf_invalid",
    "invalid_request", "unknown_action", "validation_error", "method_not_allowed",
    "request_too_large", "not_found", "rate_limited", "feature_forbidden", "internal_error", "response_encoding",
    "upstream_blocked", "rss_connection_failed", "rss_temporarily_unavailable",
    "rss_http_error", "invalid_feed", "rss_server_unavailable",
}


def fixed(value, allowed, fallback):
    return value if isinstance(value, str) and value in allowed else fallback


def status(value):
    return value if type(value) is int and 100 <= value <= 599 else 0


def percentile(values, q):
    return values[max(0, math.ceil(len(values) * q) - 1)] if values else None


def summarize(directory):
    groups = defaultdict(lambda: {"outcomes": Counter(), "cache": Counter(),
                                  "errors": Counter(), "status": Counter(),
                                  "upstream_status": Counter(), "times": [], "feed_metrics": Counter(),
                                  "feed_max": [], "transport_max": [], "cache_lock_max": []})
    malformed = 0
    skipped_files = 0
    files = 0
    for index in range(7):
        path = directory / f"requests-{index}.log"
        try:
            fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
        except FileNotFoundError:
            continue
        except OSError:
            skipped_files += 1
            continue
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > MAX_FILE:
                skipped_files += 1
                continue
            files += 1
            remaining = min(info.st_size, MAX_FILE)
            while remaining:
                raw = stream.readline(min(remaining, MAX_LINE + 1))
                if not raw:
                    break
                remaining -= len(raw)
                if len(raw) > MAX_LINE or not raw.endswith(b"\n"):
                    malformed += 1
                    while remaining and not raw.endswith(b"\n"):
                        raw = stream.readline(min(remaining, MAX_LINE + 1))
                        if not raw:
                            remaining = 0
                            break
                        remaining -= len(raw)
                    continue
                try:
                    event = json.loads(raw)
                except (ValueError, UnicodeError, RecursionError):
                    malformed += 1
                    continue
                if not isinstance(event, dict) or event.get("schema") != 1:
                    malformed += 1
                    continue
                elapsed = event.get("elapsed_ms")
                if type(elapsed) is not int or not 0 <= elapsed <= 86400000:
                    malformed += 1
                    continue
                action = fixed(event.get("action"), ACTIONS, "other")
                group = groups[action]
                group["outcomes"][fixed(event.get("outcome"), OUTCOMES, "unclassified")] += 1
                group["cache"][fixed(event.get("cache"), CACHE, "unknown")] += 1
                group["errors"][fixed(event.get("error"), ERRORS, "other")] += 1
                group["status"][status(event.get("status"))] += 1
                group["upstream_status"][status(event.get("upstream_status"))] += 1
                group["times"].append(elapsed)
                for metric in FEED_METRICS:
                    value = event.get(metric)
                    if type(value) is int and 0 <= value <= 86400000:
                        group["feed_metrics"][metric] += value
                for field, target in (("feed_ms_max", "feed_max"), ("transport_ms_max", "transport_max"), ("cache_lock_ms_max", "cache_lock_max")):
                    value = event.get(field)
                    if type(value) is int and 0 <= value <= 86400000:
                        group[target].append(value)
    results = {}
    for action, group in sorted(groups.items()):
        times = sorted(group.pop("times"))
        outcomes = group["outcomes"]
        feed_max = sorted(group.pop("feed_max"))
        transport_max = sorted(group.pop("transport_max"))
        cache_lock_max = sorted(group.pop("cache_lock_max"))
        classified = outcomes["success"] + outcomes["failure"]
        results[action] = {
            "samples": len(times),
            "api_success_rate": outcomes["success"] / classified if classified and not action.startswith("http.") else None,
            "http_success_rate": (outcomes["http_success"] / (outcomes["http_success"] + outcomes["http_failure"])
                                  if outcomes["http_success"] + outcomes["http_failure"] else None),
            "p50_ms": percentile(times, 0.5),
            "p95_ms": percentile(times, 0.95),
            "feed_request_max_p95_ms": percentile(feed_max, 0.95),
            "transport_request_max_p95_ms": percentile(transport_max, 0.95),
            "cache_lock_request_max_p95_ms": percentile(cache_lock_max, 0.95),
            **{key: dict(value) for key, value in group.items()},
        }
    return {"files_read": files, "files_skipped": skipped_files, "malformed": malformed,
            "samples": sum(group["samples"] for group in results.values()), "actions": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path,
                        default=Path(__file__).resolve().parents[1] / "var/log/communication")
    args = parser.parse_args()
    if args.directory.is_symlink():
        parser.error("log directory must not be a symlink")
    print(json.dumps(summarize(args.directory), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
