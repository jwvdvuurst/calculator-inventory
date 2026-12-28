"""Review a candidate download and, with the owner's approval, make it the pinned source.

    python -I scripts/promote-sources.py                   # show the differences; changes nothing
    python -I scripts/promote-sources.py --approve CODE    # promote exactly the candidate shown

scripts/fetch-calcuseum.py writes the candidate (data/source.candidate/ and
data/source-manifest.candidate.json). This script compares it with the pinned manifest
(data/source-manifest.json): the retrieval date, and for each page whether it is unchanged,
changed (size and SHA-256), added or removed. Promoting replaces the pinned pages and manifest and
removes the candidate. Then run scripts/generate-catalogue.py and review its refresh report.

Promoting changes what the catalogue is built from, so it needs the owner's decision about this
specific candidate. CODE is derived from the candidate manifest (its SHA-256), so an approval can only
promote the candidate it was given for. Record it in the commit message, for example
"Promote calcuseum pages of 2027-03-01 (owner approval CODE)". Running this script is the mechanism;
the owner's approval is the decision, and an agent must not supply CODE on its own.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = ROOT / "data" / "source"
MANIFEST = ROOT / "data" / "source-manifest.json"
CANDIDATE_DIR = ROOT / "data" / "source.candidate"
CANDIDATE_MANIFEST = ROOT / "data" / "source-manifest.candidate.json"


def approval_code(candidate_manifest: Path) -> str:
    return hashlib.sha256(candidate_manifest.read_bytes()).hexdigest()[:12]


def differences(pinned: dict | None, candidate: dict) -> list[str]:
    lines = [f"Retrieved: {pinned['retrieved'] if pinned else '(nothing pinned)'} -> {candidate['retrieved']}"]
    old = {f["file"]: f for f in (pinned or {}).get("files", [])}
    new = {f["file"]: f for f in candidate["files"]}
    for name in sorted(set(old) | set(new)):
        if name not in new:
            lines.append(f"  removed  {name}")
        elif name not in old:
            lines.append(f"  added    {name}: {new[name]['bytes']} bytes, {new[name]['sha256']}")
        elif old[name]["sha256"] == new[name]["sha256"]:
            lines.append(f"  same     {name}")
        else:
            lines.append(f"  changed  {name}: {old[name]['bytes']} -> {new[name]['bytes']} bytes, "
                         f"{old[name]['sha256'][:12]}… -> {new[name]['sha256'][:12]}…")
    return lines


def check_candidate(candidate: dict, candidate_dir: Path) -> None:
    for entry in candidate["files"]:
        name = entry["file"]
        if Path(name).name != name or not name.endswith(".htm"):
            raise SystemExit(f"Unexpected file name in the candidate manifest: {name!r}")
        path = candidate_dir / name
        if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
            raise SystemExit(f"{name}: missing or different from the candidate manifest. Fetch again.")


def promote(approve: str | None, source_dir: Path = SOURCE_DIR, manifest: Path = MANIFEST,
            candidate_dir: Path = CANDIDATE_DIR, candidate_manifest: Path = CANDIDATE_MANIFEST) -> int:
    if not candidate_manifest.exists():
        print("No candidate. Run scripts/fetch-calcuseum.py first.")
        return 1
    candidate = json.loads(candidate_manifest.read_text(encoding="utf-8"))
    check_candidate(candidate, candidate_dir)
    pinned = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else None
    print("\n".join(differences(pinned, candidate)))
    code = approval_code(candidate_manifest)
    if approve is None:
        print(f"\nNothing was changed. To promote exactly this candidate, the owner runs:\n"
              f"    python -I scripts/promote-sources.py --approve {code}")
        return 2
    if approve != code:
        print(f"\nThe approval code does not match this candidate ({code}). Nothing was changed.")
        return 2
    source_dir.mkdir(parents=True, exist_ok=True)
    for entry in (pinned or {}).get("files", []):
        if entry["file"] not in {f["file"] for f in candidate["files"]}:
            (source_dir / entry["file"]).unlink(missing_ok=True)
    for entry in candidate["files"]:
        shutil.copyfile(candidate_dir / entry["file"], source_dir / entry["file"])
    manifest.write_bytes(candidate_manifest.read_bytes())
    candidate_manifest.unlink()
    shutil.rmtree(candidate_dir)
    print(f"\nPromoted (owner approval {code}). Record it in the commit message. "
          "Next: python -I scripts/generate-catalogue.py, then review data/catalogue-report.json (refresh).")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--approve", metavar="CODE", help="the approval code shown for this candidate")
    return promote(parser.parse_args().approve)


if __name__ == "__main__":
    sys.exit(main())
