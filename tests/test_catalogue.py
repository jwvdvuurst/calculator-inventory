"""Data and static checks. Run from the project root:

    python -I -m unittest discover -s tests -p "test_*.py"
"""
from __future__ import annotations

import base64
import hashlib
import importlib.util
import json
import re
import shutil
import struct
import subprocess
import sys
import tempfile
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


def load_script(name: str):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), ROOT / "scripts" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def load_generator():
    return load_script("generate-catalogue")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def csp_hash(text: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode() + "'"


class CatalogueTests(unittest.TestCase):
    def test_brand_counts(self) -> None:
        counts: dict[str, int] = {}
        for c in CALCS:
            counts[c["b"]] = counts.get(c["b"], 0) + 1
        self.assertEqual(set(counts), {"canon", "casio", "curta", "hp", "sharp", "sinclair", "ti", "commodore", "friden",
                                       "monroe", "philips", "radioshack", "remington", "triumphadler", "victor", "wang"})
        for brand, minimum in {"canon": 800, "casio": 1800, "hp": 100, "sharp": 1500, "sinclair": 40, "ti": 600,
                               "triumphadler": 290}.items():
            self.assertGreaterEqual(counts[brand], minimum, brand)
        self.assertEqual(counts["curta"], 2)
        for brand, number in {"commodore": 18, "friden": 18, "monroe": 21, "philips": 12, "radioshack": 14,
                              "remington": 12, "victor": 11, "wang": 14}.items():
            self.assertEqual(counts[brand], number, brand)

    def test_brands_match_the_app(self) -> None:
        block = re.search(r"const BRANDS = \[(.*?)\];", SCRIPT, re.DOTALL).group(1)
        brands = set(re.findall(r'\["([a-z]+)", "', block))
        self.assertEqual(brands, {c["b"] for c in CALCS})

    def test_unique_valid_ids(self) -> None:
        ids = [c["id"] for c in CALCS]
        self.assertEqual(len(ids), len(set(ids)))
        for rid in ids:
            self.assertRegex(rid, r"^(?:[0-9]{5,6}|m-[a-z0-9]+(?:-[a-z0-9]+)*)$")

    def test_curta_entries(self) -> None:
        curtas = {c["id"]: c for c in CALCS if c["b"] == "curta"}
        self.assertEqual(curtas["m-curta-1"]["m"], "Type I")
        self.assertEqual(curtas["m-curta-2"]["m"], "Type II")
        self.assertEqual(curtas["m-curta-2"]["y"], 1954)

    def test_known_models_present(self) -> None:
        titles = {(c["b"], c["m"]) for c in CALCS}
        for expected in [("hp", "41C"), ("hp", "12C"), ("sinclair", "Cambridge (version-1)"), ("casio", "FX82"),
                         ("ti", "SR50 (version-1)"), ("sharp", "PC1500")]:
            self.assertIn(expected, titles)

    def test_triumph_adler_from_calcuseum(self) -> None:
        # One brand for the Adler, Triumph and Triumph-Adler badges; the badge is in "also known as".
        ta = {c["id"]: c for c in CALCS if c["b"] == "triumphadler"}
        self.assertTrue(all(rid.isdigit() for rid in ta))
        names = {(c["m"], c.get("k")) for c in ta.values()}
        self.assertIn(("108T (version-1)", "ADLER 108 T"), names)
        self.assertIn(("108T (version-2)", "TRIUMPH 108 T"), names)

    def test_multi_source_manual_entries(self) -> None:
        manual = json.loads((ROOT / "data" / "manual-entries.json").read_text(encoding="utf-8"))["entries"]
        by_id = {c["id"]: c for c in CALCS}
        for entry in manual:
            self.assertTrue(all(u.strip().startswith("https://") for u in entry["src"].split(";")), entry)
            self.assertEqual(by_id[entry["id"]]["m"], entry["m"])
        self.assertEqual(len(manual), 25)
        self.assertEqual(by_id["m-hp-49g"]["y"], 1999)
        self.assertEqual(by_id["m-hp-49g"]["k"], "HP-49G")
        self.assertNotIn("y", by_id["m-casio-fx-cg50"])
        # Already listed under another name (FX1 Pro, 3100 "POCKET DIALER"): not added twice.
        self.assertFalse({e["m"] for e in manual} & {"PRO fx-1", "3100 POCKET DIALER"})

    def test_collector_list_entries(self) -> None:
        collector = json.loads((ROOT / "data" / "collector-entries.json").read_text(encoding="utf-8"))
        raw = (ROOT / "data" / "collector-list.csv").read_bytes()
        self.assertEqual(collector["list"]["sha256"], hashlib.sha256(raw).hexdigest(), "rerun scripts/import-collector-list.py")
        by_id = {c["id"]: c for c in CALCS}
        for entry in collector["entries"]:
            self.assertTrue(entry["src"].startswith("https://"), entry)
            self.assertEqual(by_id[entry["id"]]["m"], entry["m"])
        titles = {(c["b"], c["m"]) for c in CALCS}
        for expected in [("ti", "84 PLUS CE"), ("ti", "TI-Nspire CX II CAS"), ("ti", "€-2001"), ("hp", "50G"),
                         ("casio", "fx-82ES PLUS"), ("wang", "700A"), ("monroe", "EPIC 2000"), ("commodore", "US*1")]:
            self.assertIn(expected, titles)
        # Already in the calcuseum listing under another spelling: not added twice.
        self.assertNotIn(("hp", "41C"), {(e["b"], e["m"]) for e in collector["entries"]})
        self.assertNotIn(("ti", "30"), {(e["b"], e["m"]) for e in collector["entries"]})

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

    # Browser- and OS-specific code lives only in the Platform object (between the markers).
    PLATFORM_ONLY = (r"userAgent", r"navigator\s*\.\s*platform\b", r"display-mode",
                     r"navigator\s*\.\s*(?:canShare|share|locks)\b", r"\.persist\s*\(")

    def test_platform_checks_only_in_the_platform_layer(self) -> None:
        self.assertEqual(SCRIPT.count("// PLATFORM-BEGIN"), 1)
        self.assertEqual(SCRIPT.count("// PLATFORM-END"), 1)
        begin, end = SCRIPT.index("// PLATFORM-BEGIN"), SCRIPT.index("// PLATFORM-END")
        self.assertLess(begin, end)
        outside = SCRIPT[:begin] + SCRIPT[end:]
        for pattern in self.PLATFORM_ONLY:
            self.assertNotRegex(outside, pattern)
        self.assertRegex(SCRIPT[begin:end], r"navigator\.userAgent", "the recorded exception is inside the markers")

    def test_suggestion_form_matches_the_app(self) -> None:
        # The app fills in the GitHub issue form through its address: file name, field id and repository must agree.
        form = (ROOT / ".github" / "ISSUE_TEMPLATE" / "calculator-suggestion.yml").read_text(encoding="utf-8")
        template = re.search(r'TEMPLATE: "([^"]+)"', SCRIPT).group(1)
        field = re.search(r'FIELD: "([^"]+)"', SCRIPT).group(1)
        address = re.search(r'FORM: "([^"]+)"', SCRIPT).group(1)
        self.assertEqual(template, "calculator-suggestion.yml")
        self.assertRegex(form, r"(?m)^    id: " + re.escape(field) + r"$")
        self.assertRegex(form, r'(?m)^labels: \["catalogue-suggestion"\]$')
        self.assertEqual(address, "https://github.com/jwvdvuurst/calculator-inventory/issues/new")
        self.assertNotRegex(form, r"[\t]")  # YAML: spaces only
        # The app sends at most as many calculators as the suggestion check reads per issue.
        config = json.loads((ROOT / "config" / "catalogue-contribution.json").read_text(encoding="utf-8"))
        self.assertEqual(int(re.search(r"MAX_CALCS: (\d+)", SCRIPT).group(1)), config["limits"]["maxEntries"])

    def test_no_localstorage_clear(self) -> None:
        # Other apps on the same origin share localStorage: the app removes only its own keys.
        self.assertNotRegex(SCRIPT, r"(?:localStorage|\bstore)\s*(?:\?\.|\.)\s*clear\b")
        self.assertNotRegex(SCRIPT, r"(?:localStorage|\bstore)\s*\[\s*['\"`]clear['\"`]\s*\]")
        self.assertNotRegex(SCRIPT, r"Storage\s*\.\s*prototype\s*\.\s*clear")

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
        blank = re.sub(r'<meta name="app-version" content="[^"]*">', '<meta name="app-version" content="">', INDEX)
        digest = hashlib.sha256(blank.encode("utf-8"))
        for name in ("manifest.webmanifest", "icon-192.png", "icon-512.png"):
            digest.update((ROOT / name).read_bytes())
        version = digest.hexdigest()[:16]
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        hint = "run scripts/generate-catalogue.py after changing index.html, the manifest or the icons"
        self.assertIn(f'const VERSION = "{version}";', sw, hint)
        self.assertIn(f'<meta name="app-version" content="{version}">', INDEX, hint)


class GeneratorTests(unittest.TestCase):
    """The source pages are untrusted input: the generator must reject what it cannot vouch for."""

    def setUp(self) -> None:
        self.gen = load_generator()
        self.good = {"id": "12345", "b": "casio", "m": "FX82", "t": "1980", "y": 1980, "f": "Pocket", "g": ["Data"]}

    def test_accepts_normal_text(self) -> None:
        for value in ("FX92 Collége", "PS20/20", "Pocket computer", "Desktop with Display+Printer", "≤ 1986"):
            self.assertIsNone(self.gen.UNSAFE_TEXT.search(value), value)

    def test_rejects_markup_bidi_and_zero_width_text(self) -> None:
        for field, value in (("g", ["<script>alert(1)<"]), ("m", "FX\u202e82"), ("k", "a\u200bb"), ("g", "not a list"), ("g", [""])):
            record = dict(self.good, **{field: value})
            with self.assertRaises(SystemExit, msg=(field, value)):
                self.gen.validate([record], 2027)

    def test_year_parsing(self) -> None:
        cases = {"1980": 1980, "~1975": 1975, "sep-1965": 1965, "201803": 2018, "197?": 1970,
                 "19800": None, "2063": None, "": None, "<=-1986": 1986}
        for text, year in cases.items():
            self.assertEqual(self.gen.parse_year(text, 2027)[0], year, text)


class SourcePinningTests(unittest.TestCase):
    """Fetching makes a candidate; only an approved promote changes the pinned sources."""

    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.fetch = load_script("fetch-calcuseum")
        self.promote = load_script("promote-sources")

    def fake_get(self, url: str) -> bytes:
        return b"<html><title>CALCUSEUM listing</title>" + url.encode() + b"</html>"

    def test_fetch_writes_only_the_candidate(self) -> None:
        pinned = [ROOT / "data" / "source-manifest.json"] + sorted((ROOT / "data" / "source").glob("*.htm"))
        before = {str(p): digest(p) for p in pinned}
        # Run with the module's own candidate paths pointed at a temporary folder, as a real run would use them.
        self.fetch.CANDIDATE_DIR = self.tmp / "source.candidate"
        self.fetch.CANDIDATE_MANIFEST = self.tmp / "source-manifest.candidate.json"
        manifest = self.fetch.fetch_candidate(get=self.fake_get, today=__import__("datetime").date(2027, 3, 1), pause=0)
        self.assertEqual(manifest["retrieved"], "2027-03-01")
        self.assertEqual(len(list(self.fetch.CANDIDATE_DIR.glob("*.htm"))), 4)
        self.assertEqual(json.loads(self.fetch.CANDIDATE_MANIFEST.read_text(encoding="utf-8")), manifest)
        self.assertEqual({str(p): digest(p) for p in pinned}, before, "the pinned manifest and pages are unchanged")
        source = (ROOT / "scripts" / "fetch-calcuseum.py").read_text(encoding="utf-8")
        self.assertNotIn('"source-manifest.json"', source)
        self.assertNotRegex(source, r'"data"\s*/\s*"source"\s*$', "the fetch script has no path to the pinned pages")

    def test_fetch_refuses_a_page_that_is_not_a_listing(self) -> None:
        with self.assertRaises(SystemExit):
            self.fetch.fetch_candidate(get=lambda url: b"<html>something else</html>", candidate_dir=self.tmp / "c",
                                       candidate_manifest=self.tmp / "c.json", pause=0)

    def promote_paths(self) -> dict:
        source, candidate = self.tmp / "source", self.tmp / "source.candidate"
        source.mkdir()
        (source / "A.htm").write_bytes(b"old A")
        (source / "B.htm").write_bytes(b"old B")
        pinned = {"source": "x", "retrieved": "2026-12-24", "files": [
            {"file": "A.htm", "url": "u", "bytes": 5, "sha256": hashlib.sha256(b"old A").hexdigest()},
            {"file": "B.htm", "url": "u", "bytes": 5, "sha256": hashlib.sha256(b"old B").hexdigest()}]}
        (self.tmp / "manifest.json").write_text(json.dumps(pinned), encoding="utf-8")
        candidate.mkdir()
        (candidate / "A.htm").write_bytes(b"new A")
        (candidate / "C.htm").write_bytes(b"new C")
        cand = {"source": "x", "retrieved": "2027-03-01", "files": [
            {"file": "A.htm", "url": "u", "bytes": 5, "sha256": hashlib.sha256(b"new A").hexdigest()},
            {"file": "C.htm", "url": "u", "bytes": 5, "sha256": hashlib.sha256(b"new C").hexdigest()}]}
        (self.tmp / "candidate.json").write_text(json.dumps(cand), encoding="utf-8")
        return {"source_dir": source, "manifest": self.tmp / "manifest.json", "candidate_dir": candidate,
                "candidate_manifest": self.tmp / "candidate.json"}

    def snapshot(self, paths: dict) -> dict:
        return {str(p): digest(p) for p in [paths["manifest"]] + sorted(paths["source_dir"].glob("*"))}

    def test_promote_shows_the_differences_and_changes_nothing_without_the_matching_approval(self) -> None:
        paths = self.promote_paths()
        before = self.snapshot(paths)
        lines = "\n".join(self.promote.differences(json.loads(paths["manifest"].read_text()), json.loads(paths["candidate_manifest"].read_text())))
        self.assertIn("2026-12-24 -> 2027-03-01", lines)
        self.assertRegex(lines, r"changed  A\.htm")
        self.assertRegex(lines, r"removed  B\.htm")
        self.assertRegex(lines, r"added    C\.htm")
        for approval in (None, "000000000000"):
            self.assertEqual(self.promote.promote(approval, **paths), 2)
            self.assertEqual(self.snapshot(paths), before)
        # A changed candidate page is refused even with the right code.
        code = self.promote.approval_code(paths["candidate_manifest"])
        (paths["candidate_dir"] / "A.htm").write_bytes(b"tampered")
        with self.assertRaises(SystemExit):
            self.promote.promote(code, **paths)
        self.assertEqual(self.snapshot(paths), before)

    def test_promote_with_the_approval_of_this_candidate(self) -> None:
        paths = self.promote_paths()
        candidate_bytes = paths["candidate_manifest"].read_bytes()
        code = self.promote.approval_code(paths["candidate_manifest"])
        self.assertEqual(self.promote.promote(code, **paths), 0)
        self.assertEqual(paths["manifest"].read_bytes(), candidate_bytes)
        self.assertEqual(sorted(p.name for p in paths["source_dir"].iterdir()), ["A.htm", "C.htm"])
        self.assertEqual((paths["source_dir"] / "A.htm").read_bytes(), b"new A")
        self.assertFalse(paths["candidate_manifest"].exists())
        self.assertFalse(paths["candidate_dir"].exists())


class RefreshTests(unittest.TestCase):
    """Identifiers added, removed and renamed in a refresh; the alias map the app moves user data along."""

    def setUp(self) -> None:
        self.gen = load_generator()
        self.previous = {"catalogueVersion": "2026-12-24.aaaaaaa", "aliases": {"m-older": "12345"},
                         "calculators": [{"id": i} for i in ("12345", "23456", "m-casio-x", "m-gone")]}

    def test_refresh_report_lists_added_removed_and_renamed(self) -> None:
        new_ids = {"12345", "23456", "34567", "45678"}
        aliases = {"m-older": "12345", "m-casio-x": "34567"}
        report = self.gen.refresh_report(self.previous, new_ids, aliases, {"m-gone"})
        self.assertEqual(report, {"previousVersion": "2026-12-24.aaaaaaa", "added": ["34567", "45678"],
                                  "removed": ["m-casio-x", "m-gone"], "renamed": {"m-casio-x": "34567"}})

    def test_removal_without_alias_or_approval_stops_the_generator(self) -> None:
        with self.assertRaises(SystemExit) as caught:
            self.gen.refresh_report(self.previous, {"12345", "23456", "m-casio-x"}, {"m-older": "12345"}, set())
        self.assertIn("m-gone", str(caught.exception))

    def test_alias_rules(self) -> None:
        new_ids = {"12345", "23456", "34567"}
        previous_ids = {"12345", "23456", "m-casio-x"}
        previous_aliases = {"m-older": "12345"}
        ok = {"m-older": "12345", "m-casio-x": "34567"}
        self.gen.validate_aliases(ok, new_ids, previous_ids, previous_aliases, set())
        bad = {
            "still in the catalogue": {"m-older": "12345", "23456": "34567"},
            "target missing": {"m-older": "12345", "m-casio-x": "99999"},
            "chain": {"m-older": "12345", "m-casio-x": "m-older"},
            "merge without approval": {"m-older": "12345", "m-casio-x": "23456"},
            "earlier alias dropped": {"m-casio-x": "34567"},
            "earlier alias changed": {"m-older": "23456", "m-casio-x": "34567"},
        }
        for name, aliases in bad.items():
            with self.assertRaises(SystemExit, msg=name):
                self.gen.validate_aliases(aliases, new_ids, previous_ids, previous_aliases, set())
        # A merge the owner approved is accepted.
        self.gen.validate_aliases({"m-older": "12345", "m-casio-x": "23456"}, new_ids, previous_ids, previous_aliases, {"m-casio-x"})

    def test_alias_file_is_valid(self) -> None:
        config = self.gen.load_aliases(ROOT / "data" / "aliases.json")
        self.gen.validate_aliases(config["aliases"], {c["id"] for c in CALCS}, {c["id"] for c in CALCS},
                                  CATALOGUE.get("aliases", {}), config["approvedMerges"])
        self.assertEqual(CATALOGUE["aliases"], config["aliases"])
        for bad in ({"aliases": {"u-abcdef": "12345"}}, {"aliases": {"12345": "not an id"}}, {"aliases": []}):
            path = Path(tempfile.mkdtemp()) / "aliases.json"
            self.addCleanup(shutil.rmtree, path.parent)
            path.write_text(json.dumps(bad), encoding="utf-8")
            with self.assertRaises(SystemExit, msg=bad):
                self.gen.load_aliases(path)


class ReuseListingTests(unittest.TestCase):
    """--reuse-pinned-listing: the mode the catalogue suggestion workflow uses on a runner without data/source/."""

    OUTPUTS = ("index.html", "sw.js", "data/catalogue.json", "data/catalogue-report.json")

    def sandbox(self, with_sources: bool = False) -> Path:
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp)
        (tmp / "scripts").mkdir()
        shutil.copyfile(ROOT / "scripts" / "generate-catalogue.py", tmp / "scripts" / "generate-catalogue.py")
        ignore = ["source.candidate", "*.candidate.json"] + ([] if with_sources else ["source"])
        shutil.copytree(ROOT / "data", tmp / "data", ignore=shutil.ignore_patterns(*ignore))
        for name in DEPLOYED:
            shutil.copyfile(ROOT / name, tmp / name)
        return tmp

    def generate(self, tmp: Path, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, "-I", str(tmp / "scripts" / "generate-catalogue.py"), *args],
                              capture_output=True, text=True, encoding="utf-8")

    def test_without_source_pages_it_reproduces_the_repository(self) -> None:
        tmp = self.sandbox()
        run = self.generate(tmp, "--reuse-pinned-listing")
        self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
        for name in self.OUTPUTS:
            self.assertEqual((tmp / name).read_bytes(), (ROOT / name).read_bytes(), name)

    def test_a_contributed_entry_is_added_after_the_others(self) -> None:
        tmp = self.sandbox()
        entry = {"id": "m-casio-fx-991es-plus", "b": "casio", "m": "fx-991ES PLUS", "src": "https://www.datamath.org/x.htm", "issue": 7}
        (tmp / "data" / "contributed-entries.json").write_text(json.dumps({"note": "n", "entries": [entry]}), encoding="utf-8")
        run = self.generate(tmp, "--reuse-pinned-listing")
        self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
        catalogue = json.loads((tmp / "data" / "catalogue.json").read_text(encoding="utf-8"))
        self.assertEqual(catalogue["calculators"][-1], {"id": "m-casio-fx-991es-plus", "b": "casio", "m": "fx-991ES PLUS"})
        report = json.loads((tmp / "data" / "catalogue-report.json").read_text(encoding="utf-8"))
        self.assertEqual(report["refresh"]["added"], ["m-casio-fx-991es-plus"])
        self.assertEqual(report["refresh"]["removed"], [])
        self.assertIn('"m-casio-fx-991es-plus"', (tmp / "index.html").read_text(encoding="utf-8"))

    def test_contributed_entries_need_issue_and_sources_and_known_keys(self) -> None:
        for entry in ({"id": "m-casio-x", "b": "casio", "m": "X", "src": "https://www.datamath.org/x.htm"},
                      {"id": "m-casio-x", "b": "casio", "m": "X", "issue": 7},
                      {"id": "m-casio-x", "b": "casio", "m": "X", "src": "https://www.datamath.org/x.htm", "issue": 7, "price": 1}):
            tmp = self.sandbox()
            (tmp / "data" / "contributed-entries.json").write_text(json.dumps({"note": "n", "entries": [entry]}), encoding="utf-8")
            self.assertNotEqual(self.generate(tmp, "--reuse-pinned-listing").returncode, 0, entry)

    def test_refuses_a_catalogue_built_from_other_pages(self) -> None:
        tmp = self.sandbox()
        manifest = json.loads((tmp / "data" / "source-manifest.json").read_text(encoding="utf-8"))
        manifest["files"][0]["sha256"] = "0" * 64
        (tmp / "data" / "source-manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        run = self.generate(tmp, "--reuse-pinned-listing")
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("full build", run.stderr + run.stdout)

    def test_unknown_arguments_are_refused(self) -> None:
        self.assertNotEqual(self.generate(self.sandbox(), "--reuse").returncode, 0)

    @unittest.skipUnless((ROOT / "data" / "source").is_dir(), "the pinned source pages are not present (they are not committed)")
    def test_reuse_and_full_build_give_the_same_bytes(self) -> None:
        tmp = self.sandbox(with_sources=True)
        entry = {"id": "m-casio-fx-991es-plus", "b": "casio", "m": "fx-991ES PLUS", "src": "https://www.datamath.org/x.htm", "issue": 7}
        (tmp / "data" / "contributed-entries.json").write_text(json.dumps({"note": "n", "entries": [entry]}), encoding="utf-8")
        snapshot = {name: (tmp / name).read_bytes() for name in self.OUTPUTS}
        results = []
        for args in ((), ("--reuse-pinned-listing",)):
            for name, data in snapshot.items():
                (tmp / name).write_bytes(data)
            run = self.generate(tmp, *args)
            self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
            results.append({name: (tmp / name).read_bytes() for name in self.OUTPUTS})
        self.assertEqual(results[0], results[1])


@unittest.skipUnless((ROOT / "data" / "source").is_dir(), "the pinned source pages are not present (they are not committed)")
class ReproducibilityTests(unittest.TestCase):
    def test_generator_output_is_byte_identical_and_matches_the_repository(self) -> None:
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp)
        (tmp / "scripts").mkdir()
        shutil.copyfile(ROOT / "scripts" / "generate-catalogue.py", tmp / "scripts" / "generate-catalogue.py")
        shutil.copytree(ROOT / "data", tmp / "data", ignore=shutil.ignore_patterns("source.candidate", "*.candidate.json"))
        for name in DEPLOYED:
            shutil.copyfile(ROOT / name, tmp / name)
        outputs = ("index.html", "sw.js", "data/catalogue.json", "data/catalogue-report.json")
        runs = []
        for _ in range(2):
            subprocess.run([sys.executable, "-I", str(tmp / "scripts" / "generate-catalogue.py")], check=True, capture_output=True)
            runs.append({name: (tmp / name).read_bytes() for name in outputs})
        self.assertEqual(runs[0], runs[1], "a second run changed bytes")
        for name in outputs:
            self.assertEqual(runs[0][name], (ROOT / name).read_bytes(), f"{name} differs from a fresh run: run the generator")


if __name__ == "__main__":
    unittest.main()
