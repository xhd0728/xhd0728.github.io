"""Refresh star counts from Shields JSON, rendering only trusted local SVG markup."""
import hashlib
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from pathlib import Path
from string import Template
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = Template(Path(__file__).with_name("github-stars.svg").read_text().strip())
COUNT = re.compile(r"[0-9]+(?:[.,][0-9]+)?[kKmM]?")


def fetch_count(repo):
    url = f"https://img.shields.io/github/stars/{repo}.json?style=social&label=Code+Stars"
    request = Request(url, headers={"User-Agent": "HaidongXin-PersonalSite"})
    with urlopen(request, timeout=15) as response:
        payload = json.loads(response.read(8192))
    if not isinstance(payload, dict) or payload.get("label") != "Code Stars":
        raise ValueError("unexpected badge label")
    links = payload.get("link")
    if not isinstance(links, list) or f"https://github.com/{repo}" not in links:
        raise ValueError("incorrect badge repository")
    count = payload.get("message")
    if not isinstance(count, str) or len(count) > 12 or not COUNT.fullmatch(count):
        raise ValueError("invalid star count")
    return count


def render_badge(repo, count):
    # Match the existing social badge's fixed label and compact numeric bubble.
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo) or not COUNT.fullmatch(count):
        raise ValueError("invalid repository or count")
    digits = sum(3 if char in ".," else 6 for char in count)
    bubble = 10 + digits - digits % 2
    width = 92 + bubble
    svg = TEMPLATE.substitute(repo=repo, count=count, width=width, bubble=bubble,
                              outline=bubble - 1, center=(width + 91) * 5, length=(bubble - 9) * 10)
    return svg.encode("utf-8"), width


def update_badge(item):
    slug, saved = item
    repo = saved["repo"]
    if not re.fullmatch(r"[a-z0-9-]+", slug):
        raise ValueError("invalid project slug")
    try:
        count = fetch_count(repo)
    except (OSError, HTTPException, ValueError) as error:
        print(f"Warning: keeping saved {repo} count: {error}", file=sys.stderr)
        count = saved["label"].removeprefix("Code Stars: ")
    data, width = render_badge(repo, count)
    (ROOT / "images/github-stars" / f"{slug}.svg").write_bytes(data)
    print(f"{repo}: Code Stars: {count}")
    return slug, {
        "repo": repo,
        "image": f"/images/github-stars/{slug}.svg",
        "label": f"Code Stars: {count}",
        "width": width,
        "height": 20,
        "version": hashlib.sha256(data).hexdigest()[:12],
    }


def main():
    manifest = ROOT / "_data/github_star_badges.json"
    saved = json.loads(manifest.read_text())
    (ROOT / "images/github-stars").mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as executor:
        badges = dict(executor.map(update_badge, saved.items()))
    manifest.write_text(json.dumps(badges, indent=2) + "\n")


if __name__ == "__main__":
    main()
