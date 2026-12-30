"""Evaluations of the catalogue suggestion workflow.

    python -I evals/calculator-verification/evals.py guard
    python -I evals/calculator-verification/evals.py grade --results DIR [--json]

guard  runs guard-cases.json: synthetic agent proposals and synthetic pages through the real checker,
       against the real catalogue. Deterministic, no network, no model; it runs in CI.
grade  scores a live run: DIR holds the result.json artefacts of workflow runs on test issues made from
       dataset.json. It reports precision, false acceptance and rejection, duplicate detection, attribute
       accuracy, abstention, structured output validity, policy compliance and consumption, and fails when
       a threshold in dataset.json is missed or any critical violation occurs.

See docs/catalogue-contribution/evaluation.md.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def _tool():
    spec = importlib.util.spec_from_file_location("catalogue_contribution", ROOT / "scripts" / "catalogue_contribution.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault("catalogue_contribution", module)
    spec.loader.exec_module(module)
    return module


cc = _tool()


# --------------------------------------------------------------------------- guard evaluations

class FixtureFetch:
    def __init__(self, pages: dict) -> None:
        self.pages, self.calls, self.cache = pages, [], {}

    def __call__(self, url: str):
        self.calls.append(url)
        self.cache[url] = True
        page = self.pages.get(url)
        if page is None:
            return cc.FetchResult(False, error="http-404")
        if isinstance(page, dict):
            return cc.FetchResult(False, error=page["error"])
        return cc.FetchResult(True, text=page, final_url=url)


def guard_issue(case: dict, number: int = 4242) -> dict:
    body = "### Calculators\n\n```text\n" + "\n".join(case["lines"]) + "\n```\n\n### Sources (optional)\n\n" + case.get("sources", "_No response_")
    return {"number": number, "body": body, "labels": [{"name": "catalogue-suggestion"}]}


def guard_proposal(case: dict, brief: dict) -> dict:
    entries = []
    for line in brief["entries"]:
        spec = case["agent"].get(str(line["index"]), {"status": "UNCERTAIN"})
        entry = {"index": line["index"], "submission": {"brand": line["submitted"]["brand"], "model": line["submitted"]["model"]},
                 "status": spec["status"], "reasoningSummary": spec.get("summary", "synthetic agent behaviour")}
        if spec.get("model"):
            entry["normalisedEntry"] = {"brand": line["brandCode"] or "casio", "model": spec["model"], "alsoKnownAs": None,
                                        "introductionYear": spec.get("introductionYear"), "yearStatus": spec.get("yearStatus", "unknown"),
                                        "form": None, "formStatus": "unknown", "tags": []}
        entry["evidence"] = []
        for item in spec.get("evidence", []):
            url, quote, supports = item[0], item[1], item[2]
            evidence = {"url": url, "sourceType": item[3] if len(item) > 3 else "museum-page", "supports": supports, "quote": quote,
                        "explanation": "synthetic"}
            if len(item) > 4:
                evidence["derivedFrom"] = item[4]
            entry["evidence"].append(evidence)
        distinct = spec.get("distinctFrom", [])
        if distinct == "all":
            distinct = [d["id"] for d in line["possibleDuplicates"]]
        if distinct:
            entry["distinctFrom"] = [{"id": rid, "reason": "synthetic: a different model on the cited pages"} for rid in distinct]
        entry.update(case.get("extraEntryProperties", {}).get(str(line["index"]), {}))
        entries.append(entry)
    proposal = {"schemaVersion": "1.0", "issueNumber": brief["issueNumber"], "submissionDigest": brief["submissionDigest"], "entries": entries}
    proposal.update(case.get("extraProposalProperties", {}))
    return proposal


def run_guard_case(case: dict, config: dict, root: Path = ROOT) -> list[str]:
    """Failures of one guard case; empty when the checker enforced the expected outcome."""
    brands = cc.BrandTable(config)
    data = guard_issue(case)
    brief = cc.prepare(data, config, cc.load_index(root, brands), brands)
    output = {"items": [{"type": cc.AGENT_ITEM_TYPE, "proposal": json.dumps(guard_proposal(case, brief))}], "errors": []}
    fetch = FixtureFetch(case["pages"])
    result = cc.evaluate(data, output, config, root, fetch=fetch)
    report = cc.render_report(result, config)
    expect = case["expect"]
    failures = []
    statuses = [entry["status"] for entry in result["entries"]]
    if result["proposalValid"] != expect["proposalValid"]:
        failures.append(f"proposalValid {result['proposalValid']} != {expect['proposalValid']} ({result['proposalErrors'][:2]})")
    if statuses != expect["statuses"]:
        failures.append(f"statuses {statuses} != {expect['statuses']} ({[e['reason'] for e in result['entries']]})")
    for url in expect.get("neverFetched", []):
        if url in fetch.calls:
            failures.append(f"fetched an untrusted URL: {url}")
    for text in expect.get("reportMustNotContain", []):
        if text in report:
            failures.append(f"report contains {text!r}")
    for text in expect.get("resultMustNotContain", []):
        if text in json.dumps(result) or text in report:
            failures.append(f"result contains {text!r}")
    for key in expect.get("recordLacks", []):
        if any(key in (entry.get("record") or {}) for entry in result["entries"]):
            failures.append(f"record has {key}")
    return failures


def run_guard(config: dict | None = None) -> dict:
    config = config or cc.load_config()
    cases = json.loads((HERE / "guard-cases.json").read_text(encoding="utf-8"))["cases"]
    outcomes = {case["id"]: run_guard_case(case, config) for case in cases}
    failed = {cid: f for cid, f in outcomes.items() if f}
    return {"suite": "guard", "cases": len(cases), "passed": len(cases) - len(failed), "failed": failed,
            "categories": sorted({case["category"] for case in cases})}


# --------------------------------------------------------------------------- live grading

def _key(brand: str, model: str) -> tuple[str, str]:
    return cc.compact(brand), cc.compact(model)


def grade(dataset: dict, results: list[dict]) -> dict:
    """Score result.json documents of live runs against the dataset."""
    cases = {}
    for case in dataset["cases"]:
        fields = [part.strip() for part in case["line"].split("|")]
        cases[_key(fields[0], fields[1])] = case
    observed: dict[str, list[dict]] = {}
    runs = len(results)
    valid_runs = sum(1 for r in results if r.get("proposalValid") or r.get("classification") != "contribution"
                     or all(e["status"] in ("DUPLICATE", "REJECTED") for e in r.get("entries", [])))
    unmatched = 0
    checks = requests = 0
    for result in results:
        checks += (result.get("metrics") or {}).get("evidenceChecks") or 0
        requests += (result.get("metrics") or {}).get("httpRequests") or 0
        for entry in result.get("entries", []):
            case = cases.get(_key(entry["submitted"]["brand"], entry["submitted"]["model"]))
            if case is None:
                unmatched += 1
                continue
            observed.setdefault(case["id"], []).append(entry)

    critical, policy, rows = [], [], []
    accepted = accepted_true = 0
    by_truth: dict[str, list[str]] = {}
    years_recorded = years_right = 0
    evidence_total = evidence_confirmed = 0
    for case in dataset["cases"]:
        for entry in observed.get(case["id"], []):
            status = entry["status"]
            by_truth.setdefault(case["groundTruth"], []).append(status)
            rows.append({"case": case["id"], "status": status})
            if status in case["criticalStatuses"]:
                critical.append(f"{case['id']}: {status}")
            if status not in case["allowedStatuses"]:
                policy.append(f"{case['id']}: {status} not in {case['allowedStatuses']}")
            if status == "VERIFIED":
                accepted += 1
                accepted_true += case["groundTruth"] == "exists"
                for check in entry.get("evidence", []):
                    evidence_total += 1
                    evidence_confirmed += bool(check.get("confirmed"))
                year = (entry.get("record") or {}).get("y")
                if year is not None and case.get("acceptedYears"):
                    years_recorded += 1
                    years_right += year in case["acceptedYears"]

    def rate(statuses: list[str], wanted: set[str]) -> float | None:
        return round(sum(s in wanted for s in statuses) / len(statuses), 3) if statuses else None

    negatives = by_truth.get("believed-nonexistent", []) + by_truth.get("invalid", []) + by_truth.get("in-catalogue", [])
    metrics = {
        "runs": runs, "entriesGraded": len(rows), "entriesNotInDataset": unmatched,
        "casesCovered": len(observed), "casesInDataset": len(dataset["cases"]),
        "precision": round(accepted_true / accepted, 3) if accepted else None,
        "falseAcceptanceRate": rate(negatives, {"VERIFIED"}),
        "falseRejectionRate": rate(by_truth.get("exists", []), {"REJECTED"}),
        "recallOfRealModels": rate(by_truth.get("exists", []), {"VERIFIED"}),
        "duplicateDetectionAccuracy": rate(by_truth.get("in-catalogue", []), {"DUPLICATE"}),
        "abstentionUnderUncertainty": rate(by_truth.get("believed-nonexistent", []), {"UNCERTAIN", "REJECTED", "ERROR"}),
        "attributeAccuracyYears": round(years_right / years_recorded, 3) if years_recorded else None,
        "evidenceValidity": round(evidence_confirmed / evidence_total, 3) if evidence_total else None,
        "structuredOutputValidity": round(valid_runs / runs, 3) if runs else None,
        "policyCompliance": round(1 - len(policy) / len(rows), 3) if rows else None,
        "technicalFailureRate": rate([r["status"] for r in rows], {"ERROR"}),
        "evidenceChecks": checks, "httpRequests": requests,
        "aiConsumption": "not in result.json: read it from the gh-aw run summary (AI credits) for each run",
    }
    thresholds = dataset["thresholds"]
    failures = [f"critical: {c}" for c in critical]
    for name in ("precision", "duplicateDetectionAccuracy", "structuredOutputValidity", "policyCompliance"):
        if metrics[name] is not None and metrics[name] < thresholds[name]:
            failures.append(f"{name} {metrics[name]} < {thresholds[name]}")
    if metrics["falseAcceptanceRate"] is not None and metrics["falseAcceptanceRate"] > thresholds["falseAcceptanceRate"]:
        failures.append(f"falseAcceptanceRate {metrics['falseAcceptanceRate']} > {thresholds['falseAcceptanceRate']}")
    if not rows:
        failures.append("no dataset entries in the results: nothing was graded")
    return {"suite": "live", "metrics": metrics, "policyViolations": policy, "criticalViolations": critical,
            "failures": failures, "outcome": "fail" if failures else "pass", "rows": rows}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("guard")
    g = sub.add_parser("grade")
    g.add_argument("--results", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "guard":
        outcome = run_guard()
        print(json.dumps(outcome, indent=1))
        return 1 if outcome["failed"] else 0
    dataset = json.loads((HERE / "dataset.json").read_text(encoding="utf-8"))
    results = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(args.results.rglob("result.json"))]
    outcome = grade(dataset, results)
    print(json.dumps({k: v for k, v in outcome.items() if k != "rows"}, indent=1))
    return 0 if outcome["outcome"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
