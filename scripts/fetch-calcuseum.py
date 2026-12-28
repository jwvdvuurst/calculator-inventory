"""Download the calcuseum.com listing pages as a *candidate* for a catalogue refresh.

Run deliberately, when you want to refresh the catalogue:

    python -I scripts/fetch-calcuseum.py

It downloads one listing page per letter (four requests in total) into data/source.candidate/
and writes data/source-manifest.candidate.json with the URL, date, size and SHA-256 of each
page. It never touches the pinned pages in data/source/ or the pinned data/source-manifest.json,
so the current catalogue can always be rebuilt. Review the candidate with
scripts/promote-sources.py, which shows the differences and promotes the candidate only with the
owner's approval of that exact candidate. Neither folder is committed (the pages are not ours to
redistribute); the pinned manifest is.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import shutil
import sys
import time
import urllib.request
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parent.parent
CANDIDATE_DIR = ROOT / "data" / "source.candidate"
CANDIDATE_MANIFEST = ROOT / "data" / "source-manifest.candidate.json"
URL = "https://www.calcuseum.com/LISTINGS/CALCUSEUM_Listing_{letter}_Calcs.htm"
SOURCE = "CALCUSEUM, Vintage Electronic Calculators (https://www.calcuseum.com)"
# C: Canon, Casio. H: HP. S: Sharp, Sinclair. T: Texas Instruments.
LETTERS = ("C", "H", "S", "T")
MAX_BYTES = 8 * 1024 * 1024


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "calculator-inventory catalogue generator"})
    with urllib.request.urlopen(request, timeout=60) as response:
        if response.status != 200:
            raise SystemExit(f"{url}: HTTP {response.status}")
        data = response.read(MAX_BYTES + 1)
    return data


def check_page(url: str, data: bytes) -> bytes:
    if len(data) > MAX_BYTES:
        raise SystemExit(f"{url}: larger than {MAX_BYTES} bytes")
    if b"CALCUSEUM" not in data[:4096]:
        raise SystemExit(f"{url}: does not look like a calcuseum listing")
    return data


def fetch_candidate(get: Callable[[str], bytes] = fetch, today: datetime.date | None = None,
                    candidate_dir: Path | None = None, candidate_manifest: Path | None = None, pause: float = 2.0) -> dict:
    """Download every listing page into the candidate folder and write the candidate manifest."""
    candidate_dir = candidate_dir or CANDIDATE_DIR
    candidate_manifest = candidate_manifest or CANDIDATE_MANIFEST
    if candidate_dir.exists():
        shutil.rmtree(candidate_dir)  # a candidate is always one complete download
    candidate_dir.mkdir(parents=True)
    files = []
    for index, letter in enumerate(LETTERS):
        if index and pause:
            time.sleep(pause)  # be polite to a small hobby site
        url = URL.format(letter=letter)
        data = check_page(url, get(url))
        name = f"CALCUSEUM_Listing_{letter}_Calcs.htm"
        (candidate_dir / name).write_bytes(data)
        files.append({"file": name, "url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        print(f"{name}: {len(data)} bytes")
    manifest = {"source": SOURCE, "retrieved": (today or datetime.date.today()).isoformat(), "files": files}
    candidate_manifest.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    return manifest


def main() -> int:
    fetch_candidate()
    print(f"Wrote {CANDIDATE_MANIFEST.relative_to(ROOT)}. Next: python -I scripts/promote-sources.py to review the differences.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
