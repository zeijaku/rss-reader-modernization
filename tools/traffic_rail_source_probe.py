#!/usr/bin/env python3
"""V1.59 D2: offline rail source contract probe. Never makes network requests.

Use only locally obtained, authorized samples. Output is diagnostic evidence,
not current service status; do not use this tool as a production provider.
"""
import argparse
import datetime as dt
import json
import pathlib
import re
from html.parser import HTMLParser

LIMIT = 2 * 1024 * 1024
JR_NAMES = {
    "sanyo_hiroshima": ("山陽線", "山陽本線"),
    "kure": ("呉線",),
    "kabe": ("可部線",),
    "geibi": ("芸備線",),
}


def read_sample(path):
    with pathlib.Path(path).open("rb") as f:
        body = f.read(LIMIT + 1)
    if not body or len(body) > LIMIT:
        raise ValueError("empty or oversized sample")
    return body.decode("utf-8-sig", errors="strict")


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError("non-standard JSON constant")


def lines_from_json(text):
    data = json.loads(text, object_pairs_hook=unique_object,
                      parse_constant=reject_constant)
    if not isinstance(data, dict) or not isinstance(data.get("lines"), dict):
        raise ValueError("missing object: lines")
    if len(data["lines"]) > 256:
        raise ValueError("too many line entries")
    return data["lines"]


def jr_probe(master_text, traffic_text):
    master = lines_from_json(master_text)
    traffic = lines_from_json(traffic_text)
    # Names are diagnostic candidates only: confirm ranges and upstream IDs
    # from actual Hiroshima samples before enabling any route mapping.
    routes = {}
    for route, names in JR_NAMES.items():
        matches = []
        for key, item in master.items():
            if not isinstance(item, dict):
                continue
            if item.get("name") in names:
                report = traffic.get(key)
                matches.append({
                    "upstream_id": key,
                    "name": item["name"],
                    "range": item.get("range"),
                    "report_present": key in traffic,
                    "report_fields": sorted(report) if isinstance(report, dict) else [],
                    "status_sample": report.get("status") if isinstance(report, dict) else None,
                    "mark_sample": report.get("mark") if isinstance(report, dict) else None,
                })
        routes[route] = {"candidates": matches, "mapping_verified": False,
                         "status": "unknown"}
    return {"provider_id": "jr_west", "diagnostic_only": True,
            "master_line_ids": sorted(master), "traffic_line_ids": sorted(traffic),
            "routes": routes}


class NoticeTables(HTMLParser):
    """Collect only visible table cells; never execute scripts or load resources."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self.table = None
        self.row = None
        self.cell = None
        self.depth = 0
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "template", "noscript"):
            self.hidden += 1
        if self.hidden:
            return
        if tag == "table":
            self.depth += 1
            if self.depth == 1:
                self.table = []
        elif self.depth == 1:
            if tag == "tr":
                self.row = []
            elif tag in ("th", "td") and self.row is not None:
                self.cell = []
            elif tag == "br" and self.cell is not None:
                self.cell.append(" ")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "template", "noscript"):
            self.hidden = max(0, self.hidden - 1)
            return
        if self.hidden:
            return
        if self.depth == 1:
            if tag in ("th", "td") and self.cell is not None and self.row is not None:
                self.row.append(" ".join("".join(self.cell).split()))
                self.cell = None
            elif tag == "tr" and self.row is not None and self.table is not None:
                self.table.append(self.row)
                self.row = None
                self.cell = None
            elif tag == "table":
                if self.table is not None:
                    self.tables.append(self.table)
                self.table = self.row = self.cell = None
        if tag == "table":
            self.depth = max(0, self.depth - 1)

    def handle_data(self, data):
        if not self.hidden and self.depth == 1 and self.cell is not None:
            self.cell.append(data)


def hiroden_probe(text):
    parser = NoticeTables()
    parser.feed(text)
    parser.close()
    reports = []
    for table in parser.tables:
        if not table:
            continue
        heading = " ".join(table[0])
        if "電車運行案内" not in heading or "バス運行案内" in heading:
            continue
        fields = {}
        for row in table[1:]:
            if len(row) == 2 and row[0] in ("路線番号", "区間", "事由", "詳細・備考"):
                if row[0] in fields:
                    raise ValueError("duplicate tram notice field")
                fields[row[0]] = row[1]
        stamp = re.search(r"(\d{4}/\d{1,2}/\d{1,2})\s+(\d{1,2}:\d{2})\s*更新", heading)
        timestamp = None
        if stamp:
            try:
                timestamp = dt.datetime.strptime(" ".join(stamp.groups()), "%Y/%m/%d %H:%M").replace(
                    tzinfo=dt.timezone(dt.timedelta(hours=9))).isoformat()
            except ValueError:
                pass
        reports.append({"updated_at_candidate": timestamp,
                        "heading": heading[:200],
                        "route_number_candidate": fields.get("路線番号"),
                        "present_fields": sorted(fields),
                        "status": "unknown"})
    # Empty / changed markup is deliberately never reported as normal.
    return {"provider_id": "hiroden_tram", "diagnostic_only": True,
            "notice_candidates": reports, "status": "unknown",
            "route_mapping_verified": False}


def self_test():
    master = '{"lines":{"sample":{"name":"呉線","range":"A-B"}}}'
    report = '{"lines":{"sample":{"status":"遅延","mark":1}}}'
    result = jr_probe(master, report)
    assert result["routes"]["kure"]["candidates"][0]["status_sample"] == "遅延"
    assert result["routes"]["kure"]["status"] == "unknown"
    assert jr_probe(master, '{"lines":{}}')["routes"]["kure"]["status"] == "unknown"
    for bad in ('{}', '{"lines":[]}', '{"lines":{},"lines":{}}'):
        try:
            jr_probe(master, bad)
        except ValueError:
            pass
        else:
            raise AssertionError("malformed JSON accepted")
    html = """<table><tr><th>2026/12/4 8:00 更新</th><th>遅延電車運行案内</th></tr>
      <tr><th>路線番号</th><td>2 3</td></tr><tr><th>区間</th><td>全区間</td></tr></table>
      <table><tr><th>遅延バス運行案内</th></tr><tr><td>路線番号</td><td>9</td></tr></table>
      <script>ignored</script>"""
    result = hiroden_probe(html)
    assert len(result["notice_candidates"]) == 1
    assert result["notice_candidates"][0]["route_number_candidate"] == "2 3"
    assert result["notice_candidates"][0]["updated_at_candidate"] == "2026-12-04T08:00:00+09:00"
    assert hiroden_probe("<p>現在お知らせする情報はありません。</p>")["status"] == "unknown"
    assert hiroden_probe("<html>unrecognized</html>")["notice_candidates"] == []
    print("rail source probe synthetic checks passed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--jr", nargs=2, metavar=("MASTER_JSON", "TRAFFIC_JSON"))
    group.add_argument("--hiroden", metavar="HTML")
    group.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    try:
        if args.self_test:
            self_test()
            return
        result = jr_probe(*(read_sample(p) for p in args.jr)) if args.jr else hiroden_probe(read_sample(args.hiroden))
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (OSError, ValueError, RecursionError) as exc:
        parser.exit(2, "Invalid or unreadable local sample (" + type(exc).__name__ + ")\n")


if __name__ == "__main__":
    main()
