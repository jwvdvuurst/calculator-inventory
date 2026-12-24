"""Data and static checks. Run from the project root:

    python -I -m unittest discover -s tests -p "test_*.py"
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
CATALOGUE = json.loads((ROOT / "data" / "catalogue.json").read_text(encoding="utf-8"))
CALCS = CATALOGUE["calculators"]
DEPLOYED = ("index.html", "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png")
SCRIPT = re.search(r"<script>(.*?)</script>", INDEX, re.DOTALL).group(1)
STYLE = re.search(r"<style>(.*?)</style>", INDEX, re.DOTALL).group(1)
MARKUP = re.sub(r"<script\b.*?</script>|<style>.*?</style>", "", INDEX, flags=re.DOTALL)


def csp_hash(text: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode() + "'"


class CatalogueTests(unittest.TestCase):
    def test_brand_counts(self) -> None:
        counts: dict[str, int] = {}
        for c in CALCS:
            counts[c["b"]] = counts.get(c["b"], 0) + 1
        self.assertEqual(set(counts), {"canon", "casio", "curta", "hp", "sharp", "sinclair", "ti"})
        for brand, minimum in {"canon": 800, "casio": 1800, "hp": 100, "sharp": 1500, "sinclair": 40, "ti": 600}.items():
            self.assertGreaterEqual(counts[brand], minimum, brand)
        self.assertEqual(counts["curta"], 2)

    def test_unique_valid_ids(self) -> None:
        ids = [c["id"] for c in CALCS]
        self.assertEqual(len(ids), len(set(ids)))
        for rid in ids:
            self.assertRegex(rid, r"^(?:[0-9]{5,6}|m-[a-z0-9]+(?:-[a-z0-9]+)*)$")

    def test_curta_entries(self) -> None:
        curtas = {c["id"]: c for c in CALCS if c["b"] == "curta"}
        self.assertEqual(curtas["m-curta-1"]["m"], "Curta Type I")
        self.assertEqual(curtas["m-curta-2"]["m"], "Curta Type II")
        self.assertEqual(curtas["m-curta-2"]["y"], 1954)

    def test_known_models_present(self) -> None:
        titles = {(c["b"], c["m"]) for c in CALCS}
        for expected in [("hp", "41C"), ("hp", "12C"), ("sinclair", "Cambridge (version-1)"), ("casio", "FX82"),
                         ("ti", "SR50 (version-1)"), ("sharp", "PC1500")]:
            self.assertIn(expected, titles)

    def test_excluded_lines(self) -> None:
        report = json.loads((ROOT / "data" / "catalogue-report.json").read_text(encoding="utf-8"))
        self.assertIn("CASIO_watches", report["excludedPrefixes"])
        self.assertIn("TEXAS INSTRUMENTS_pacs", report["excludedPrefixes"])

    def test_fields_are_safe_and_years_plausible(self) -> None:
        for c in CALCS:
            self.assertTrue(c["m"])
            for key in ("m", "k", "l", "p", "t", "f"):
                self.assertNotRegex(c.get(key, ""), r"[\x00-\x1f<>\ufffd]", (c["id"], key))
            if "y" in c:
                self.assertTrue(1900 <= c["y"] <= 2030, c)

    def test_provenance_recorded(self) -> None:
        manifest = json.loads((ROOT / "data" / "source-manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(len(manifest["files"]), 4)
        for f in manifest["files"]:
            self.assertRegex(f["sha256"], r"^[0-9a-f]{64}$")
            self.assertTrue(f["url"].startswith("https://www.calcuseum.com/LISTINGS/"))
        self.assertEqual(CATALOGUE["source"]["retrieved"], manifest["retrieved"])


class StaticTests(unittest.TestCase):
    def test_embedded_catalogue_matches_data_file(self) -> None:
        embedded = re.search(r'<script type="application/json" id="catalogue">(.*?)</script>', INDEX, re.DOTALL).group(1)
        self.assertNotIn("<", embedded)
        self.assertEqual(json.loads(embedded), CATALOGUE)

    def test_csp_hashes_match_inline_code(self) -> None:
        policy = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)">', INDEX).group(1)
        self.assertIn("default-src 'none'", policy)
        self.assertIn("connect-src 'none'", policy)
        self.assertIn(f"script-src {csp_hash(SCRIPT)};", policy)
        self.assertIn(f"style-src {csp_hash(STYLE)};", policy)
        self.assertNotIn("unsafe", policy)
        self.assertEqual(INDEX.count("<script>"), 1)
        self.assertEqual(INDEX.count("<style>"), 1)

    def test_no_remote_resources(self) -> None:
        self.assertNotRegex(MARKUP, r'(?:src|href)="(?!#)[a-z]+:(?!image/svg)', "remote or scheme URL in markup")
        self.assertNotRegex(STYLE, r"url\(\s*['\"]?https?:|@import")

    def test_no_dynamic_code_or_html_injection(self) -> None:
        for pattern in (r"\binnerHTML\b", r"\bouterHTML\b", r"insertAdjacentHTML", r"document\.write",
                        r"\beval\s*\(", r"new\s+Function", r"setTimeout\(\s*['\"]", r"setInterval\(\s*['\"]"):
            self.assertNotRegex(SCRIPT, pattern)

    def test_no_inline_style_attributes_or_handlers(self) -> None:
        self.assertNotRegex(MARKUP, r"\sstyle=")
        self.assertNotRegex(MARKUP, r"\son[a-z]+=")

    def test_external_links_are_isolated(self) -> None:
        self.assertIn('a.rel = "noopener noreferrer"', SCRIPT)
        self.assertIn('<meta name="referrer" content="no-referrer">', INDEX)

    def test_line_endings_are_lf(self) -> None:
        for name in ("index.html", "sw.js", "manifest.webmanifest"):
            self.assertNotIn(b"\r\n", (ROOT / name).read_bytes(), name)


class InstallableAppTests(unittest.TestCase):
    def test_manifest(self) -> None:
        manifest = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(manifest["start_url"], "./")
        self.assertEqual(manifest["scope"], "./")
        for icon in manifest["icons"]:
            data = (ROOT / icon["src"]).read_bytes()
            self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
            width, height = struct.unpack(">II", data[16:24])
            self.assertEqual(f"{width}x{height}", icon["sizes"])
        self.assertIn('<link rel="manifest" href="manifest.webmanifest">', INDEX)

    def test_service_worker_caches_exactly_the_deployed_files(self) -> None:
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        assets = json.loads(re.search(r"const ASSETS = (\[.*?\]);", sw).group(1))
        self.assertEqual(sorted(a.lstrip("./") or "index.html" for a in assets), sorted(DEPLOYED[:1] * 2 + DEPLOYED[2:]))
        self.assertIn("url.origin !== self.location.origin", sw)

    def test_service_worker_version_is_current(self) -> None:
        digest = hashlib.sha256(INDEX.encode("utf-8"))
        for name in ("manifest.webmanifest", "icon-192.png", "icon-512.png"):
            digest.update((ROOT / name).read_bytes())
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        self.assertIn(f'const VERSION = "{digest.hexdigest()[:16]}";', sw,
                      "run scripts/generate-catalogue.py after changing index.html, the manifest or the icons")


if __name__ == "__main__":
    unittest.main()
