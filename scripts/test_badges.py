"""The publishing job must never install external markup as badge content."""
import hashlib
import json
import unittest
from unittest.mock import patch

from scripts.update_github_star_badges import ROOT, fetch_count, render_badge


class BadgeTests(unittest.TestCase):
    def test_saved_badges_are_reproducible(self):
        badges = json.loads((ROOT / "_data/github_star_badges.json").read_text())
        for slug, badge in badges.items():
            with self.subTest(slug=slug):
                data, width = render_badge(badge["repo"], badge["label"].removeprefix("Code Stars: "))
                self.assertEqual(width, badge["width"])
                self.assertEqual(hashlib.sha256(data).hexdigest()[:12], badge["version"])
                self.assertEqual(data, (ROOT / badge["image"].lstrip("/")).read_bytes())

    @patch("scripts.update_github_star_badges.urlopen")
    def test_verify_repository_and_count(self, urlopen):
        read = urlopen.return_value.__enter__.return_value.read
        response = {"label": "Code Stars", "message": "5.1k", "link": ["https://github.com/org/repo"]}
        read.return_value = json.dumps(response)
        self.assertEqual(fetch_count("org/repo"), "5.1k")
        for changes in ({"message": "error"}, {"message": "<svg/>"}, {"message": -1},
                        {"link": ["https://github.com/another/repo"]}, {"label": "Issues"}):
            read.return_value = json.dumps({**response, **changes})
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                fetch_count("org/repo")

    def test_render_only_plain_text(self):
        for repo, count in [('org/repo"', "3"), ("org/repo", "2<script>")]:
            with self.assertRaises(ValueError):
                render_badge(repo, count)
