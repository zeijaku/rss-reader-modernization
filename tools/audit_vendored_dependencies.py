#!/usr/bin/env python3
"""Check exact shipped third-party versions not covered by Composer audit.

Only public package identifiers and versions are queried. CI may authenticate with
its ephemeral read-only job token; no application credentials or data are sent.
GitHub reviewed, non-withdrawn advisories are a bounded source, not proof of safety.
"""
import json
import os
import urllib.parse
import urllib.request

PACKAGES = {
    "npm": (
        "bootstrap@5.3.8", "bootswatch@5.3.8", "jquery@3.7.1",
        "@popperjs/core@2.11.8", "@fortawesome/fontawesome-free@6.7.2",
        "hls.js@1.7.3",
    ),
    "composer": ("phpmailer/phpmailer@7.1.1",),
}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Never forward the CI credential to a redirected destination."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def main():
    findings = 0
    opener = urllib.request.build_opener(NoRedirect())
    headers = {"Accept": "application/vnd.github+json",
               "User-Agent": "rss-reader-runtime-dependency-audit",
               "X-GitHub-Api-Version": "2022-11-28"}
    token = os.environ.get("RSS_DEPENDENCY_AUDIT_TOKEN", "").strip()
    if token:
        headers["Authorization"] = "Bearer " + token
    for ecosystem, packages in PACKAGES.items():
        params = urllib.parse.urlencode({
            "ecosystem": ecosystem, "affects": ",".join(packages),
            "type": "reviewed", "is_withdrawn": "false", "per_page": 100,
        })
        request = urllib.request.Request(
            "https://api.github.com/advisories?" + params,
            headers=headers,
        )
        with opener.open(request, timeout=30) as response:
            if 'rel="next"' in response.headers.get("Link", ""):
                raise RuntimeError("Advisory result exceeds single page; manual review required")
            payload = json.load(response)
        if not isinstance(payload, list) or any(
            not isinstance(row, dict) or not isinstance(row.get("ghsa_id"), str)
            for row in payload
        ):
            raise RuntimeError("Invalid advisory response; audit cannot pass")
        print(f"D5 advisory query: {ecosystem}: {', '.join(packages)}")
        for row in payload:
            print(f"REVIEW REQUIRED: {row['ghsa_id']} ({row.get('severity', 'unknown')})")
        findings += len(payload)
        print(f"D5 reviewed non-withdrawn advisories: {len(payload)}")
    if findings:
        raise SystemExit("FAIL: shipped dependency advisory review required")
    print("PASS: exact vendored dependency advisory queries completed (no matches)")


if __name__ == "__main__":
    main()
