"""Build the calculator catalogue and embed it in index.html.

    python -I scripts/generate-catalogue.py
    python -I scripts/generate-catalogue.py --reuse-pinned-listing

Inputs:  data/source/*.htm (promoted by promote-sources.py, checked against
         data/source-manifest.json), data/manual-entries.json, data/collector-entries.json
         (written by import-collector-list.py), data/contributed-entries.json (verified catalogue
         suggestions, written by catalogue_contribution.py), data/aliases.json (identifier renames
         and the owner's approvals for removals and merges), and the previous data/catalogue.json.

--reuse-pinned-listing takes the calcuseum rows from the previous data/catalogue.json instead of
data/source/*.htm, which is not committed. It is for machines without the pinned pages, such as a
GitHub Actions runner that adds a verified suggestion. It refuses to run unless the previous catalogue
was built from exactly the pinned pages in data/source-manifest.json, and a test checks that it gives
the same bytes as a full run.
Outputs: data/catalogue.json (with the alias map), data/catalogue-report.json (with the refresh
         section: identifiers added, removed and renamed against the previous catalogue), the
         catalogue inside index.html, fresh Content Security Policy hashes in index.html, and a
         new cache version in sw.js.

The output depends only on these inputs, never on the date, the machine or directory order: running
it twice gives byte-identical files (a test checks this).

Run it after ANY change to the inline script or style in index.html, to manifest.webmanifest
or to the icons: otherwise the CSP blocks the changed code, or installed apps keep the old version.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = ROOT / "data" / "source"
MANIFEST = ROOT / "data" / "source-manifest.json"
MANUAL = ROOT / "data" / "manual-entries.json"
COLLECTOR = ROOT / "data" / "collector-entries.json"
CONTRIBUTED = ROOT / "data" / "contributed-entries.json"
CATALOGUE = ROOT / "data" / "catalogue.json"
ALIASES = ROOT / "data" / "aliases.json"
REPORT = ROOT / "data" / "catalogue-report.json"
INDEX = ROOT / "index.html"
SERVICE_WORKER = ROOT / "sw.js"
STATIC_ASSETS = ("manifest.webmanifest", "icon-192.png", "icon-512.png")

# Listing prefix -> brand code used in the app.
BRANDS = {
    "CANON": "canon",
    "CASIO": "casio",
    "HP_calcs": "hp",
    "SHARP": "sharp",
    "SINCLAIR": "sinclair",
    "TEXAS INSTRUMENTS": "ti",
    "TRIUMPH-ADLER": "triumphadler",  # Adler, Triumph and Triumph-Adler badges, one row per badge
}
# Brands that only come from hand-added entries. Must match BRANDS in index.html.
EXTRA_BRANDS = {"curta", "commodore", "friden", "monroe", "philips", "radioshack", "remington", "victor", "wang"}
BRAND_CODES = set(BRANDS.values()) | EXTRA_BRANDS
ID_PATTERN = re.compile(r"^(?:[0-9]{5,6}|m-[a-z0-9]+(?:-[a-z0-9]+)*)$")
DETAIL_LINK = re.compile(r"BONUS/([0-9]{5,6})[\\/]1\.htm$")
# Source text is untrusted: no markup, control, bidirectional-override or zero-width characters.
UNSAFE_TEXT = re.compile(r"[\x00-\x1f\x7f<>\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]")
MANUAL_KEYS = {"id", "b", "m", "k", "l", "p", "y", "t", "f", "g", "src"}
CONTRIBUTED_KEYS = MANUAL_KEYS | {"issue", "approvedBy"}  # the suggestion issue; the maintainer, for a model they approved
LISTING_REPORT_KEYS = ("rows", "yearUnknown", "yearRejected", "excludedPrefixes")
EXPECTED_MINIMUM = {"canon": 800, "casio": 1800, "hp": 100, "sharp": 1500, "sinclair": 40, "ti": 600, "triumphadler": 290, "curta": 2,
                    "commodore": 18, "friden": 18, "monroe": 21, "philips": 12, "radioshack": 14, "remington": 12,
                    "victor": 11, "wang": 14}


class ListingParser(HTMLParser):
    """Collects table rows as lists of cells: {"text": str, "links": [href, ...]}."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[list[dict]] = []
        self._row: list[dict] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "tr":
            self._row = []
        elif tag == "td" and self._row is not None:
            self._row.append({"text": "", "links": []})
        elif tag == "a" and self._row:
            self._row[-1]["links"].append(dict(attrs).get("href") or "")

    def handle_endtag(self, tag: str) -> None:
        if tag == "tr" and self._row is not None:
            self.rows.append(self._row)
            self._row = None

    def handle_data(self, data: str) -> None:
        if self._row:
            self._row[-1]["text"] += data


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()


def parse_year(text: str, max_year: int) -> tuple[int | None, str]:
    """Return (sortable year or None, display text). '197?' sorts as 1970."""
    display = text.replace("<=-", "≤ ").replace("<=", "≤ ")
    # A four-digit year that is not part of a longer number, or yyyymm as in "201803".
    match = re.search(r"(?<![0-9])(1[89][0-9]{2}|20[0-9]{2})(?:0[1-9]|1[0-2])?(?![0-9])", text)
    if match:
        year = int(match.group(1))
        return (year if 1900 <= year <= max_year else None), display
    decade = re.fullmatch(r"~?(19[0-9])\?", text)
    if decade:
        return int(decade.group(1)) * 10, display
    return None, display


def verify_sources() -> list[Path]:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    paths = []
    for entry in manifest["files"]:
        path = SOURCE_DIR / entry["file"]
        if not path.exists():
            raise SystemExit(f"Missing {path.relative_to(ROOT)}. Run scripts/fetch-calcuseum.py first.")
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != entry["sha256"]:
            raise SystemExit(f"{entry['file']}: SHA-256 {digest} differs from the manifest. Re-fetch deliberately or restore the file.")
        paths.append(path)
    return paths


def build(paths: list[Path], max_year: int) -> tuple[list[dict], dict]:
    records, report = build_listing(paths, max_year)
    return add_entries(records, report)


def build_listing(paths: list[Path], max_year: int) -> tuple[list[dict], dict]:
    report: dict = {"rows": 0, "selected": 0, "yearUnknown": 0, "yearRejected": [], "excludedPrefixes": {}}
    records = []
    for path in paths:
        parser = ListingParser()
        parser.feed(path.read_text(encoding="cp1252"))
        for row in parser.rows:
            if len(row) != 6 or not row[0]["links"]:
                continue  # header rows
            report["rows"] += 1
            title = clean(row[0]["text"])
            prefix, _, model = title.partition(": ")
            if prefix not in BRANDS:
                if prefix.split("_")[0] in {"CANON", "CASIO", "HP", "SHARP", "SINCLAIR", "TEXAS INSTRUMENTS", "TRIUMPH-ADLER"}:
                    report["excludedPrefixes"][prefix] = report["excludedPrefixes"].get(prefix, 0) + 1
                continue
            link = DETAIL_LINK.search(row[0]["links"][0])
            if not link or not model:
                raise SystemExit(f"Unexpected row in {path.name}: {title!r} {row[0]['links'][0]!r}")
            year_text = clean(row[4]["text"])
            year, display = parse_year(year_text, max_year)
            if year is None:
                if year_text:
                    report["yearRejected"].append(f"{title}: {year_text}")
                report["yearUnknown"] += 1
            classes = [clean(part) for part in row[5]["text"].split("/") if clean(part)]
            record = {
                "id": link.group(1),
                "b": BRANDS[prefix],
                "m": model,
                "k": clean(row[1]["text"]),
                "l": clean(row[2]["text"]),
                "p": clean(row[3]["text"]),
                "y": year,
                "t": display,
                "f": classes[0] if classes else "",
                "g": classes[1:],
            }
            records.append({key: value for key, value in record.items() if value not in ("", None, [])})
    return records, report


def reuse_listing(previous: dict | None, previous_report: dict, manifest: dict) -> tuple[list[dict], dict]:
    """The calcuseum rows of the previous catalogue, if it was built from exactly the pinned pages."""
    if previous is None:
        raise SystemExit("--reuse-pinned-listing needs the previous data/catalogue.json")
    pinned = [{"url": f["url"], "sha256": f["sha256"]} for f in manifest["files"]]
    if previous.get("source", {}).get("files") != pinned or previous["source"].get("retrieved") != manifest["retrieved"]:
        raise SystemExit("data/catalogue.json was not built from the pages pinned in data/source-manifest.json: "
                         "run a full build with data/source/*.htm instead of --reuse-pinned-listing.")
    missing = [key for key in LISTING_REPORT_KEYS if key not in previous_report]
    if missing:
        raise SystemExit(f"data/catalogue-report.json lacks {missing}: run a full build instead of --reuse-pinned-listing.")
    records = [record for record in previous["calculators"] if not record["id"].startswith("m-")]
    report = {"rows": previous_report["rows"], "selected": 0, "yearUnknown": previous_report["yearUnknown"],
              "yearRejected": list(previous_report["yearRejected"]), "excludedPrefixes": dict(previous_report["excludedPrefixes"])}
    return records, report


def add_entries(records: list[dict], report: dict) -> tuple[list[dict], dict]:
    """Hand-added, collector and contributed entries, after the calcuseum rows."""
    sources = [(MANUAL, MANUAL_KEYS), (COLLECTOR, MANUAL_KEYS)]
    if CONTRIBUTED.exists():
        sources.append((CONTRIBUTED, CONTRIBUTED_KEYS))
    for path, allowed in sources:
        for entry in json.loads(path.read_text(encoding="utf-8"))["entries"]:
            unknown = set(entry) - allowed
            if unknown:
                raise SystemExit(f"Unknown keys in {path.name} entry {entry.get('id')}: {sorted(unknown)}")
            if path == CONTRIBUTED and not (isinstance(entry.get("issue"), int) and entry["issue"] > 0 and entry.get("src")):
                raise SystemExit(f"Contributed entry {entry.get('id')} needs its issue number and sources")
            if path == CONTRIBUTED and "approvedBy" in entry and not (isinstance(entry["approvedBy"], str) and entry["approvedBy"]):
                raise SystemExit(f"Contributed entry {entry.get('id')} has an invalid approvedBy")
            records.append({key: value for key, value in entry.items() if key not in ("src", "issue", "approvedBy")})
    report["selected"] = len(records)
    return records, report


def validate(records: list[dict], max_year: int) -> dict:
    seen: set[str] = set()
    counts: dict[str, int] = {}
    for record in records:
        rid = record["id"]
        if not ID_PATTERN.fullmatch(rid) or len(rid) > 40 or rid in seen:  # the app accepts at most 40 characters
            raise SystemExit(f"Invalid or duplicate id: {rid}")
        seen.add(rid)
        if record["b"] not in BRAND_CODES or not isinstance(record.get("m"), str) or not record["m"]:
            raise SystemExit(f"Invalid brand or model: {record}")
        for key in ("m", "k", "l", "p", "t", "f"):
            value = record.get(key, "")
            if not isinstance(value, str) or len(value) > 200 or UNSAFE_TEXT.search(value):
                raise SystemExit(f"Invalid text in {rid}.{key}: {value!r}")
        if "y" in record and not (isinstance(record["y"], int) and 1900 <= record["y"] <= max_year):
            raise SystemExit(f"Invalid year in {rid}: {record['y']}")
        tags = record.get("g", [])
        if not isinstance(tags, list) or len(tags) > 20 or not all(
                isinstance(tag, str) and tag and len(tag) <= 100 and not UNSAFE_TEXT.search(tag) for tag in tags):
            raise SystemExit(f"Invalid tags in {rid}: {tags!r}")
        counts[record["b"]] = counts.get(record["b"], 0) + 1
    for brand, minimum in EXPECTED_MINIMUM.items():
        if counts.get(brand, 0) < minimum:
            raise SystemExit(f"Only {counts.get(brand, 0)} records for {brand}; expected at least {minimum}. Has the listing format changed?")
    return counts


def load_aliases(path: Path) -> dict:
    """data/aliases.json: {"aliases": {old: new}, "approvedMerges": [old], "approvedRemovals": [id]}."""
    config = json.loads(path.read_text(encoding="utf-8"))
    aliases = config.get("aliases", {})
    merges = config.get("approvedMerges", [])
    removals = config.get("approvedRemovals", [])
    if not isinstance(aliases, dict) or not isinstance(merges, list) or not isinstance(removals, list):
        raise SystemExit(f"{path.name}: aliases must be an object, approvedMerges and approvedRemovals lists")
    for value in list(aliases) + list(aliases.values()) + merges + removals:
        if not isinstance(value, str) or not ID_PATTERN.fullmatch(value) or len(value) > 40:
            raise SystemExit(f"{path.name}: invalid identifier {value!r}")
    return {"aliases": dict(sorted(aliases.items())), "approvedMerges": set(merges), "approvedRemovals": set(removals)}


def validate_aliases(aliases: dict, new_ids: set, previous_ids: set, previous_aliases: dict, approved_merges: set) -> None:
    """Rename rules: the app moves user data along these entries, so a wrong one would move it to the wrong item."""
    for old, target in previous_aliases.items():
        if aliases.get(old) != target:
            raise SystemExit(f"Alias {old} -> {target} was published before: keep it unchanged, so old backups still map.")
    for old, new in aliases.items():
        if old in new_ids:
            raise SystemExit(f"Alias {old} -> {new}: {old} is still in the catalogue.")
        if new not in new_ids:
            raise SystemExit(f"Alias {old} -> {new}: {new} is not in the catalogue.")
        if new in aliases:
            raise SystemExit(f"Alias {old} -> {new} -> {aliases[new]} is a chain: point {old} at the final identifier.")
        if old not in previous_aliases and new in previous_ids and old not in approved_merges:
            raise SystemExit(f"Alias {old} -> {new}: {new} was already in the previous catalogue, so this merges two items. "
                             f"That needs the owner's decision: add {old} to approvedMerges in data/aliases.json.")


def refresh_report(previous: dict, new_ids: set, aliases: dict, approved_removals: set) -> dict:
    """Identifiers added, removed and renamed against the previous catalogue. Removals need an alias or the owner's approval."""
    previous_ids = {c["id"] for c in previous["calculators"]}
    previous_aliases = previous.get("aliases", {})
    removed = sorted(previous_ids - new_ids)
    unapproved = [rid for rid in removed if rid not in aliases and rid not in approved_removals]
    if unapproved:
        raise SystemExit(f"{len(unapproved)} identifier(s) leave the catalogue without an alias: {', '.join(unapproved[:20])}"
                         f"{' …' if len(unapproved) > 20 else ''}. Add an alias for a renamed item, or, with the owner's approval, "
                         "list them under approvedRemovals in data/aliases.json (users keep their marks, shown as not in the catalogue).")
    return {"previousVersion": previous["catalogueVersion"],
            "added": sorted(new_ids - previous_ids),
            "removed": removed,
            "renamed": {old: new for old, new in aliases.items() if old not in previous_aliases}}


def csp_hash(text: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode() + "'"


def embed(catalogue: dict) -> str:
    html = INDEX.read_text(encoding="utf-8")
    payload = json.dumps(catalogue, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    html, count = re.subn(r'(<script type="application/json" id="catalogue">)(.*?)(</script>)',
                          lambda m: m.group(1) + payload + m.group(3), html, flags=re.DOTALL)
    if count != 1:
        raise SystemExit("index.html must contain exactly one catalogue script element")
    scripts = re.findall(r"<script>(.*?)</script>", html, flags=re.DOTALL)
    styles = re.findall(r"<style>(.*?)</style>", html, flags=re.DOTALL)
    if len(scripts) != 1 or len(styles) != 1:
        raise SystemExit("index.html must contain exactly one inline script and one style element")
    policy = ("default-src 'none'; "
              f"script-src {csp_hash(scripts[0])}; "
              f"style-src {csp_hash(styles[0])}; "
              "img-src 'self' data:; manifest-src 'self'; worker-src 'self'; "
              "connect-src 'none'; base-uri 'none'; form-action 'none'")
    html, count = re.subn(r'(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)',
                          lambda m: m.group(1) + policy + m.group(2), html)
    if count != 1:
        raise SystemExit("index.html must contain exactly one CSP meta element")
    INDEX.write_text(html, encoding="utf-8", newline="\n")
    return html


VERSION_META = re.compile(r'<meta name="app-version" content="[^"]*">')


def app_version(html: str) -> str:
    """Hash of index.html (with its own version stamp blanked), the manifest and the icons."""
    digest = hashlib.sha256(VERSION_META.sub('<meta name="app-version" content="">', html).encode("utf-8"))
    for name in STATIC_ASSETS:
        digest.update((ROOT / name).read_bytes())
    return digest.hexdigest()[:16]


def stamp_version(html: str) -> str:
    """Write the same version into index.html and sw.js; the service worker installs only matching pages."""
    version = app_version(html)
    html, count = VERSION_META.subn(f'<meta name="app-version" content="{version}">', html)
    if count != 1:
        raise SystemExit("index.html must contain exactly one app-version meta element")
    INDEX.write_text(html, encoding="utf-8", newline="\n")
    text = SERVICE_WORKER.read_text(encoding="utf-8")
    text, count = re.subn(r'const VERSION = "[^"]*";', f'const VERSION = "{version}";', text)
    if count != 1:
        raise SystemExit("sw.js must contain exactly one VERSION constant")
    SERVICE_WORKER.write_text(text, encoding="utf-8", newline="\n")
    return version


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args not in ([], ["--reuse-pinned-listing"]):
        raise SystemExit("Usage: generate-catalogue.py [--reuse-pinned-listing]")
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    # Derived from the retrieval date, so the same pinned input always gives the same output.
    max_year = int(manifest["retrieved"][:4]) + 1
    previous = json.loads(CATALOGUE.read_text(encoding="utf-8")) if CATALOGUE.exists() else None
    previous_report = json.loads(REPORT.read_text(encoding="utf-8")) if REPORT.exists() else {}
    if args:
        records, report = add_entries(*reuse_listing(previous, previous_report, manifest))
    else:
        records, report = build(verify_sources(), max_year)
    counts = validate(records, max_year)
    config = load_aliases(ALIASES)
    aliases = config["aliases"]
    new_ids = {record["id"] for record in records}
    validate_aliases(aliases, new_ids, {c["id"] for c in previous["calculators"]} if previous else set(),
                     previous.get("aliases", {}) if previous else {}, config["approvedMerges"])
    body = json.dumps(records, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    if aliases:  # the alias map is part of what the app receives, so it is part of the version
        body += json.dumps(aliases, separators=(",", ":"), sort_keys=True)
    version = manifest["retrieved"] + "." + hashlib.sha256(body.encode("utf-8")).hexdigest()[:7]
    if previous is None:
        refresh = None
    elif previous["catalogueVersion"] == version:
        refresh = previous_report.get("refresh")  # the same catalogue again: keep the report of its refresh
    else:
        refresh = refresh_report(previous, new_ids, aliases, config["approvedRemovals"])
    catalogue = {
        "catalogueVersion": version,
        "source": {"name": manifest["source"], "retrieved": manifest["retrieved"],
                   "files": [{"url": f["url"], "sha256": f["sha256"]} for f in manifest["files"]]},
        "aliases": aliases,
        "calculators": records,
    }
    CATALOGUE.write_text(json.dumps(catalogue, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    report.update({"catalogueVersion": version, "brands": dict(sorted(counts.items())),
                   "yearRejected": sorted(report["yearRejected"]), "refresh": refresh})
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    html = embed(catalogue)
    sw_version = stamp_version(html)
    print(f"{len(records)} calculators {dict(sorted(counts.items()))}; catalogue {version}; sw {sw_version}; "
          f"index.html {len(html.encode('utf-8')) // 1024} kB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
