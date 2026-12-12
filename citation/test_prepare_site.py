import json
import subprocess
import unittest
from unittest.mock import patch

from citation.prepare_site import latest_count


@patch("citation.prepare_site.branch_file")
class PrepareSiteTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch("builtins.print"))

    def test_live_totals_can_decrease_to_zero(self, read):
        read.return_value = json.dumps({"user_id": "owner", "citedby": 0, "publications": {}})
        self.assertEqual(latest_count("owner"), 0)
        read.assert_called_once_with("google-scholar-stats", "gs_data.json")

    def test_untrusted_data_preserves_published_badge(self, read):
        previous = b'<svg data-scholar-id="owner" aria-label="citations: 105"/>'
        stats = {"user_id": "owner", "citedby": 23, "publications": {}}
        for change in ({"user_id": "unknown"}, {"citedby": True}, {"source_backend": "fallback-url"}):
            read.side_effect = [json.dumps({**stats, **change}), previous]
            with self.subTest(change=change):
                self.assertEqual(latest_count("owner"), 105)

    def test_never_reuses_another_profile(self, read):
        read.side_effect = [subprocess.TimeoutExpired("git", 1),
                            b'<svg data-scholar-id="other" aria-label="citations: 200"/>']
        self.assertIsNone(latest_count("owner"))

    def test_missing_branches_keep_default(self, read):
        read.side_effect = subprocess.CalledProcessError(1, "git")
        self.assertIsNone(latest_count("owner"))
