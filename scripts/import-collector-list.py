"""Select entries from the owner's collector list and write data/collector-entries.json.

    python -I scripts/import-collector-list.py

Input:  data/collector-list.csv (columns Brand, Model, Status, Source URLs), compiled by the owner
        from calculator-museum.nl, oldcalculatormuseum.com, vintage-calculators.nl,
        electronixandmore.com and datamath.org.
Output: data/collector-entries.json, read by generate-catalogue.py.

Selection:
1. Models of brands the catalogue already has (from calcuseum) that the catalogue does not list.
   A model counts as listed when its name, compared without case, accents, punctuation, calcuseum's
   "(version-N)" suffix and a leading brand prefix (HP-, TI-, Canola), and reading € as "euro", equals the
   model or a name in brackets after it, the
   "also known as" name, the label or the product number of a catalogue entry of that brand.
2. All models of new brands with at least the average number of models per brand in the list.

The list is untrusted input: text with markup, control, bidi or zero-width characters is rejected.
Run generate-catalogue.py afterwards.
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
import statistics
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIST = ROOT / "data" / "collector-list.csv"
CATALOGUE = ROOT / "data" / "catalogue.json"
OUTPUT = ROOT / "data" / "collector-entries.json"

# Brand names in the list -> brand codes of the catalogue (calcuseum brands and Curta).
EXISTING = {"canon": "canon", "casio": "casio", "curta": "curta", "hewlett-packard": "hp",
            "sharp": "sharp", "sinclair": "sinclair", "texas instruments": "ti"}
# Brand names in the list -> brand codes for new brands. Must match BRANDS in index.html.
NEW = {"commodore": "commodore", "friden / singer": "friden", "monroe": "monroe", "philips": "philips",
       "radio shack": "radioshack", "remington / sperry": "remington", "victor": "victor",
       "wang laboratories": "wang"}
# Prefixes that calcuseum leaves out of model names ("41C", not "HP-41C").
PREFIX = {"hp": ("hp",), "ti": ("ti",), "canon": ("canola",)}
STRIP = {"hp": re.compile(r"^HP-(?=[0-9])"), "ti": re.compile(r"^TI-(?=[0-9])")}
UNSAFE_TEXT = re.compile(r"[\x00-\x1f\x7f<>\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]")


def compact(text: str) -> str:
    text = unicodedata.normalize("NFD", text.replace("€", "euro"))
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\(version-[0-9]+\)", "", text))


def keys(text: str, code: str) -> set[str]:
    key = compact(text)
    found = {key}
    # A name in brackets is another name of the same model: "2000 (Euro 2000)".
    for inner in re.findall(r"\(([^)]*)\)", text):
        if not re.fullmatch(r"version-[0-9]+", inner, re.IGNORECASE) and compact(inner):
            found.add(compact(inner))
    for prefix in PREFIX.get(code, ()):
        if key.startswith(prefix) and len(key) > len(prefix):
            found.add(key[len(prefix):])
    return found


def slug(text: str) -> str:
    text = text.replace("+", " plus ").replace("€", " euro ").replace("&", " and ")
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def main() -> int:
    raw = LIST.read_bytes()
    rows = list(csv.DictReader(raw.decode("utf-8-sig").splitlines()))
    if not rows or set(rows[0]) != {"Brand", "Model", "Status", "Source URLs"}:
        raise SystemExit("Unexpected columns in the collector list")
    for row in rows:
        for field in ("Brand", "Model", "Source URLs"):
            value = (row[field] or "").strip()
            if not value or len(value) > (1000 if field == "Source URLs" else 200) or UNSAFE_TEXT.search(value):
                raise SystemExit(f"Invalid {field} in the collector list: {row!r}")
            row[field] = re.sub(r"\s+", " ", value)

    counts: dict[str, int] = {}
    for row in rows:
        counts[row["Brand"]] = counts.get(row["Brand"], 0) + 1
    average = statistics.mean(counts.values())
    chosen = {brand for brand, n in counts.items() if n >= average and brand.lower() not in EXISTING}
    unmapped = {b for b in chosen if b.lower() not in NEW}
    if unmapped or {b.lower() for b in chosen} != set(NEW):
        raise SystemExit(f"Selected brands {sorted(chosen)} do not match NEW {sorted(NEW)}; update NEW and index.html")

    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))["calculators"]
    listed: dict[str, set[str]] = {}
    for c in catalogue:
        if c["id"].startswith("m-") and not c["id"].startswith("m-curta-"):
            continue  # earlier imports from this list must not hide their own rows
        for field in ("m", "k", "l", "p"):
            if c.get(field):
                listed.setdefault(c["b"], set()).update(keys(c[field], c["b"]))

    entries, ids, skipped = [], set(), 0
    for row in rows:
        name = row["Brand"].lower()
        code = EXISTING.get(name) or (NEW.get(name) if row["Brand"] in chosen else None)
        if code is None:
            continue
        if name in EXISTING and keys(row["Model"], code) & listed.get(code, set()):
            skipped += 1
            continue
        model = STRIP[code].sub("", row["Model"]) if code in STRIP else row["Model"]
        # The app accepts identifiers of at most 40 characters; leave room for a "-N" suffix.
        base = f"m-{code}-{slug(model)}"[:37].rstrip("-")
        rid, n = base, 2
        while rid in ids:
            rid, n = f"{base}-{n}", n + 1
        ids.add(rid)
        entry = {"id": rid, "b": code, "m": model}
        if model != row["Model"]:
            entry["k"] = row["Model"]
        entry["src"] = row["Source URLs"]
        entries.append(entry)

    per_brand: dict[str, int] = {}
    for e in entries:
        per_brand[e["b"]] = per_brand.get(e["b"], 0) + 1
    OUTPUT.write_text(json.dumps({
        "note": "Generated by scripts/import-collector-list.py from data/collector-list.csv. Do not edit by hand.",
        "list": {"file": "data/collector-list.csv", "sha256": hashlib.sha256(raw).hexdigest(), "rows": len(rows)},
        "selection": {"averageModelsPerBrand": round(average, 2), "newBrands": sorted(NEW.values()),
                      "alreadyListed": skipped, "added": dict(sorted(per_brand.items()))},
        "entries": entries,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(rows)} rows, average {average:.2f} models per brand; new brands {sorted(NEW.values())}; "
          f"{skipped} already listed; {len(entries)} entries {dict(sorted(per_brand.items()))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
