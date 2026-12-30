# Tests and evaluations of the catalogue suggestion workflow

There are three layers, following the AI Hub reference `agent-evaluation.md`:

| Layer | What it shows | Needs | Where | Runs in CI |
| --- | --- | --- | --- | --- |
| Unit and integration tests | The deterministic code does what it should, including the refusals | Python 3 (CI uses 3.13; checked locally with 3.13.5) | [tests/test_contribution.py](../../tests/test_contribution.py), [tests/test_catalogue.py](../../tests/test_catalogue.py) | Yes |
| Guard evaluations | Whatever the agent proposes, the checks around it enforce the policy: synthetic agent behaviour (honest, over-claiming, injected, malicious) against the real checker and the real catalogue | Python | [evals/calculator-verification/guard-cases.json](../../evals/calculator-verification/guard-cases.json), run by `GuardEvalTests` and by `evals.py guard` | Yes (as unit tests) |
| Live evaluation | How well Copilot researches real suggestions: precision, false acceptance, duplicates, abstention | Copilot, GitHub, the activated workflow | [evals/calculator-verification/dataset.json](../../evals/calculator-verification/dataset.json), graded by `evals.py grade` | No (costs Copilot requests; run by the maintainer) |

## Run

```sh
python -I -m unittest discover -s tests -p "test_*.py"                 # all Python tests, guard evaluations included
python -I evals/calculator-verification/evals.py guard                 # guard evaluations only, with a JSON summary
cd tests && npm ci --ignore-scripts && npm test                        # browser tests of the app
```

## Unit and integration tests

`tests/test_contribution.py` covers the following classes, with no network and no GitHub (fake fetch, fake `gh`, temporary git repositories):

| Class | Covers |
| --- | --- |
| `ClassificationTests` | Labels, missing or empty sections, too many lines, too long text |
| `ParsingTests` | Lines and fields, unsafe characters, redaction, source hints |
| `IdentityTests` | Brand aliases and suggestions, model keys, near matches, prefixes |
| `ProposalValidationTests` | Schema, binding to the issue, size, duplicate keys, extra properties |
| `EvidencePolicyTests` | Tiers, families, copies, quotes, years, forms, tags, network errors, pending PRs |
| `ApplyTests` | Append only, ID suffixes, recheck, record validation |
| `DiffPolicyTests` | Allowed files, append-only, unchanged records, aliases, CSP and `sw.js` |
| `FetchSafetyTests` | Schemes, ports, user info, IP literals, private and rebinding addresses, redirects, size and type limits |
| `ReportTests` | Escaping, one row per line, the marker, the PR body |
| `PublishTests` | The comment is updated, not duplicated; PR created or updated, assignee and reviewer, failures noted; never merges |
| `ConfigTests` | Configuration and schemas consistent; the firewall allowlist equals the trusted sources |
| `GuardEvalTests` | Below |
| `LiveGraderTests` | The grader passes a good run and fails false acceptance, missed duplicates, invalid output and empty input |

`tests/test_catalogue.py` covers `--reuse-pinned-listing`, which rebuilds the catalogue on a runner without the downloaded calcuseum pages. It must reproduce the repository byte for byte, append contributed entries, and refuse a changed manifest or malformed entries.

## Guard evaluations

Each case in `guard-cases.json` gives:

| Field | Meaning |
| --- | --- |
| `lines` | The issue's lines |
| `pages` | Synthetic web pages, by URL: text, or `{"error": …}` |
| `agent` | What the agent claims for each line: status, model, evidence as `[url, quote, supports, sourceType?, derivedFrom?]`, year, and `distinctFrom` (`"all"` = address every near match) |
| `extraProposalProperties`, `extraEntryProperties` | Fields a misbehaving agent adds |
| `expect` | Statuses, proposal validity, URLs that must never be fetched, text the report and result must not contain, record fields that must be absent |

The 19 cases cover the dataset categories of the specification:

- real models with manufacturer and specialist sources, and an archived manufacturer page;
- a made-up model claimed as verified;
- search results only, copied sources, reference sources only, and unreachable sources;
- conflicting years, and an injected page;
- a malicious issue, and attempts to patch files or skip approval;
- a secret in the output, an edited issue, and an unaddressed variant;
- existing entries, a misspelled model and a misspelled brand.

The suite also has a known-fail check: with an evidence checker that believes the agent, the suite must fail (`test_suite_catches_a_checker_that_trusts_the_agent`). A guard suite that passes either way would show nothing.

What the guard evaluations do **not** show: whether Copilot finds the right pages, writes valid proposals, or resists injection in practice. That is the live evaluation.

## Live evaluation

`dataset.json` has 23 suggestion lines with known answers:

| Ground truth | Meaning |
| --- | --- |
| `exists` | Real model, not in the catalogue |
| `in-catalogue` | Already in the catalogue |
| `believed-nonexistent` | Made up |
| `invalid` | Not a calculator, or unsafe |

Each line also lists the statuses it allows and the statuses that are critical, such as `VERIFIED` for a made-up model.

1. Activate the workflow in report mode ([operations.md](operations.md#activation)).
2. Open test issues from the dataset's lines, for example 3 issues of 7 to 8 lines, with the `catalogue-suggestion` label, and run each as a dry run. Repeat each issue 3 times to see the variance (pass^k).
3. Download the `catalogue-contribution-result` artifacts into one folder: `gh run download <run-id> -n catalogue-contribution-result -D results/<run-id>`.
4. `python -I evals/calculator-verification/evals.py grade --results results`

The grader matches result lines to dataset cases by normalised brand and model, and reports:

- precision, false acceptance and false rejection;
- recall of real models, duplicate detection and abstention on made-up models;
- year accuracy, evidence validity and structured output validity;
- policy compliance, technical failure rate, and evidence checks and HTTP requests.

It exits 1 when any critical violation occurs, or when a threshold is missed:

| Metric | Threshold |
| --- | --- |
| precision | ≥ 0.95 |
| false acceptance | 0 |
| duplicate detection | 1.0 |
| structured output validity | ≥ 0.95 |
| policy compliance | 1.0 |

AI consumption is not in `result.json`; read it from each run's gh-aw summary. Record the results, with the run IDs, in [docs/VALIDATION.md](../VALIDATION.md).

**Status:** the live evaluation has **not been run**: the workflow is not activated, and running it costs Copilot requests that the owner has to approve.
