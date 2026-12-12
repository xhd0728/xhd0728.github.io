"""Check the generated site for broken local resources and bilingual drift.

Run after a production build: python3 scripts/check_site.py [_site]
Uses only the Python standard library, so the same check runs in CI.
"""

import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from xml.etree import ElementTree
from site_text import chinese_characters

HOMES = {"en": "https://xinhaidong.top/", "zh-CN": "https://xinhaidong.top/zh_cn/"}


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.references = []
        self.metadata = {}
        self.duplicates = []
        self.alternates = {}
        self.identities = []
        self.profile_links = []
        self.card_ids = []
        self.icons = set()
        self.jsonld = []
        self.in_jsonld = False
        self.star_badges = []
        self.scholar_badges = []
        self.scholar_url = None
        self.resource_badges = []
        self.resource_href = None
        self.feed(path.read_text())

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            if attrs["id"] in self.ids:
                self.duplicates.append(attrs["id"])
            self.ids.add(attrs["id"])
        for attribute in ("href", "src"):
            if attrs.get(attribute):
                self.references.append(attrs[attribute])
        for candidate in attrs.get("srcset", "").split(","):
            if candidate.strip():
                self.references.append(candidate.strip().split()[0])
        if tag == "i":
            self.icons.update(icon for icon in attrs.get("class", "").split()
                              if icon.startswith(("fa-", "ai-")) and not icon.endswith("-fw"))
        if tag == "html":
            self.metadata["lang"] = attrs.get("lang")
        if tag == "a":
            self.resource_href = attrs.get("href") if "resource-badge" in attrs.get("class", "").split() else None
            if attrs.get("data-resource") == "scholar":
                self.scholar_url = attrs.get("href")
            if attrs.get("itemprop") == "sameAs":
                self.profile_links.append(attrs["href"])
        if "paper-box" in attrs.get("class", "").split():
            self.card_ids.append(attrs["id"])
        if tag == "img" and "/images/github-stars/" in attrs.get("src", ""):
            self.star_badges.append(attrs)
        if tag == "img" and "scholar-badge__img" in attrs.get("class", "").split():
            self.scholar_badges.append(attrs)
        if tag == "img" and "/images/resource-badges/" in attrs.get("src", ""):
            self.resource_badges.append({**attrs, "href": self.resource_href})
        if tag == "meta":
            self.metadata[attrs.get("property", attrs.get("name"))] = attrs.get("content")
        if tag == "link" and attrs.get("rel") == "canonical":
            self.metadata["canonical"] = attrs.get("href")
        if tag == "link" and attrs.get("hreflang"):
            self.alternates[attrs["hreflang"]] = attrs["href"]
        if tag == "link" and attrs.get("rel") == "me":
            self.identities.append(attrs["href"])
        if tag == "script" and attrs.get("type") == "application/ld+json":
            self.in_jsonld = True

    def handle_endtag(self, tag):
        if tag == "a":
            self.resource_href = None
        if tag == "script":
            self.in_jsonld = False

    def handle_data(self, data):
        if self.in_jsonld:
            self.jsonld.append(json.loads(data))


def check_badge(root, badge):
    url = urlsplit(badge["src"])
    data = (root / url.path.lstrip("/")).read_bytes()
    svg = ElementTree.fromstring(data)
    assert svg.get("width") == badge["width"] and svg.get("height") == badge["height"] == "20", badge["src"]
    assert url.query == "v=" + hashlib.sha256(data).hexdigest()[:12], f"Stale badge {badge['src']}"
    return svg


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "_site").resolve()
    source_root = Path(__file__).resolve().parents[1]
    assert (root / "index.html").is_file(), "Build the site first"
    pages = {path: Page(path) for path in root.rglob("*.html")}
    errors = []
    checked = 0

    def check_reference(reference, origin):
        nonlocal checked
        url = urlsplit(reference)
        if url.scheme and url.scheme not in ("http", "https"):
            return
        if url.netloc and url.hostname != "xinhaidong.top":
            return
        if not url.path and not url.netloc:
            target = origin
        else:
            target = root / unquote(url.path).lstrip("/") if url.path.startswith("/") or url.netloc else origin.parent / unquote(url.path)
        target = target.resolve()
        if target.is_dir():
            target /= "index.html"
        checked += 1
        if not target.is_relative_to(root) or not target.is_file():
            errors.append(f"{origin.relative_to(root)}: missing {reference}")
        elif url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
            errors.append(f"{origin.relative_to(root)}: missing anchor {reference}")
        elif target.suffix in {".js", ".css", ".woff2"}:
            digest = hashlib.sha256(target.read_bytes()).hexdigest()[:12]
            if url.query != f"v={digest}":
                errors.append(f"{origin.relative_to(root)}: stale cache key for {reference}")

    for path, page in pages.items():
        errors.extend(f"{path.relative_to(root)}: duplicate id {value}" for value in page.duplicates)
        for reference in page.references:
            check_reference(reference, path)
    for path in root.rglob("*.css"):
        for reference in re.findall(r"url\(['\"]?([^)'\"]+)", path.read_text()):
            check_reference(reference, path)

    css = (root / "assets/css/main.css").read_text()
    icons = {name for page in pages.values() for name in page.icons}
    compiled = set(re.findall(r"\.((?:fa|ai)-[\w-]+)::?before", css))
    assert icons == compiled, f"Rebuild icon subsets. Mismatched selectors: {icons ^ compiled}"

    stats = json.loads((source_root / "_data/google_scholar_stats.json").read_text())
    count = stats["citedby"]
    assert type(count) is int and count >= 0, "Invalid citation count"
    citation_svg = ElementTree.parse(root / "images/google-scholar-citations.svg").getroot()
    assert citation_svg.get("data-scholar-id") == stats["user_id"]
    assert citation_svg.get("aria-label") == f"citations: {count}"
    assert [node.text for node in citation_svg.findall(".//{*}text")] == ["citations", str(count)]
    for route, lang in [("index.html", "en"), ("zh_cn/index.html", "zh-CN")]:
        page = pages[root / route]
        expected_url = HOMES[lang]
        assert page.metadata["canonical"] == page.metadata["og:url"] == expected_url
        assert page.alternates == {**HOMES, "x-default": HOMES["en"]}
        assert page.metadata["og:locale:alternate"] == ("zh_CN" if lang == "en" else "en_US")
        assert page.metadata["lang"] == lang
        check_reference(page.metadata["og:image"], root / route)
        assert page.metadata["og:image:type"] == "image/jpeg"
        profile, = page.jsonld
        assert profile["@type"] == "ProfilePage" and profile["url"] == expected_url
        assert profile["mainEntity"]["@type"] == "Person"
        assert page.profile_links == page.identities == profile["mainEntity"]["sameAs"]
        assert page.scholar_url in page.identities
        assert parse_qs(urlsplit(page.scholar_url).query)["user"] == [stats["user_id"]]
        scholar, = page.scholar_badges
        assert scholar["alt"] == f"Google Scholar citations: {count}"
        assert scholar["src"] == f"/images/google-scholar-citations.svg?v={count}"
        assert scholar["width"] == citation_svg.get("width") and scholar["height"] == "20"
        assert any(urlsplit(ref).path == "/assets/js/analytics.js" for ref in page.references)
        assert len(re.findall(r"<h1[ >]", (root / route).read_text())) == 1, "Use a single primary heading"
        text = (root / route).read_text()
        assert text.count('<p class="intro-copy">') == 2, "Keep both introduction paragraphs styled"
        assert text.count('class="inline-logo-link"') == 3, "Keep the introductory lab links"
        assert text.count("<h3 id=\"test-time-memory-construction\">") == 1, "New paper must appear once"
        assert "https://arxiv.org/abs/2610.13348" in text
        assert "https://github.com/OpenBMB/T2Mem" in text
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T.+", profile["dateModified"])
        assert not re.search(r"\$\^", text), "Author markers should work without MathJax"
        assert "img.shields.io/" not in text, "Resource badges should not depend on an external API"
        assert page.star_badges, "Restore the GitHub star badges in both languages"
        for badge in page.star_badges:
            assert re.search(r"Code Stars: \d", badge.get("alt", "")), "Star badges need readable counts"
            star = check_badge(root, badge)
            repo, label = badge["alt"].split(" — ")
            assert star.find(".//{*}a").get("href") == f"https://github.com/{repo}"
            assert label == "Code Stars: " + star.find(".//{*}text[@id='rlink']").text
        assert page.resource_badges, "Resource links need standard badges"
        for badge in page.resource_badges:
            assert badge["href"] and badge.get("alt"), "Keep resource links accessible"
            svg = check_badge(root, badge)
            assert svg.attrib.get("aria-label") == badge["alt"], "Badge pixels and accessible labels must agree"
            if urlsplit(badge["href"]).hostname == "doi.org":
                assert badge["alt"] == "DOI: " + unquote(urlsplit(badge["href"]).path).lstrip("/"), "Show the complete DOI identifier"

    en = (root / "index.html").read_text()
    zh = (root / "zh_cn/index.html").read_text()
    assert pages[root / "index.html"].card_ids == pages[root / "zh_cn/index.html"].card_ids
    missing = pages[root / "404.html"]
    assert "noindex" in missing.metadata["robots"] and not missing.alternates
    assert not any("analytics.js" in ref for ref in missing.references)
    assert [badge["src"] for badge in pages[root / "index.html"].star_badges] == [badge["src"] for badge in pages[root / "zh_cn/index.html"].star_badges], "Bilingual GitHub star badge mismatch"
    assert [badge["src"] for badge in pages[root / "index.html"].resource_badges] == [badge["src"] for badge in pages[root / "zh_cn/index.html"].resource_badges], "Bilingual resource badge mismatch"
    for expression in [r"src=['\"](/images/(?:paper|projects)/[^'\"]+)", r"href=\"(https://arxiv.org/abs/[^\"]+)\""]:
        assert re.findall(expression, en) == re.findall(expression, zh), "Bilingual publication/project mismatch"

    manifest = json.loads((root / "images/site.webmanifest").read_text())
    for icon in manifest["icons"]:
        check_reference(icon["src"], root / "index.html")
        assert icon["sizes"] in ("192x192", "512x512")
    sitemap = ElementTree.parse(root / "sitemap.xml")
    assert sorted(node.text for node in sitemap.findall("{*}url/{*}loc")) == sorted(HOMES.values())
    feed = ElementTree.parse(root / "feed.xml")
    entries = feed.findall("{*}entry")
    assert len(entries) == len(HOMES)
    assert {entry.findtext("{*}id") for entry in entries} == {home + "#news" for home in HOMES.values()}
    for entry in entries:
        assert "<li>" in entry.findtext("{*}content"), "Each feed entry needs actual news"
    for asset in ("scripts", "node_modules", "package.json", "package-lock.json", "assets/css/main.css.map",
                  "assets/fonts/site-zh-coverage.json", "redirects.json"):
        assert not (root / asset).exists(), f"Do not publish {asset}"
    for font in (root / "assets/fonts").iterdir():
        assert font.suffix in {".woff2", ".txt"}, f"Unexpected font asset {font.name}"
    for pattern in ("google*.html", "baidu_verify_*.html"):
        for proof in source_root.glob(pattern):
            assert proof.read_bytes() == (root / proof.name).read_bytes(), "Keep verification files verbatim"
    coverage = json.loads((source_root / "assets/fonts/site-zh-coverage.json").read_text())
    assert chinese_characters(source_root) <= set(coverage["characters"]), "Rebuild the Chinese fallback after adding Chinese text"
    chinese_fonts = list((root / "assets/fonts").glob("site-zh-*.woff2"))
    assert [font.name for font in chinese_fonts] == [coverage["file"]], "Remove outdated Chinese subsets"
    font_data = chinese_fonts[0].read_bytes()
    assert font_data.startswith(b"wOF2") and hashlib.sha256(font_data).hexdigest() == coverage["sha256"], "Chinese font and coverage manifest must match"
    if errors:
        raise AssertionError("\n".join(errors))
    print(f"PASS: {len(pages)} HTML pages, {checked} local references, bilingual content, SEO, manifest, and XML")


if __name__ == "__main__":
    main()
