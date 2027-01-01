# Catalogue suggestion workflow

When someone suggests calculators for the catalogue in an issue, this workflow checks each one. It proposes only verified, new models to the maintainer as a pull request, and reports on the issue what happened to every line.

> **AI investigates and proposes. Deterministic software validates and enforces. The maintainer approves.**

Status (2026-12-30): implemented and tested locally with fixtures. **Not yet run on GitHub.** By default it reports only; it opens pull requests only after the maintainer sets `CATALOGUE_CONTRIBUTION_MODE`. See [operations.md](operations.md) for activation and the checklist, and [docs/VALIDATION.md](../VALIDATION.md) for what was verified.

| Document | Contents |
| --- | --- |
| This file | Architecture, lifecycle, contracts, configuration, permissions and secrets |
| [operations.md](operations.md) | Activation, dry runs, retries, human review, cost limits, rollback and disabling |
| [threat-model.md](threat-model.md) | Threats, controls and residual risks |
| [evaluation.md](evaluation.md) | Tests, guard evaluations and live evaluations |
| [ai-hub-feedback.md](ai-hub-feedback.md) | Suggested improvements to the shared AI Hub (not applied there) |
| [../adr/](../adr/) | Architecture decision records 0001 to 0004 |
| [.github/skills/calculator-verification/](../../.github/skills/calculator-verification/SKILL.md) | The verification method: [evidence policy](../../.github/skills/calculator-verification/references/evidence-policy.md), [trusted sources](../../.github/skills/calculator-verification/references/trusted-sources.md), [identity policy](../../.github/skills/calculator-verification/references/identity-policy.md), [output contract](../../.github/skills/calculator-verification/references/output-contract.md) |

## Architecture

The workflow is a [GitHub Agentic Workflow](https://github.github.com/gh-aw/) (gh-aw v1.5.6, a technical preview), with GitHub Copilot as the AI engine. gh-aw compiles the Markdown source [.github/workflows/catalogue-contribution.md](../../.github/workflows/catalogue-contribution.md) into the Actions workflow [catalogue-contribution.lock.yml](../../.github/workflows/catalogue-contribution.lock.yml). Only the lock file runs. It is generated: never edit it by hand.

The workflow has four parts. Only the last can change anything:

```mermaid
flowchart LR
    I[Issue with the<br/>catalogue-suggestion label] --> P
    subgraph A["Agent job (read-only token)"]
        P["prepare<br/>deterministic brief"] --> R["Copilot agent<br/>web-fetch through the firewall"]
    end
    R -- "submit_verification<br/>(one JSON proposal)" --> D["Threat detection<br/>(gh-aw)"]
    D -- "only on success" --> S
    subgraph S["submit_verification job (write token, no AI)"]
        V["process<br/>validate, recheck, check evidence"] --> X{"verified &gt; 0<br/>and pull-request mode?"}
        X -- yes --> AP["apply, generate,<br/>check-diff, tests"] --> PR["branch catalogue/issue-N<br/>pull request, assigned"]
        X -- no --> C
        PR --> C["issue report<br/>(one comment, updated)"]
    end
    PR -.-> M(("Maintainer<br/>reviews and merges"))
```

| Part | Runs as | Can do | Code |
| --- | --- | --- | --- |
| Pre-agent step `prepare` | Agent job, `contents: read`, `issues: read` | Read the issue; write the brief | [scripts/catalogue_contribution.py](../../scripts/catalogue_contribution.py) `prepare` |
| Copilot agent | Agent job, sandboxed by gh-aw, outbound traffic through the AWF firewall (allowlist of 41 domains) | Fetch allowed web pages, read the brief and the skill, call `submit_verification` once. No GitHub tools, no write token, no shell beyond four `cat` commands | Prompt in the workflow source, [agent](../../.github/agents/catalogue-verifier.agent.md), [skill](../../.github/skills/calculator-verification/SKILL.md) |
| Threat detection | gh-aw's own job | Stop the run when the agent output looks like prompt injection, a secret leak or malicious code (`continue-on-error: false`) | gh-aw |
| `submit_verification` | Custom safe-output job, `contents`, `issues`, `pull-requests: write`; no AI | Everything that changes the repository, decided by deterministic code | `process`, `apply`, `check-diff`, `render-*`, `publish-*` subcommands |

The AI's output is a **proposal**, nothing more. The privileged job checks it again from scratch:

- It parses the issue again and compares the proposal with that (the digest of the submitted lines).
- It validates the proposal against [schemas/verification-proposal.schema.json](../../schemas/verification-proposal.schema.json).
- It fetches every cited page itself, through its own address checks, and looks for the quoted text.
- It applies the acceptance and identity policies, and checks the catalogue again for duplicates.

Then the code applies the change, the generator rebuilds the catalogue, `check-diff` limits what may change, and the tests run. The maintainer's review and merge stay manual. The workflow never approves or merges.

Why this shape, and not a simpler or a more autonomous one: [ADR 0001](../adr/0001-ai-proposes-deterministic-code-decides.md) (AI proposes, code decides), [ADR 0002](../adr/0002-gh-aw-with-copilot.md) (gh-aw with Copilot), [ADR 0003](../adr/0003-contributed-entries-file.md) (a separate append-only file), [ADR 0004](../adr/0004-report-mode-by-default.md) (report mode by default, maintainer-started runs).

## Lifecycle

```mermaid
sequenceDiagram
    actor U as Contributor
    actor M as Maintainer
    participant G as GitHub
    participant A as Agent job
    participant S as submit_verification
    U->>G: Opens a suggestion issue (form, label catalogue-suggestion)
    alt opened by the owner or a maintainer
        G->>A: Run starts
    else anyone else
        M->>G: Adds label catalogue-verify, or dispatches the workflow
        G->>A: Run starts
    end
    A->>A: prepare: parse, classify, compare with the catalogue
    A->>A: Copilot researches the NEEDS_RESEARCH lines
    A->>S: proposal (after threat detection)
    S->>S: process: validate, recheck, fetch and check evidence
    opt pull-request mode and at least one VERIFIED
        S->>S: apply, generate --reuse-pinned-listing, check-diff, Python and browser tests
        S->>G: push catalogue/issue-N, open or update the PR, assign jwvdvuurst, request review
    end
    S->>G: post or update the report comment (not in dry-run)
    M->>G: Reviews the PR, merges or closes it
```

1. **Detect.** The run starts for `issues: opened` when the issue has the `catalogue-suggestion` label, for `issues: labeled` with `catalogue-verify`, or for a manual `workflow_dispatch`. gh-aw's `roles: [admin, maintainer]` check lets only the owner and maintainers start a run. A suggestion from anyone else waits until a maintainer labels it. ([ADR 0004](../adr/0004-report-mode-by-default.md))
2. **Classify.** `prepare` decides deterministically whether the issue is a contribution: the label, plus the form's `### Calculators` section with 1 to 20 lines. An issue with the label but without any form headings (written by hand, pasted from "Copy as text", or from a client that does not show the form) is read as well: its lines containing `|` are the calculators. Without the label it is `not-a-contribution`. With other headings but no Calculators section, with no calculator lines, with more than 20 lines or with too much text it is `malformed`. In both cases the agent stops with `noop`. The app lets the user send at most 20 calculators per suggestion.
3. **Parse and validate.** Each line `brand | model | year | type` gets a status:
   - `REJECTED`: unsafe characters, too long, no model, or a brand the app does not have (with a suggested spelling). A line rejected only for its brand is looked up later in the brand registers (step 7).
   - `DUPLICATE`: already in the catalogue, or repeated within the issue.
   - `NEEDS_RESEARCH`: everything else.

   It also enforces the limits: at most 20 lines, 20,000 characters of issue text, 200 characters per line. It clips control characters and redacts anything that looks like a credential. Source hints from the issue are kept only for hosts the policy trusts.
4. **Compare with the catalogue.** Exact matches are compared on normalised names: case, accents, punctuation, `+`/`plus`, `HP-`/`TI-` prefixes, calcuseum's `(version-N)`. Near matches (same prefix, or a similarity of at least 0.85) are listed as `possibleDuplicates`.
5. **Research.** The Copilot agent reads the brief and the skill, then fetches pages with `web-fetch` (at most 8 per entry, 60 per run). gh-aw's AWF firewall limits its traffic to the allowlisted domains.
6. **Propose.** The agent submits one JSON proposal with a status, a normalised entry and evidence (URL, exact quote, what it supports) for each line.
7. **Validate deterministically.** `process` runs the checks listed under [Evaluation in the privileged job](#evaluation-in-the-privileged-job). It also looks up each brand the app does not have in the brand registers (see [Brand registers](#brand-registers)).
8. **Recheck duplicates.** This happens just before deciding. The run sees the current default branch, and the open `catalogue/issue-*` branches of other suggestions. Runs are serialised (one concurrency group for the repository, queued).
9. **Apply and open a pull request.** This happens only in `pull-request` mode with at least one `VERIFIED` entry. No branch and no PR are created for zero entries.
   - `apply` appends the verified entries to [data/contributed-entries.json](../../data/contributed-entries.json).
   - `generate-catalogue.py --reuse-pinned-listing` rebuilds the catalogue and `index.html`.
   - `check-diff` enforces the allowed changes.
   - Both test suites run.
   - The branch `catalogue/issue-N` is force-pushed (it belongs to this issue alone), and the PR is created or updated, assigned to `jwvdvuurst` with a review request.
10. **Report.** One comment on the issue, found again by its hidden marker and updated on reruns. It has a table with every submitted line, its outcome and reason, the evidence checked, the PR link and the run link. A dry run writes the report to the run summary only. The `result.json` is kept as a run artifact for 30 days.

### Statuses

| Status | Meaning | Decided by |
| --- | --- | --- |
| `VERIFIED` | A real model of a catalogue brand, not in the catalogue, confirmed by evidence the job itself checked. Eligible for the PR | Agent proposes; `process` confirms or downgrades |
| `DUPLICATE` | Already in the catalogue, repeated in the issue, or already in another open suggestion PR | `prepare` or `process` (the agent's claim only counts when the IDs it gives exist) |
| `UNCERTAIN` | Not enough checkable evidence, a similar catalogue entry not ruled out, a name or brand the agent changed, a proposal that does not meet a policy, or a brand the app does not have that a brand register lists | Agent or `process` (every failed check downgrades to this) |
| `CONFLICTING` | Sources contradict each other on identity | Agent |
| `REJECTED` | Not a calculator line, unsafe, a brand that the app does not have and no brand register lists, or out of scope | `prepare`, `process` or agent |
| `ERROR` | No valid proposal, or every evidence page failed for network reasons; try again later | `process` |

Deterministic outcomes always win over the agent: a line `prepare` marked `DUPLICATE` or `REJECTED` stays so, whatever the agent says. The one exception is also deterministic: `process` raises a line rejected only for its brand to `UNCERTAIN` when a brand register lists the brand. The agent can only ever lower a line to a more cautious status. It can raise one only to `VERIFIED`, and `process` checks that claim in full.

## Maintainer approval

For models the check left `UNCERTAIN` that the maintainer researched and wants in the catalogue ([ADR 0005](../adr/0005-maintainer-approval-by-comment.md)). The maintainer comments on the suggestion issue:

```text
/catalogue-approve
Casio | fx-9860G II | 2008 | Graphing | https://example.org/fx-9860g-ii https://example.org/manual.pdf
HP | 10bII | | | https://example.org/hp-10bii
```

- One line per model: `brand | model | year | type | sources`. Year (`1976`, or `~1976` when approximate) and type may be empty; the type must be one the catalogue uses. Sources: 1 to 3 https addresses separated by spaces; any site, since the maintainer vouches for them.
- `.github/workflows/catalogue-approval.yml` handles the comment. It runs **no AI**. It starts only for a comment by the repository owner on an issue, and the script checks again that the author is `maintainer` in the configuration and that the issue has the `catalogue-suggestion` label.
- `approve` checks every line: a brand the app has (a new brand is still a change to the app), the model not in the catalogue and not in an open `catalogue/issue-*` or `catalogue/approved-*` branch, year and type valid, sources well-formed. A model close to a catalogue entry, or not one of the suggested lines, is flagged, not refused.
- **All or nothing.** If any line is refused, nothing is added; the reply says which line and why. Correct it and post the approval again.
- An accepted approval goes through the same `apply`, `generate-catalogue.py --reuse-pinned-listing`, `check-diff` and both test suites as a verified addition. The entries get `"approvedBy": "<maintainer>"` and the maintainer's sources in `src`. The branch is `catalogue/approved-N`; the PR is assigned to the maintainer and says that the models were not verified by the automated evidence check.
- The workflow replies with one comment (its own hidden marker), updated when the approval is posted again. `result.json` is kept as an artifact for 90 days.
- It works whether or not pull-request mode is on: posting the command is the explicit request.
- It shares the concurrency group `catalogue-suggestion` (queued, nothing cancelled) with the suggestion check, so the two never check the open catalogue PRs at the same moment and publish the same model twice. An approval posted during a check waits for it.

## Contracts

| Contract | Version | Produced by | Consumed by |
| --- | --- | --- | --- |
| Issue form [.github/ISSUE_TEMPLATE/calculator-suggestion.yml](../../.github/ISSUE_TEMPLATE/calculator-suggestion.yml) | contribution format 1: `### Calculators` lines `brand \| model \| year \| type`, `### Sources (optional)` | The app (Manage → Suggest for the catalogue) or a person | `prepare` |
| Brief [schemas/contribution-submission.schema.json](../../schemas/contribution-submission.schema.json) | `briefVersion` 1.0 | `prepare` | The agent |
| Proposal [schemas/verification-proposal.schema.json](../../schemas/verification-proposal.schema.json) | `schemaVersion` 1.0 | The agent, through `submit_verification` | `process` |
| Result `result.json` | `resultVersion` 1.0 | `process` | `apply`, `render-pr`, `render-report`, the live grader |
| Contributed entries [data/contributed-entries.json](../../data/contributed-entries.json) | catalogue record fields plus `issue` and `src` | `apply` (append only) | `generate-catalogue.py` |

The proposal schema is strict: `additionalProperties: false` everywhere. It has no fields for file patches, branch names, labels or merging. A proposal with such fields (for example `autoMerge` or `patch`) is invalid, and every line not already decided by `prepare` becomes `ERROR`; the guard evaluations test this. `issueNumber` and `submissionDigest` must match what `process` computes again from the live issue. An issue edited during the run therefore invalidates the proposal.

## Policies

The [skill references](../../.github/skills/calculator-verification/references/) state the policies for the agent. The code in `Evaluator` enforces them, with the numbers from [config/catalogue-contribution.json](../../config/catalogue-contribution.json):

- **Evidence acceptance:** a `VERIFIED` line needs evidence whose quote `process` found on the fetched page, naming both the manufacturer and the model. That evidence must come from:
  - a manufacturer source (tier 1), or
  - at least **2 independent** specialist sources (tier 2, counted by source family: copies and archives count as their origin), or
  - one strong specialist source, if `allowSingleStrongSpecialist` is on. It is **off**.

  Reference sites (tier 3, such as Wikipedia) and search results never count. A year is kept only if a confirmed tier 1–2 quote contains it. A type is kept only with confirmed category evidence and a form the catalogue already uses. Otherwise they stay empty, with a warning.
- **Trusted sources:** the `sources` list in the configuration, with tier, family and the brands a manufacturer site speaks for. The firewall allowlist in the workflow must equal this list; a unit test checks that.
- **Brand registers:** see [Brand registers](#brand-registers).
- **Identity:** the brand must be the submitted brand. The model must share a normalised key with the submitted model (`HP 10bII` and `10bII` are the same; `fx-991ES` and `fx-991ES PLUS` are not). Every near match in the brief must be addressed in `distinctFrom` with a reason. A renamed or rebranded model stays `UNCERTAIN` for the maintainer to decide.

### Brand registers

The app knows a fixed set of brands. A new brand needs a change to the app (the brand table in `index.html` and the generator), which the workflow is not allowed to make. A suggestion for a brand the app does not have is therefore never `VERIFIED`. It is not simply rejected either. `process` reads the pages in `brandRegisters` in the configuration (in the same evidence budget, each page once per run):

| Page | Format | How the brand must appear |
| --- | --- | --- |
| [calculator.org manufacturer list](https://www.calculator.org/ManufacturerList.html) | `name-per-line` | as a whole line of the list ("Omron") |
| [UvA computer museum, calculator list](https://ub.fnwi.uva.nl/computermuseum/calclist.html) | `year-brand-model` | at the start of a line, right after a year ("1972 Olympia ICR 412") |
| [Stuttgart computer museum, collection](https://computermuseum.informatik.uni-stuttgart.de/cm003_en.html) | `year-brand-model` | as above ("1966 Busicom HL-21") |

Names are compared whole and normalised (case, accents, punctuation): "OMRON" matches "Omron", "Omronix" does not. When a register lists the brand, the line becomes `UNCERTAIN` with the register's link as evidence: the maintainer can add the brand and the model by hand. The model itself is not checked. When none does, the line stays `REJECTED`; if no register could be read, the report warns that a rerun can look the brand up. A register must be a trusted source and cannot be an archived copy (`load_config` checks this). In the third dry run (2026-12-30), the Stuttgart list could not be reached from GitHub's runner (connection failed), although it answers from a workstation. Brands listed only there are therefore not found.

## Configuration

| Item | Where | Default | Notes |
| --- | --- | --- | --- |
| Labels, maintainer, branch prefix, report marker | `config/catalogue-contribution.json` | `catalogue-suggestion`, `catalogue-verify`, `jwvdvuurst`, `catalogue/issue-` | Change the label names in the issue form too |
| Limits (lines, characters, evidence, fetch size and time) | same | see the file | Unit-tested |
| Acceptance policy, trusted sources, brand aliases | same | tier 1, or 2 × tier 2 | Change the workflow's `network.allowed` with `sources` |
| Brand registers | same, `brandRegisters` | the three lists above | Each must be a page of a trusted source |
| Mode | Repository variable `CATALOGUE_CONTRIBUTION_MODE` | unset = `report` | `pull-request` enables branches and PRs |
| AI limits | Workflow front matter | 30 min, 80 turns, 300 AI credits per run, 1,500 per day | gh-aw enforces these; the daily limit is skipped for runs started by hand (see [operations.md](operations.md#cost-and-consumption)) |
| Concurrency | Workflow front matter | group `catalogue-suggestion`, queued | Keeps duplicate rechecks sound |

After changing the workflow source, recompile with gh-aw v1.5.6: `gh aw compile catalogue-contribution`. Commit both files. CI ([catalogue-validation.yml](../../.github/workflows/catalogue-validation.yml)) recompiles with a checksum-verified gh-aw binary and fails if the lock file differs.

## Permissions, secrets and subscriptions

| Need | Why | Required |
| --- | --- | --- |
| **GitHub Copilot licence** for the account that owns the token below | Copilot is the engine; its requests count against that account's Copilot plan (premium requests). This may cost money beyond the plan's allowance; the maintainer decides | Yes |
| Secret **`COPILOT_GITHUB_TOKEN`** | A fine-grained personal access token of that account with the account permission **Copilot Requests: Read** and no repository access. On a personal repository `copilot-requests: write` is not available, so gh-aw needs this token | Yes |
| Secret **`CATALOGUE_PR_TOKEN`** | A fine-grained token with *Contents* and *Pull requests* read/write on this repository only. A PR opened with the default `GITHUB_TOKEN` does not start the CI workflow. With this token it does. Without it the workflow still works, but the PR's checks show only after the maintainer pushes to it or reruns them | Optional |
| Settings → Actions → General → **Allow GitHub Actions to create and approve pull requests** | Needed for `GITHUB_TOKEN` to open the PR (when `CATALOGUE_PR_TOKEN` is not set). The workflow never approves | For PR mode |
| Labels `catalogue-suggestion`, `catalogue-verify` | Trigger and recheck | Yes |
| Branch protection or a ruleset on `main` | Requires the PR and its checks; no direct pushes. `catalogue/issue-*` and `catalogue/approved-*` must stay writable for the workflows | Strongly recommended |

Job permissions are declared per job in the lock file: the agent job has read only; the write permissions exist only in `submit_verification`, which runs no AI. The approval workflow has no permissions at the top level and `contents`, `issues` and `pull-requests: write` in its one job, which runs no AI either; it uses the same optional `CATALOGUE_PR_TOKEN`. No paid service other than the Copilot plan is used. See [operations.md](operations.md#activation) for the exact steps.

## Evaluation in the privileged job

These are the checks `process` runs, in order, for each line. Each check that fails sets the status shown and stops:

1. Classification and line status from `prepare` again (`DUPLICATE`/`REJECTED` are final).
2. Proposal present, under 200,000 characters, valid JSON without duplicate keys, schema valid, bound to this issue and these lines → otherwise `ERROR` for every line.
3. Brand equals the submitted brand; model shares a key with the submitted model; safe characters → `UNCERTAIN`.
4. Exact match in the catalogue now → `DUPLICATE`. The same model in another open suggestion branch → `DUPLICATE`.
5. Every near match addressed in `distinctFrom` → `UNCERTAIN`.
6. Evidence: each URL must pass the source policy:
   - a trusted source that accepts automated access (an archived copy counts as its original site);
   - HTTPS on port 443, no user name or password, a host name and no IP literal;
   - the host and every redirect resolve to public addresses only, and the connection is made to the checked address;
   - at most 3 redirects, 3 MB and 15 s; text or HTML only.

   The exact quote must be on the page and name the model, and the page must show the manufacturer. Then the acceptance policy applies → `UNCERTAIN`, or `ERROR` when only network failures prevented it.
7. Record built from checked facts only; year, type and tags only when backed.

`apply` checks again that every record is valid and new before appending. `check-diff` then requires:

- Only the five allowed files may change: `data/contributed-entries.json`, `data/catalogue.json`, `data/catalogue-report.json`, `index.html` and `sw.js`.
- The contributed file may only grow, by this issue's entries.
- No existing catalogue record or alias may change.
- `index.html` may differ only in the embedded catalogue (a JSON data block, not hashed by the CSP) and the version stamp. Its Content Security Policy must stay exactly the same.
- `sw.js` may differ only in its version.

## Known limitations and future improvements

- **Partly tested on GitHub.** Two dispatched dry runs passed (runs 52747797103 and 52751737980; see [VALIDATION.md](../VALIDATION.md)). They covered Copilot, the firewall and threat detection. Label triggers, report comments and PR creation are still untested.
- **Used for triage (owner's decision, 2026-12-30).** In the dry runs, none of the real models was verified. The reports help the maintainer: they catch duplicates, unknown brands and malformed lines, and they give a head start on research. Most additions still need the maintainer's own check; the result goes in through a [maintainer approval](#maintainer-approval) (since 2026-12-31) rather than by hand.
- gh-aw is a technical preview (all releases pre-release). The lock file pins v1.5.6 and its actions by SHA; upgrades need a recompile and a review.
- The agent can only use `web-fetch`: gh-aw's `web-search` is not available with the Copilot engine. It finds pages through the trusted sources' own URL patterns and indexes, so recall for obscure models is limited. This is acceptable, because precision comes first.
- The evidence check matches exact quoted text. Pages that render their text with JavaScript give `UNCERTAIN`.
- casio.com and hpmuseum.org refuse automated requests (403, 2026-12-30). They are marked `automatedAccess: false`: never fetched and never counted, not even as archived copies. Casio models therefore need casio.co.jp or two specialist sites. Recall for Casio and HP is lower; neither dry run verified any of the 5 real models.
- Source families are per site. Two sites that copied from a third site they do not name count as independent.
- Contributed entries have no form or tags unless confirmed. The maintainer can add them in review.
- Not implemented: a scheduled sweep of unlabeled suggestions.
- When a release contains a model a user had added themselves, the app offers to move their mark and details to the catalogue entry (see [ARCHITECTURE.md](../ARCHITECTURE.md), "Added calculators now in the catalogue"). It matches exact brand and model names only, so a model the catalogue spells differently is not offered.
- The repository is public while the catalogue data publication is not cleared; see [DATA-SOURCES.md](../../DATA-SOURCES.md) and [threat-model.md](threat-model.md).
