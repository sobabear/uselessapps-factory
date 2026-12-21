#!/usr/bin/env python3
"""Capture a privacy-friendly GitHub repo traffic snapshot (repo-level, 14-day window).

No third-party analytics, no cookies, no page-level tracking: this only reads the
GitHub traffic API (which requires push access to this repo) and stores aggregated
counts in analytics/YYYY-MM-DD.json.
"""
import datetime
import json
import os
import pathlib
import sys
import urllib.request


def main() -> int:
    repo = os.environ.get("GITHUB_REPOSITORY", "sobabear/uselessapps-factory")
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    api = os.environ.get("GITHUB_API_URL", "https://api.github.com").rstrip("/")
    if not token:
        print("error: GITHUB_TOKEN is required", file=sys.stderr)
        return 1

    def get(path: str):
        req = urllib.request.Request(
            f"{api}/repos/{repo}/{path}",
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "uselessapps-factory-traffic-snapshot",
                "X-GitHub-Api-Version": "2022-11-28",
            },
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.load(resp)

    now = datetime.datetime.now(datetime.timezone.utc)
    snap = {
        "schemaVersion": 1,
        "repo": repo,
        "capturedAt": now.isoformat(timespec="seconds"),
        "source": "GitHub traffic API — repo-level rolling 14-day window; NOT page-level analytics",
        "views": get("traffic/views"),
        "clones": get("traffic/clones"),
        "popularPaths": get("traffic/popular/paths"),
        "popularReferrers": get("traffic/popular/referrers"),
    }
    out = pathlib.Path("analytics") / f"{now.date().isoformat()}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snap, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out} (views={snap['views'].get('count')}, uniques={snap['views'].get('uniques')}, clones={snap['clones'].get('count')})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
