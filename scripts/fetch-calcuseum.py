"""Download the calcuseum.com listing pages that the catalogue is built from.

Run deliberately, when you want to refresh the catalogue:

    python -I scripts/fetch-calcuseum.py

It downloads one listing page per letter (four requests in total), stores them in
data/source/ (not committed), and records the URL, date and SHA-256 of each page in
data/source-manifest.json (committed). generate-catalogue.py refuses to run when the
downloaded files do not match the manifest, so a refresh is always a visible change.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = ROOT / "data" / "source"
MANIFEST = ROOT / "data" / "source-manifest.json"
URL = "https://www.calcuseum.com/LISTINGS/CALCUSEUM_Listing_{letter}_Calcs.htm"
# C: Canon, Casio. H: HP. S: Sharp, Sinclair. T: Texas Instruments.
LETTERS = ("C", "H", "S", "T")
MAX_BYTES = 8 * 1024 * 1024


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "calculator-inventory catalogue generator"})
    with urllib.request.urlopen(request, timeout=60) as response:
        if response.status != 200:
            raise SystemExit(f"{url}: HTTP {response.status}")
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise SystemExit(f"{url}: larger than {MAX_BYTES} bytes")
    if b"CALCUSEUM" not in data[:4096]:
        raise SystemExit(f"{url}: does not look like a calcuseum listing")
    return data


def main() -> int:
    SOURCE_DIR.mkdir(parents=True, exist_ok=True)
    files = []
    for index, letter in enumerate(LETTERS):
        if index:
            time.sleep(2)  # be polite to a small hobby site
        url = URL.format(letter=letter)
        data = fetch(url)
        name = f"CALCUSEUM_Listing_{letter}_Calcs.htm"
        (SOURCE_DIR / name).write_bytes(data)
        files.append({"file": name, "url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        print(f"{name}: {len(data)} bytes")
    manifest = {
        "source": "CALCUSEUM, Vintage Electronic Calculators (https://www.calcuseum.com)",
        "retrieved": datetime.date.today().isoformat(),
        "files": files,
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {MANIFEST.relative_to(ROOT)}. Review the change, then run generate-catalogue.py.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
