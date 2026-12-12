"""Import only the validated public count into an ephemeral Pages checkout."""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from xml.etree import ElementTree

from citation.get_citation import ScholarFetchError, validate_payload


def branch_file(branch: str, filename: str) -> bytes:
    subprocess.run(["git", "fetch", "--no-tags", "--depth=1", "origin", f"refs/heads/{branch}"],
                   check=True, timeout=60)
    return subprocess.check_output(["git", "show", f"FETCH_HEAD:{filename}"], timeout=10)


def latest_count(user_id: str) -> int | None:
    try:
        stats = validate_payload(json.loads(branch_file("google-scholar-stats", "gs_data.json")), user_id)
        if stats.get("fallback_used_at") or str(stats.get("source_backend", "")).startswith("fallback"):
            raise ScholarFetchError("refusing cached totals marked as live")
        return stats["citedby"]
    except (subprocess.SubprocessError, ValueError, ScholarFetchError):
        print("::warning::Unable to verify Scholar stats. Trying the last published badge.")

    try:
        svg = ElementTree.fromstring(branch_file("cloudflare-pages", "images/google-scholar-citations.svg"))
        count = re.fullmatch(r"citations: ([0-9]+)", svg.get("aria-label", ""))
        if svg.get("data-scholar-id") == user_id and count:
            return int(count[1])
    except (subprocess.SubprocessError, ValueError, ElementTree.ParseError):
        pass
    print("::warning::No verified previous badge available. Using the checked-in Scholar count.")
    return None


def main() -> None:
    target = Path("_data/google_scholar_stats.json")
    default = json.loads(target.read_text(encoding="utf-8"))
    user_id = default["user_id"]
    count = latest_count(user_id)
    if count is not None:
        target.write_text(json.dumps({"user_id": user_id, "citedby": count}) + "\n", encoding="utf-8")
    print(f"Building with {default['citedby'] if count is None else count} Scholar citations.")


if __name__ == "__main__":
    main()
