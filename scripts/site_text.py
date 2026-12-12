"""Collect the template, data and UI strings that determine the site's font subsets."""
import re
from pathlib import Path


def site_text(root: Path) -> str:
    files = [root / "_config.yml", root / "404.html"]
    for directory, pattern in [("assets/js", "*.js"), ("_layouts", "*.html"),
                               ("_pages", "*.md"), ("_includes", "*.html"), ("_data", "*.yml")]:
        files.extend(sorted((root / directory).rglob(pattern)))
    return "\n".join(path.read_text(encoding="utf-8") for path in files)


def chinese_characters(root: Path) -> set[str]:
    return set(re.findall(r"[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]", site_text(root)))
