# ADR 0005: The maintainer approves uncertain models with a comment, through the same checks and a pull request

- Status: accepted (implemented, tested locally; not yet run on GitHub)
- Date: 2026-12-31

## Context

The suggestion check is used for triage ([ADR 0004](0004-report-mode-by-default.md), decision of 2026-12-30). In three dry runs no real model came back `VERIFIED`: casio.com and hpmuseum.org refuse automated access, and most models are `UNCERTAIN`. The maintainer then researches them and, until now, added the ones that hold up to `data/manual-entries.json` by hand. That bypasses the duplicate recheck, `check-diff`, the tests in the job and the pull request with its audit trail. The owner asked for verified additions to arrive as a branch and a PR assigned to them.

## Decision

1. The maintainer approves models in a **comment on the suggestion issue**: `/catalogue-approve` on the first line, then one `brand | model | year | type | sources` line per model. A label was considered, but it cannot carry the lines, the year, the type or the sources.
2. A **separate, plain GitHub Actions workflow** (`.github/workflows/catalogue-approval.yml`) handles it. It runs no AI: the maintainer has done the research, so there is nothing to investigate. It starts only for a comment by the repository **owner** (`author_association`) on an issue, not a pull request. `scripts/catalogue_contribution.py approve` checks again that the author is the configured maintainer and that the issue has the suggestion label.
3. Each line is held to the catalogue's rules: a brand the app has, a catalogue form, a year in range, 1 to 3 https sources, not in the catalogue and not in an open catalogue PR. A model close to a catalogue entry, or one that was not suggested in the issue, is flagged in the reply and the PR, not refused. **All or nothing**: one refused line and nothing is added.
4. An accepted approval goes through the same steps as a verified addition: `apply` (the entry gets `approvedBy`), `generate-catalogue.py --reuse-pinned-listing`, `check-diff`, both test suites, a push to **`catalogue/approved-N`**, and a PR assigned to the maintainer. It has its own branch, so it does not overwrite the verified PR on `catalogue/issue-N`, and duplicate checks see both.
5. The PR says plainly that the models were **not verified by the automated evidence check** and lists the maintainer's sources.

## Consequences

- Every addition to the catalogue now goes through the same deterministic gate and a reviewed PR, whoever did the research.
- `data/contributed-entries.json` gains an optional key, `approvedBy`. The generator drops it from the app's catalogue, as it drops `src` and `issue`.
- A second workflow with write permissions is triggered by issue comments. The owner check, the second author check in code, the absence of `${{ }}` in shell scripts and the all-or-nothing rule limit what a stolen session or a pasted text could do. The PR is never merged automatically.
- Two catalogue PRs (for example a verified one and an approval) append to the same file, so the second needs the first merged and is then rebuilt by posting the approval again.

## Alternatives considered

- **Keep adding by hand to `manual-entries.json`:** no PR, no duplicate recheck against open PRs, no `check-diff`. Rejected for suggestions. It stays the route for models that did not come from a suggestion.
- **A command handled by the gh-aw workflow:** it would start a Copilot session for no reason and put the approval behind threat detection meant for AI output. Rejected.
- **Approve by line number only (`/catalogue-approve 2 4`):** UNCERTAIN lines have no checked year, type or source, and the maintainer often corrects the model name. Rejected.
