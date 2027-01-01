# Validation

This file records what was checked, how, and what was **not** checked. The statuses are **pass**, **fail**, **blocked**, **not-run** and **not-applicable**.

State: commit `7f5425a`, 2026-12-24. Tools: Python 3.13.5, Node.js 22.23.4, and playwright-core 1.57.0 (pinned dev dependency) with Chromium 143.0.7499.4 (build 1200).

## Change of 2026-12-31: fixes from the Copilot review of PR #14

- **Move checks what it moves.** The `adopt` operation carries the confirmed brand and model, and does nothing when the stored entry differs. The correction is worked out when the operation is applied, from the entry as stored. A replay after the move moves a mark or details that earlier unconfirmed changes put back under the old identifier. `Saving.verify` no longer expects those details under the old identifier.
- **Approvals and checks run one at a time.** The approval workflow uses the suggestion check's concurrency group `catalogue-suggestion` with `queue: max`, so approvals and checks never read the open catalogue PRs at the same time, and no waiting approval is dropped.

| Check | Result | Status |
| --- | --- | --- |
| New test: renamed by another window, not moved; year and type from the stored entry | Fails on the previous `index.html`, passes now | pass |
| New test: without Web Locks, mark, edit and move in one task; nothing left under the old identifier, no warning | Fails on the previous `index.html`, passes now | pass |
| `python -I -m unittest discover -s tests -p "test_*.py"` | 148 tests | pass |
| `npm test` (tests/) | 88 tests | pass |
| Shared concurrency group on GitHub | Not observed live | not-run |

Second round (two comments of the same review that were not in the first list):

- **An overwritten move is made again.** Without Web Locks, the save check also checks the catalogue entry for the mark and details the move carried, and a move this window already stored puts them back after an overwrite. A move that was never stored does not, so nothing another window deleted comes back.
- **Duplicates within one approval** are compared on all of a name's keys, as `apply` does. "Casio FX-999X" and "FX-999X" in one comment: the second line is refused, so `apply` does not fail.

| Check | Result | Status |
| --- | --- | --- |
| New browser test: overwritten move without Web Locks put back; with Web Locks a deleted calculator not brought back | Fails on the previous `index.html`, passes now | pass |
| New Python test: the same model with and without the brand in one approval | pass | pass |

Third round (Copilot's review of `6bf98b5`):

- **"+" counts when matching.** Adoption builds its own keys from the model and "also known as" names (with and without the brand) and reads "+" as "plus", so an added HP 48G+ is offered only 48G+ (314632), not 48G (46598).
- **A refused move expects nothing.** Without Web Locks, `Saving.verify` skips a move whose stored calculator no longer has the confirmed brand and model, so there are no retries and no false warning.
- **The result stays visible.** The result line is outside the panel; after the last move or keep it gets the focus (otherwise the next match's first button does).
- **Suggested lines by brand.** An approval's "suggested on line N" compares brand and model, so an HP X-100 does not match a suggested Casio X-100.

| Check | Result | Status |
| --- | --- | --- |
| Three new browser tests ("+", refused move without Web Locks, result and focus) | Fail on the previous `index.html`, pass now | pass |
| New Python test: a suggested line counts only for its own brand | pass | pass |

Fourth round (Copilot's review of `0194d52`): without Web Locks, the save check keeps the moved mark and the moved details as separate expectations. A later change of the catalogue entry's details replaces only the details expectation, and a mark change only the mark's. New browser test (move, edit the note, an overwrite that keeps the note but loses the mark: the mark is put back): fails on `93aa499`, passes now.

Fifth round (Copilot's review of `06f1230`): a move that moved nothing when saved (the calculator was deleted in another window first) is not kept for replay; the correction a move made is recorded at save time, checked, put back after an overwrite, and replaced by a later correction; "€" counts in matching (TI €-1796 is not TI 1796). Three new browser tests: fail on `06f1230`, pass now.

Sixth round (Copilot's review of `78273e5`): the move records what it moved when it is saved, from the data read then, instead of a snapshot taken at the click, so a mark or note another window removed or changed first is not brought back. Details left under the old identifier (both had details) are recorded, checked and put back after an overwrite. Two new browser tests: fail on `78273e5`, pass now.

## Change of 2026-12-31: maintainer approval of uncertain models; added calculators that are now in the catalogue

Branch `feature/catalogue-approve-and-adopt`. Python 3.13.5, Node.js 22.23.4, playwright-core 1.57.0 with its pinned Chromium.

- **Maintainer approval** ([ADR 0005](adr/0005-maintainer-approval-by-comment.md)). A `/catalogue-approve` comment by the owner on a suggestion issue starts `.github/workflows/catalogue-approval.yml` (no AI). `catalogue_contribution.py approve` checks the author, the issue and every line (all or nothing). Then `apply`, the generator, `check-diff` and both test suites run, the change is pushed to `catalogue/approved-N`, and a PR is opened and assigned to the maintainer. Contributed entries can carry `approvedBy`; the generator drops it from the app's catalogue. Open catalogue PRs of both kinds count as duplicates for each other.
- **Added calculators now in the catalogue** (TODO part 3). The app offers each added calculator whose brand and exact model name a catalogue entry has. *Move to the catalogue* moves the mark (owned wins) and details, keeps a differing year or type as a correction, removes the added calculator, and keeps a `pre-adopt-<version>` copy first. *Keep mine* is remembered per pair, on this device. The stored record format is unchanged (schema version 4).
- **Pull-request mode not switched on.** On 2026-12-31 the GitHub API showed no ruleset on `main` (`rulesets` and `rules/branches/main` empty, no branch protection) and `can_approve_pull_request_reviews: false`, the API's value for "Allow GitHub Actions to create and approve pull requests". `CATALOGUE_CONTRIBUTION_MODE` was therefore not set.

| Check | Result | Status |
| --- | --- | --- |
| `python -I -m unittest discover -s tests -p "test_*.py"` | 148 tests; 9 new in `ApprovalTests`: records, the maintainer only, the catalogue rules and all or nothing, open PRs of both kinds, flags for unsuggested and similar models, an approver only on approved records, inert reply and PR text | pass |
| `npm test` (tests/) | 86 tests; 3 new: offer and move with mark, details, year correction and pre-adopt copy; several versions, owned wins, both with details, decline, *Keep mine* remembered after a reload; a chosen version without Web Locks | pass |
| Generator in reuse mode leaves `data/` unchanged | Only `index.html` (CSP hashes, version) and `sw.js` changed | pass |
| `catalogue-approval.yml` parses as YAML | yes | pass |
| Approval workflow on GitHub | Only runs from the default branch, so after the merge | not-run |
| `actionlint`, `zizmor` on the new workflow | Not installed here | not-run |
| Pull-request mode end to end (a `VERIFIED` line, or an approval, to a PR) | Needs the merge, and for mode `pull-request` the repository settings above | not-run |
| On the owner's phone: the move panel after a release that contains an added calculator | Not done | not-run |

## Run of 2026-12-30: third dry run, with the brand registers

**Third dry run on GitHub** (run 52790558664, on `main` at `bd833f8`, test issue #6, mode `dry-run`). Every job succeeded. Nothing was posted on the issue (checked: no comments). Result:

- Casio fx-9860G II, HP 10B II, Sharp EL-W531H and TI-84 Plus C Silver Edition: `UNCERTAIN`, for the same reasons as in the second dry run;
- Canon AS-120V: `ERROR` (it was `UNCERTAIN`). The agent itself reported it: Canon's page returned 403, and the other pages it tried were not found. This varies between runs;
- OMRON 8PM: **`UNCERTAIN`** (it was `REJECTED`). calculator.org's manufacturer list has it ("Omron"), so it is in the report as a brand to add by hand. The UvA list does not have it. The agent said `REJECTED`, and the deterministic check overrode it with a warning, as designed.

**The Stuttgart list could not be reached from GitHub's runner** (`connection-failed`, also on the retry). From a workstation it answered 200 the same day. That university probably refuses cloud addresses. Brands listed only there are not found from GitHub; calculator.org and UvA are.

Agent time was 1 min 41 s, with 623,612 tokens (618,378 input, 524,488 of them cache reads, and 5,234 output). That used 14.6 AI credits of the 300 allowed per run. The checker made 3 evidence checks with 4 HTTP requests: the three registers, plus one retry for Stuttgart. The agent made 42 fetches. The log shows the status of 18 of them: 12 returned 200, 4 returned 404 and 1 returned 403, and one status is cut off. The Copilot CLI logged exit code 1 ("partial execution"), but gh-aw accepted its output, the proposal was valid, and every job passed.

The app change (PR #11) was merged into the branch of PR #10 after #10 was merged, so it was not on `main` yet. A follow-up pull request brings it to `main`.

| Check | Result | Status |
| --- | --- | --- |
| Third dry run, issue #6 | All jobs passed; nothing posted | pass |
| Brand register from GitHub | OMRON listed by calculator.org → `UNCERTAIN` with a link | pass |
| UvA list from GitHub | Read; OMRON not listed | pass |
| Stuttgart list from GitHub | Connection failed twice | fail |

## Change of 2026-12-30: suggestion panel and contact buttons

- **Suggest for the catalogue:**
  - The buttons are swapped: ‘Copy as text’ first, then ‘Open on GitHub’.
  - A counter shows how many calculators are ticked ("2 of 3 selected for suggesting").
  - ‘Open on GitHub’ already filled in the suggestion form, and the form sets the `catalogue-suggestion` label. It now also copies the list to the clipboard and says so. Issues #1 and #3 arrived without the form's headings, perhaps because Android opened GitHub's own app, which may ignore the form and its prefill. With the copy, the user can paste the list. The suggestion check reads such plain issues (see below).
- **Under the repository link** in ‘Good to know’:
  - ‘Create an issue’ opens GitHub's new-issue page, as an Android intent in the installed app;
  - ‘Email jwvdvuurst@gmail.com’ is a `mailto:` link, at the owner's request.
- The ‘Good to know’ text mentions both. `index.html` and `sw.js` were regenerated.

| Check | Result | Status |
| --- | --- | --- |
| Browser tests | 83/83 (extended: button order, counter at 2, 1 and 0 of 2, copy when opening, contact links in a tab and as an Android intent) | pass |
| Python tests | 139/139 | pass |
| Screenshot at 400 px wide | Contact buttons under the repository link, 44 px high | pass |
| On an Android phone, with and without GitHub's app | Not run: whether GitHub's app keeps the prefill is not known | not-run |

## Change of 2026-12-30: brand registers for brands the app does not have

A suggestion line whose brand the app does not have (such as OMRON 8PM on issue #6) was `REJECTED`. Now `process` looks the brand up in three brand registers, configured under `brandRegisters`:

- [calculator.org's manufacturer list](https://www.calculator.org/ManufacturerList.html): the brand must be a whole line;
- the [UvA computer museum's calculator list](https://ub.fnwi.uva.nl/computermuseum/calclist.html) and the [Stuttgart computer museum's collection](https://computermuseum.informatik.uni-stuttgart.de/cm003_en.html): a line must start with a year, then the brand.

If any register lists the brand, the line becomes `UNCERTAIN` with the register as linked evidence, and the maintainer can add the brand by hand. Otherwise it stays `REJECTED`. It is never `VERIFIED`, because a new brand needs an app change that the workflow may not make.

The two museum hosts are new tier-2 sources (`ub.fnwi.uva.nl`, `computermuseum.informatik.uni-stuttgart.de`). They are in the firewall allowlist, and the lock file was recompiled. The brief has a new field `unknownBrand`. Tool version 1.1.0; skill version 1.2.0. The agent's instructions do not change: it still copies `REJECTED` for these lines.

| Check | Result | Status |
| --- | --- | --- |
| The three pages answer the workflow's user agent | 200 for each, from a workstation | pass |
| Matcher on the downloaded pages | Omron, Olympia, Facit, Busicom, Anita and others found. Omronix, Om, Acme and an injected phrase not found. Wang is not a whole line on calculator.org, but both museum lists have it | pass |
| Python tests | 139/139 (9 new: listed, never verified, year-line rule, unlisted, network failure, no lookup for known brands or bad lines, each page once, register must be a trusted non-archived page) | pass |
| Guard evaluations | 19/19 | pass |
| Browser tests | 83/83 (the app did not change) | pass |
| gh aw compile v1.5.6 | 0 warnings; only the allowlist and front-matter hash changed in the lock file | pass |
| Live check with the real fetcher | OMRON → `UNCERTAIN` (calculator.org); Facit → `UNCERTAIN` (all three); Acme → `REJECTED`; 3 HTTP requests | pass |
| From GitHub's runners | Not run: needs a dry run after merging | not-run |

## Run of 2026-12-30: second dry run; the workflow is used for triage

**Second dry run on GitHub** (run 52751737980, on `main` at `7f19f9e`, the same test issue #6, mode `dry-run`). Every job succeeded. Nothing was posted on the issue and no pull request was opened (checked: the issue has no comments). Result:

- 5 `UNCERTAIN`, 1 `REJECTED` (OMRON 8PM, unknown brand), 0 `VERIFIED`; the proposal was valid and no evidence was submitted for checking;
- Casio fx-9860G II: only reference sites (Wikipedia, calculator.org), and they give 2009 and 2010 as the year;
- HP 10B II: only Wikipedia. The agent reports that HP's support page returned 403. The log shows the request to support.hp.com, but its status is cut off there, so the 403 itself was not seen;
- Sharp EL-W531H: Sharp's pages name only similar models (EL-W531TH, EL-531WH). The agent did not treat them as the same model;
- TI-84 Plus C Silver Edition: datamath.org confirms it, but a single specialist site does not meet the rule of two;
- Canon AS-120V: no source names it.

Compared with the first dry run:

- No requests went to casio.com or hpmuseum.org.
- The agent went to model pages, not home and menu pages.
- Agent time fell from 1 min 47 s to 1 min 32 s. Tokens fell from about 1.41 million to 543,000 (537,749 input, 5,111 output, 464,517 of them cache reads).
- The firewall allowed all 66 requests, to 12 domains, and blocked none.

The agent made 43 fetches. The log shows the status of 23 of them: 12 returned 200 and 11 returned 404. The 404s were guessed addresses, such as `datamath.org/Others/CASIO_fx-9860GII.htm` and `calculator.org/calculators/HP_10bII.html`. The other statuses are cut off in the log.

**Decision (owner, 2026-12-30): use the workflow for triage.** Without web search, the agent has to guess addresses, and the two-source rule holds back cases that a single specialist site settles. Recall for real models is therefore low. The reports are used as a starting point for the maintainer's own research. They are also used to catch duplicates, unknown brands and malformed suggestions. The acceptance rules (`allowSingleStrongSpecialist: false`) and the sources stay as they are. No search service was added. The mode stays `report`.

| Check | Result | Status |
| --- | --- | --- |
| Second dry run, issue #6 | All jobs passed; nothing posted; 0/5 real models verified, 1 unknown brand rejected | pass (as a run); low recall, as described |
| Refusing sites skipped | No casio.com or hpmuseum.org requests in the log | pass |
| HP support 403 | Claimed by the agent; the status is not in the log | not-run |
| Live evaluation against the dataset | Not run | not-run |

## Change of 2026-12-30: first dry run; plain suggestion issues, at most 20 per suggestion, sites that refuse automated access

**First dry run on GitHub** (run 52747797103, test issue #6, 6 lines, workflow dispatched with mode `dry-run`, `COPILOT_GITHUB_TOKEN` set). Every job succeeded: pre-activation, activation, agent, threat detection, `submit_verification`. Nothing was posted on the issue and no pull request was opened (checked). Result:
- Casio fx-9860G II, HP 10B II, Sharp EL-W531H, TI-84 Plus C Silver Edition and Canon AS-120V were all `UNCERTAIN`;
- OMRON 8PM was `REJECTED` (unknown brand);
- the proposal was valid.

The agent made 24 page fetches; the firewall allowed all 94 requests and blocked none:
- 21 fetches returned 200;
- 3 returned 403: casio.com, hpmuseum.org and support.hp.com.

From a workstation, casio.com and hpmuseum.org also refused a request with a browser user agent, so the cause is bot protection, not a cookie banner. Most fetches went to home, menu and search pages rather than model pages. Agent time was 1 min 47 s, with about 1.41 million input and 4,700 output tokens. gh-aw logged "Skipping daily workflow AI Credits guardrail for manual or command-driven runs".

Changes:
- **Plain suggestion issues.** Issues #1 and #3 had the label but no form headings, so they were `malformed`. An issue with the label and no headings at all is now read from its lines that contain `|`, with the same limits and line checks.
- **At most 20 per suggestion in the app.** The app offers no GitHub link for more than 20 ticked calculators and says so. The issue form's help text says it too. A test keeps `MAX_CALCS` equal to `maxEntries` in the configuration.
- **Sites that refuse automated access.** casio.com and hpmuseum.org are marked `automatedAccess: false` in [config/catalogue-contribution.json](../config/catalogue-contribution.json). The checker refuses evidence from them, archived copies included, without fetching. Source hints skip them, and the brief tells the agent. The skill (version 1.1.0) tells the agent to skip them and go straight to model pages, with URL patterns that were seen to work.
- **Documentation.** The daily AI credit limit is no longer described as applying to every run.

| Check | Result | Status |
| --- | --- | --- |
| Python tests | 130/130 (new: plain issues, other headings, 32 plain lines, refusing sites not fetched even archived, `MAX_CALCS` equals `maxEntries`); fixtures moved from casio.com and hpmuseum.org to casio.co.jp and rskey.org | pass |
| Guard evaluations | 19/19 (the inaccessible-sources case now uses rskey.org) | pass |
| Browser tests | 83/83 (the suggestion test also checks 20 allowed, 21 refused) | pass |
| Generator | Regenerated after the app change: catalogue unchanged, new `sw.js` version | pass |
| Second dry run with these changes | Run 52751737980; see the entry above | pass |

## Change of 2026-12-30: CI fixes after the first runs on GitHub

The first GitHub runs of the *Validation* workflow (run 52728000012) showed two problems:

- **The collector list hash failed on Linux** (`test_collector_list_entries`). The recorded SHA-256 was computed from a Windows checkout, where git had written `data/collector-list.csv` with CRLF line endings; the repository and Linux have LF. `.gitattributes` now pins `*.csv` to LF, and the hash was re-recorded from the LF bytes. The 330 entries are unchanged, and so is the generated catalogue.
- **Playwright 1.57.0 cannot install Chromium on `ubuntu-latest`**, which is now Ubuntu 26.04. The browser job and the suggestion workflow's `submit_verification` job are pinned to `ubuntu-24.04`. The lock file was recompiled.

The *Catalogue suggestion check* run 52730276371, started by an issue event on `main`, stopped at *Validate COPILOT_GITHUB_TOKEN secret* before any AI step. That is the expected behaviour until the secret is added (activation step 3).

| Check | Result | Status |
| --- | --- | --- |
| Python tests, with the CSV checked out as LF (as on Linux) | 126/126 | pass |
| Generator | No change to the committed catalogue, `index.html` or `sw.js` | pass |
| `gh aw compile`, strict validation | 0 warnings | pass |
| Both fixes on GitHub's runners | Not observed yet | not-run |

## Change of 2026-12-30: AI-assisted check of catalogue suggestions (branch `feature/catalogue-contribution-workflow`)

A gh-aw workflow checks suggestion issues with a read-only Copilot agent. Deterministic code checks the agent's proposal again and decides. Only verified, new models become a pull request for the maintainer, and only after activation. See [docs/catalogue-contribution/](catalogue-contribution/README.md). Tools: Python 3.13.5, Node.js 22.23.4, gh-aw v1.5.6 (windows-amd64, SHA-256 checked).

| Check | Result | Status |
| --- | --- | --- |
| Python tests | 126/126: 42 catalogue and generator (6 new, `--reuse-pinned-listing`), 84 contribution (new) | pass |
| Guard evaluations (`evals.py guard`, also inside the Python tests) | 19/19 cases. Known-fail check: with an evidence checker that trusts the agent, 3 cases fail as they should | pass |
| Live grader on hand-made results | Passes a good run; fails false acceptance, a missed duplicate, invalid output and empty input | pass |
| Browser tests | 83/83 (app unchanged) | pass |
| Generator, full run and `--reuse-pinned-listing` | Both reproduce the committed `data/catalogue.json`, `data/catalogue-report.json`, `index.html` and `sw.js` byte for byte | pass |
| `gh aw compile catalogue-contribution` | 0 errors, 0 warnings; recompiling gives a byte-identical lock file | pass |
| `gh aw compile --strict --validate --no-emit` | Succeeded | pass |
| `actionlint`, `shellcheck`, `zizmor` through `gh aw compile` | Reported success, but Docker was not running, so the scanners did not run | not-run |
| Static review of the lock file | Agent job: `contents: read`, `issues: read`; write permissions only in `submit_verification`, which needs threat detection to succeed; no `${{ }}` inside this workflow's own `run:` scripts | pass |
| Workflow on GitHub: triggers, role check, Copilot, firewall, threat detection, comment, branch, PR, assignee | Not activated: no `COPILOT_GITHUB_TOKEN`, labels or variable; `gh` not signed in | not-run |
| Live evaluation (`dataset.json`, 23 cases) | Needs the activated workflow and Copilot requests | not-run |
| CI workflow `catalogue-validation.yml` on GitHub | Not pushed | not-run |
| Independent or adversarial review of `catalogue_contribution.py` and the workflow | Not done | not-run |

Not verified:

- the gh-aw runtime, as opposed to the compiled configuration;
- how Copilot behaves on real suggestions and real pages;
- whether the trusted sites answer the evidence checks from GitHub's runners (some sites block automated clients);
- PRs opened with `GITHUB_TOKEN` versus `CATALOGUE_PR_TOKEN`;
- the cost per run.

## Change of 2026-12-29: suggest added calculators for the catalogue

Manage → ‘Suggest for the catalogue’ lists the calculators the user added, with tick boxes. ‘Open on GitHub’ opens the repository's new issue form [.github/ISSUE_TEMPLATE/calculator-suggestion.yml](../.github/ISSUE_TEMPLATE/calculator-suggestion.yml), filled in through the address (title, and one line per calculator: brand | model | year | type); ‘Copy as text’ copies the same lines. The app makes no request: the user submits the form on GitHub.

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 36/36 (1 new: form file name, field id, label and address match the app) | pass |
| Browser tests | 83/83 (1 new: lines and title in the address, no notes, prices or marks in it, unticking, copy, ticks kept across other changes, too long gives no link) | pass |

Not verified: that GitHub fills in the form from the address (the app follows GitHub's documented `?template=…&<field id>=…` query parameters, untested against github.com); that the `catalogue-suggestion` label exists in the repository (GitHub leaves out a template label that does not exist); the link in the app installed on Android, where it goes through an Android intent; the 6,000-character limit against GitHub's own limit.

## Change of 2026-12-29: Triumph-Adler and 23 multi-source models

Triumph-Adler (the `TRIUMPH-ADLER` prefix of the pinned calcuseum T page, 301 models, Adler and Triumph badges included) is a new brand, and 23 models with at least two sources from the owner's consolidated model list are hand-added entries. See [DATA-SOURCES.md](../DATA-SOURCES.md).

| Check | Result | Status |
| --- | --- | --- |
| Catalogue generation | 6,243 calculators (triumphadler 301; casio 2,070, hp 135, sharp 1,760, ti 879); refresh: 324 added, 0 removed, 0 renamed | pass |
| Data, static and generator tests | 35/35 (2 new: Triumph-Adler from calcuseum, the hand-added entries) | pass |
| Browser tests | 82/82 (1 new: badge search and the new models); the add-from-search test now uses the fx-9750GIII, because the fx-9750GII is in the catalogue | pass |

Not verified: whether the 23 models' sources are right beyond agreeing with each other; whether the 7 models the list credits to calcuseum but the pinned listing lacks (including the TI-5015) are on calcuseum now; the licences of calculator.org, datamath.org and vcalc.net (none stated, as for calcuseum).

## Change of 2026-12-29: low findings L1 and L4 to L7 of the storage safeguards review

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 33/33 | pass |
| Browser tests | 81/81 (5 new, one per finding) | pass |
| New tests fail on the code before the fixes | All 5 fail with the `index.html` of `263697e` and pass with the fix | pass |
| Generator output | Run after the change; a second run leaves `index.html` and `sw.js` unchanged | pass |
| Independent or adversarial review of this change | not done | not-run |
| The new messages on the owner's phone | not reported yet | not-run |

Fixes:

- **L1.** `save()` checks the replayed result against the size and count limits (the same rule as before a change: past a limit is refused unless it is no larger than the confirmed stored data). If this window's unsaved changes, on top of another window's, would go past a limit, they are dropped with a message and the window shows what is stored. A restore of a removed collection is not checked.
- **L4.** The saved copy that holds the data saving is off for cannot be deleted while saving is off; a message says why instead of the copy being made again.
- **L5.** A write by another window lifts the pre-update lock only when what is stored no longer needs the copy. Otherwise the lock and its message stay, and the download offers the newly stored data. A later save that makes the copy removes the message.
- **L6.** *Leave it empty* and *Restore it* first look at storage: when another window already restored the same collection, they say so (no confirmation, nothing left empty). When it stored a different one, *Leave it empty* shows the existing choice to download this collection or show the stored one.
- **L7.** After writing a copy, the window counts the copies of that kind again. The order of the keys decides: a copy past the cap of 3, or equal to a copy under an earlier key, is taken back by the window that made it. No window deletes another's copy. A key that sorts before existing copies (the device clock was set back) can still leave 4 copies; no data is at risk.

New tests: a change that fits this window but not on top of another window's write (refused, stored data unchanged, a shrinking change still saved); deleting the protected copy under the *cleared* lock; another window's write in the old format under the pre-update lock, then room for the copy; *Leave it empty* and *Restore it* after another window restored; without Web Locks, a simultaneous copy past the cap and an equal simultaneous copy.

Not verified: the messages on the phone; a real two-window race without Web Locks (simulated by writing another window's copy inside `setItem`).

## Change of 2026-12-28: catalogue refresh with owner approval, refresh report and renamed identifiers

Follows the ai-hub skill `pinned-catalogue-sourcing` (ai-hub `082d495`): items 10 to 12 of the review.

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 33/33 (9 new) | pass |
| Fetch writes only the candidate | With a fake downloader and temporary paths: 4 pages and the candidate manifest are written; the pinned manifest and pages are byte-identical afterwards; a page that is not a listing stops the fetch | pass |
| Promote needs the approval for this candidate | Without a code and with a wrong code: the differences are shown and nothing changes; a candidate page changed after the code was given is refused; the right code replaces the pages (a removed page goes), writes the candidate manifest and removes the candidate | pass |
| Refresh report and alias rules | Added, removed and renamed are reported; a removal without alias or approval stops the generator; rejected: an old identifier still in the catalogue, a missing target, a chain, a merge without approval, an earlier alias changed or dropped, `u-` and malformed identifiers | pass |
| Reproducible output | The generator runs twice in a copy of the repository; `index.html`, `sw.js`, `data/catalogue.json` and `data/catalogue-report.json` are byte-identical between the runs and with the committed files | pass |
| Browser tests | 76/76 (3 new: stored data moves on load and the old record is copied before the first save; an old backup imports under the new identifiers; no aliases means no change) | pass |
| New tests fail on broken versions | No alias step when reading, no alias step on import, no pre-rename copy, a wish beating an owned mark, and a promote that accepts any code: each fails its test | pass |
| Rename notice on every load | Found by the new test: leftover conflicts showed the notice at every start. Now shown only when something moved | pass |
| Catalogue unchanged | The alias map is empty, so the catalogue version stays `2026-12-24.02c07cd` | pass |
| Live download from calcuseum | Not run; the tests use a fake downloader | not-run |
| Independent or adversarial review of this change | not done | not-run |

Not verified: a real catalogue refresh with renamed identifiers (none exist yet), and the rename banner and copy on the phone. Open items are in [TODO.md](../TODO.md).

## Change of 2026-12-28: platform layer and checked external links

Follows the updated ai-hub skill `mobile-single-file-web-app` (architecture: thin platform layer; security: external links; ai-hub `082d495`).

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 24/24 (2 new: platform checks only inside the markers; no `localStorage.clear()` in any form) | pass |
| Browser tests | 73/73 (72 earlier tests, one using `CALCINV.Platform` instead of `CALCINV.Links`; plus 1 new) | pass |
| Existing link URLs unchanged | The earlier tests that compare exact Marktplaats, eBay, Google, calcuseum and intent addresses pass unchanged | pass |
| New tests fail on broken versions | Planted outside the markers: a `navigator.userAgent` read, a `display-mode` query, a `navigator.locks` check; planted anywhere: `localStorage.clear()`, `Storage.store["clear"]()`, `Storage.prototype.clear.call(…)`: each fails its static test. Without the host check, the link test fails | pass |
| Encoded dot segments | `%2E%2E` and `%2E` in a path are resolved as `..` and `.` by Chromium and Node, so the skill's advice to encode them does not work; a dots-only segment now gets no link | pass |
| Independent or adversarial review of this change | not done | not-run |
| Links and intents on the owner's phone | not reported yet | not-run |

The new browser test checks the exact addresses for names with `# ; ? % / .. &` and a bidi character, a dots-only path segment, a year search with `&`, `=` and `#`, detail links only for calcuseum numbers, the address check (http, another host, a look-alike host, user and password, a port, `javascript:`, not an address), plain text for a refused address, an intent whose query holds an encoded `;`, and the hosts of the links of an added calculator with such a name.

## Change of 2026-12-28: merge dialog, unconfirmed downloads, reload every copy after an update

Follows the updated ai-hub skill `mobile-single-file-web-app` (import, export and offline-variant references, ai-hub `082d495`).

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 72/72 (70 earlier tests, two with updated assertions: the backup status after a download and the update message; plus 2 new) | pass |
| New and updated tests fail on the previous commit (`7afdb53`) | 4/4 fail there | pass |
| Independent or adversarial review of this change | not done. The merge rules, the stored collection format and the service worker are unchanged; the change adds the `calcinv.lastdownload.v1` key and changes texts and focus | not-run |
| The import dialog, the share sheet and the update message on the owner's phone | not reported yet | not-run |

New tests cover: the import summary for an empty collection (Replace recommended and focused) and for a collection with data (entries a merge would add back are counted, Merge focused, the merge confirmation warns, declining changes nothing); a backup through a stubbed share sheet (confirmed; a cancelled sheet records nothing), a later download (unconfirmed, with its own message and status), the reminder after an 8-day-old download and none after an 8-day-old share, and a share newer than a download counting as confirmed.

Not verified: what Chrome on the phone does with the share sheet result (whether choosing a target and then backing out still resolves the share), and whether the download lands in Downloads.

## Change of 2026-12-28: size limit, every backup imports again, storage emptied by another page, pre-update copy, copy cap

Brings persistence in line with the updated ai-hub skill `mobile-single-file-web-app` (persistence and testing references, ai-hub `082d495`).

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 70/70 (57 earlier tests, four with updated assertions: the import limit, the reworded messages, the copy's start counter; plus 13 new) | pass |
| Each new test fails on a broken version | Nine fixes were broken one at a time (no size check, no compact export, the old 1 MB limit, no detection of a removed key, a restore that overwrites, no copy cap, no pre-update copy, a copy that is never removed, a too-large export not flagged): the matching tests failed each time. The five tests for the review findings fail on the code before those fixes | pass |
| Chromium `localStorage` capacity | 5,242,308 characters per origin (pinned Chromium 143), the basis for the 2.5 million character limit | pass |
| Adversarial review of this change (a separate agent, given the rules and the diff) | 3 high, 3 medium and 7 low findings, see below | pass |
| The new messages on the owner's phone | not reported yet | not-run |

New tests cover: the largest collection the limits allow, worst case in characters (`"`) and in bytes (`€`), stored, exported and imported again; growth past the size limit refused (a mark, the form) and shrinking allowed; stored data over the limit loads and its backup is marked too large and not counted; marks past the import's count limits refused, and a backup past them marked too large; storage emptied by another page (copy, saving off, changes kept in the copy, restore, leave empty, restore dropped when something was stored meanwhile, another window's write while locked, removal after damaged data was set aside); the copy cap (no copy deleted without confirmation, deleting one lets saving go on); the pre-update copy (written before the first save in version 4, only the latest kept, removed after saves on 3 days, a full quota during the copy).

Review findings:

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| H1 | high | While a removed collection was shown, another window's write lifted the lock and replaced it silently, losing it if no copy could be made | fixed: the lock stays, with *Download* and *Show the stored collection*; test added |
| H2 | high | After damaged data was set aside, a removal of the key was not detected and the window continued empty | fixed: detection is based on the last known collection; test added |
| H3 | high | A backup past the import's count limits (more than 20,000 entries) was counted as a backup but did not import | fixed: growth past the count limits is refused, and an export is checked to import before it counts; test added |
| M1 | medium | Changes made while the removed collection was shown were in no copy, and *Leave it empty* dropped them | fixed: the copy is updated with each change; test added |
| M2 | medium | Under that lock, the export warned that the backup was incomplete | fixed: no warning under that lock; test added |
| M3 | medium | A restore dropped outside `restoreCleared` gave no message | fixed: `save()` reports it |
| L1 | low | `save()` replays on freshly read data and does not re-check the size, so two windows can take the collection past the limit | fixed 2026-12-29: `save()` checks the replayed result; test added |
| L2 | low | A failed overwrite of the pre-update copy removes the older copy under the same key | open: only after a storage downgrade |
| L3 | low | The pre-update copy went after 3 quick reloads | fixed: counted on 3 different days; test updated |
| L4 to L7 | low | Deleting the matching copy under the lock re-creates it; a write lifts the pre-update lock until the next save; *Leave it empty* wording when another window restored; the copy cap is not atomic across windows without Web Locks | fixed 2026-12-29; tests added |

Not verified: the messages and the Manage, Saved copies list on the phone; Chrome's real quota on the phone (it may differ from the desktop build); the re-review of the fixes by the reviewer.

## Change of 2026-12-27: your own details, number owned, entries filter, backup reminder

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 57/57 (52 earlier tests, six of them updated for schema version 4, plus 5 new) | pass |
| Independent or adversarial review of this change | not done | not-run |
| The details form, the filter and the reminder on the owner's phone | not reported yet | not-run |

New tests cover: details for an owned and a wished calculator (stored, cleaned, shown in the row, duplicates counted only when owned, kept when the mark changes, removed when emptied, refused when invalid); details of an added calculator saved and deleted with it; the entries filter for added, corrected and detailed calculators; details in the exported list, in merge and replace, and invalid details in imports (twelve cases); migration of version 3 data; and the backup reminder (none for an empty collection; shown without a backup; hidden by Later; cleared by a backup and not shown after a reload; shown for a 40-day-old backup with a change since; not shown without a change since).

Not verified: the date picker and the decimal keyboard on the phone, and how the longer form scrolls with the on-screen keyboard open.

## Change of 2026-12-27: export list as text

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 52/52 (one new) | pass |
| Export list on the owner's Android phone after deploying `aa71036` | Reported by the owner on 2026-12-27: it works | pass |

The new test seeds a collection with a catalogue calculator, a corrected one, an added one and an identifier not in the catalogue. It checks the exact text: sections, order by brand and model, year (or "year unknown") and type, the corrected year, the list of unknown identifiers, and the file for an empty collection.

## Change of 2026-12-27: corrections to catalogue calculators, year search, links on Android, author line

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 (the author link is created by script, so the markup still holds no remote address) | pass |
| Browser tests | 51/51 (45 earlier tests, five updated for schema version 3 and the year-search link, plus 6 new) | pass |
| Independent or adversarial review of this change | not done | not-run |
| Update and intent links on the owner's Android phone after deploying `c673c73` | Reported by the owner on 2026-12-27: the update arrived and links open in Chrome, not in a tab over the app | pass |
| Corrections and **Find year** on the owner's phone | not reported yet | not-run |

New tests cover: an Edit button on every row; correcting a catalogue calculator (only the differences are stored, the brand is read-only, unchanged saves store nothing, the decade filter follows, kept after a reload, restore keeps the mark, an empty year or type keeps the catalogue's); corrections in merge, replace and clear, and invalid corrections in imports; migration of version 2 data; a correction in two tabs without Web Locks; the form's year search; and intent links when the page runs as an installed app with an Android user agent (both simulated).

Not verified: what Chrome on Android actually does with the intent links from the installed app. The intent has no fixed package, so Android picks the default browser, or an app that handles the site (such as the eBay or Marktplaats app). If Chrome keeps such links inside the app, step 5 of the checklist will show it. Google is used for the year search; its results were not checked for quality.

## Change of 2026-12-26: catalogue extended from the collector list

| Check | Result | Status |
| --- | --- | --- |
| Import (`scripts/import-collector-list.py`) | 1,070 rows; 536 already in the catalogue; 330 added: 222 for existing brands, 120 for 8 new brands | pass |
| Catalogue generation | 5,919 calculators; identifiers of at most 40 characters are now enforced | pass |
| Data, static and generator tests | 22/22 (new: brands match the app, collector entries present and traceable to the list's checksum) | pass |
| Browser tests | 45/45; three tests changed because Commodore is now a catalogue brand | pass |
| Owner's Android phone after deploying `ee50bce` | Reported by the owner on 2026-12-26: the update arrived and the new brands are visible | pass |

Found during testing: one generated identifier had 42 characters. The app accepts at most 40, so it rejected the whole catalogue and showed no list. The import now shortens identifiers and the generator rejects longer ones.

Not verified: whether models in the list are the same as calcuseum models with a different name (the comparison is by name only; see DATA-SOURCES.md).

## Change of 2026-12-26: calculators added by the user; marketplace search words

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 20/20 | pass |
| Browser tests | 45/45 (34 earlier tests, two updated for schema version 2 and the new search words, plus 11 new) | pass |
| Independent or adversarial review of this change | not done | not-run |
| Automatic update on the owner's Android phone after deploying `c3f6684` to GitHub Pages | Reported by the owner on 2026-12-26: the installed app picked up the new version. Phone model and Android and Chrome versions not recorded | pass |
| The add form and the new search words on the phone | not reported yet | not-run |

New tests cover: adding (saved, listed, searchable, brand filter, counts, marketplace links, reload); adding from an empty search with brand and model filled in; field checks, text cleaning and the duplicate warning; editing and deleting (the mark goes too); merge, replace and clear with added calculators; invalid added calculators in imports; migration of version 1 data; a damaged stored entry being skipped and copied aside; two tabs; saving without Web Locks; the form's layout at 320 px and closing it with Escape. The marketplace test checks *rekenmachine* and *calculator*, and *vintage* only for a known year more than 20 years ago.

Not verified: the form on a real phone (on-screen keyboard, `<dialog>` with TalkBack, the brand and type suggestions), and whether Marktplaats and eBay give useful results with the extra words (*vintage* in particular narrows the results to listings that use it).

## Summary (state of `7f5425a`)

| Check | Result | Status |
| --- | --- | --- |
| Catalogue generation (checksums, validation, minimum counts per brand) | 5,589 calculators: 5,587 from calcuseum plus 2 Curta | pass |
| Data, static and generator tests (`tests/test_catalogue.py`) | 20/20 | pass |
| Browser tests, Chromium with an Android-sized touch viewport (`tests/app.test.js`) | 34/34, in two consecutive full runs | pass |
| Independent verifier review of `c0a0b73` | accept-with-fixes; findings fixed in `7f5425a` | pass |
| Adversarial review of `c0a0b73` | accept-with-fixes; findings fixed in `7f5425a` | pass |
| Re-review of `7f5425a` by the reviewers | not done | not-run |
| Physical Android phone, real Chrome, TalkBack | not available | not-run |

Chromium in Playwright uses the same engine as Chrome on Android, but it runs on a desktop with a simulated phone viewport and touch input. Passing tests there do not prove behaviour on a phone. See [Not verified](#not-verified).

## How to reproduce

```sh
python -I scripts/fetch-calcuseum.py        # only to refresh; otherwise use the downloaded pages
python -I scripts/generate-catalogue.py
python -I -m unittest discover -s tests -p "test_*.py"
cd tests && npm ci --ignore-scripts && npm test
```

## Requirements traceability

| Requirement | Evidence |
| --- | --- |
| Installable Android app, no backend or account, data on the device | The manifest is checked by `test_manifest`. The verifier confirmed it with Chrome DevTools (`Page.getInstallabilityErrors` gave `[]`). The browser tests fail on any request other than the five app files. |
| Starts offline after installation; updates arrive | `service worker installs, and the app starts offline…`; `under a subpath: offline start, then an update is announced…`, which also rejects a half-finished deploy; `if something else clears the cache…` |
| Catalogue: Casio, TI, HP, Sharp, Canon, Sinclair, plus Curta I and II | `test_brand_counts`, `test_curta_entries`, `test_known_models_present`, `test_excluded_lines`. The verifier reproduced every record from the source pages with an independent parser: 0 mismatches. |
| Re-scraped with a repeatable, pinned generator | `test_provenance_recorded`; the generator checks the SHA-256 of every downloaded page against `data/source-manifest.json` |
| Generator treats source text as untrusted | `GeneratorTests` (markup, bidi and zero-width characters, tags, year parsing) |
| Owned and wishlist marks; Marktplaats and eBay search links | `owned and wish toggles…`, `marketplace search text…` |
| Search, filters, sorting | `search matches punctuation-free…`, which includes a query only the punctuation-free match can find; `filters by brand, type and decade…` |
| Export; import with merge or replace; clear with confirmation | `export, then import with merge (owned wins) and replace`, `replace and clear ask for confirmation…`, `merging cannot grow the collection past the limit…` |
| Invalid imports change nothing | `invalid imports are rejected…`: malformed JSON, newer or missing schema, wrong types, markup, `__proto__`, bidi characters, duplicate keys after trimming, another app's backup, deep nesting, an oversized file, and a stale error cleared by the next file |
| No silent data loss | `damaged storage at start…`, `one bad stored entry…`, `data from a newer schema…`, `schema migration…`, `unavailable storage…`, `two tabs…`, `rapid taps in two tabs…` (Web Locks), `without Web Locks, simultaneous taps…` |
| Mobile layout | No horizontal scroll, touch targets of at least 44 px and input text of at least 16 px at 320×568, 360×780, 375×667, 390×844, 412×915, 430×932, 915×412, 844×390 and 1280×800 |
| Accessibility | `keyboard operation and accessible names`; text contrast of at least 4.5:1 in light and dark mode |
| Content Security Policy | `test_csp_hashes_match_inline_code`, `test_no_remote_resources`, `test_no_dynamic_code_or_html_injection`, `test_no_inline_style_attributes_or_handlers`. The browser tests fail on any console error, which includes CSP violations. |
| Deployed files stay in step | `test_service_worker_version_is_current`: the version in `sw.js` and in `index.html` matches the current files. It fails when the generator was not run (checked by changing one character of the style). |

## Reviews

### Independent verifier (`c0a0b73`)

Verdict: accept-with-fixes. It ran both test suites, reproduced the catalogue independently, checked installability, and checked subpath hosting and the update path by hand.

| Finding | Severity | Fix | Status |
| --- | --- | --- | --- |
| V1: VALIDATION.md and the on-device checklist were missing | medium | this file | fixed |
| V2: no automated test of the update path or of subpath hosting | medium | the "under a subpath" test | fixed |
| V3: the search test could not detect broken punctuation-free matching | low | query `hp 41-c` | fixed; fails when that matching is removed |
| V4: the layout viewports did not match the skill | low | added 375, 390, 430 and 844×390 | fixed |
| V5: catalogue size and count wording | low | docs corrected | fixed |
| V6: "/" in model names broke Marktplaats links | low | replaced with a space; tested | fixed |
| V7: generator output depended on the run date | info | year limit taken from the retrieval date | fixed |
| V8–V10 | info | no change needed (the "hewlett packard" string, back gesture, double download on install) | closed |

### Adversarial review (`c0a0b73`)

Verdict: accept-with-fixes. No script injection, CSP bypass or foreign request succeeded. It found one path to data loss and several hardening points.

| Finding | Severity | Fix | Status |
| --- | --- | --- | --- |
| A1: two large merge imports could push storage past the limit; on reload it was treated as damaged, and the app continued empty | high | merge refused above 20,000 entries; stored data never declared damaged for its size; damaged data at start locks saving until the user chooses; saved copies download as importable files | fixed |
| A2: once something else cleared the cache, offline start never recovered | medium | a cache miss is served from the network and refills the cache | fixed |
| A3: a CDN could pair the new `sw.js` with the old `index.html` | medium | version stamp in `index.html`; install fetches `?v=VERSION` and requires a match | fixed (reasoned; tested on loopback, not on a real CDN) |
| A4: without Web Locks, two tabs could lose marks | low | saved changes stay unconfirmed and are re-applied until a re-read confirms them | fixed |
| A5: `" 12345 "` could override `"12345"` in one file | low | only canonical keys are accepted | fixed |
| A6: an old import error stayed visible | low | cleared when a file is analysed successfully | fixed |
| A7: the generator did not check tags, bidi characters or loose year digits | low | stricter validation; generator tests added | fixed |
| A8: the origin is shared with other apps | info | scope-specific cache names; documented in ARCHITECTURE and INSTALL-ANDROID | fixed / documented |

The tests for A1, A2, A3, A4, A5 and A6, and the update test, were each run against the app code of `c0a0b73`. All of them fail there, so they detect the old faults.

The fixes have been tested but have **not** been re-reviewed by the reviewers.

## Not verified

These have **not** been tested. They need the Android phone.

- Installing from Chrome on Android, the icon and standalone window (status: not-run; installability was checked only through Chrome DevTools on a desktop).
- Starting offline on the phone after the app was closed (status: not-run).
- An update arriving on the phone after a new deploy: confirmed by the owner on 2026-12-26 for `c3f6684` on GitHub Pages (status: pass; device details not recorded).
- The Android share sheet for export, and where downloads end up (status: not-run; only download was tested).
- TalkBack (status: not-run).
- The Android back gesture (status: not-run). The app is a single screen; "Manage" is an in-page anchor.
- Opening the Marktplaats and eBay links from the installed app, and whether those sites accept the queries (status: not-run; only the URLs were checked).
- Behaviour when Android or Chrome removes website data (status: not-run).
- The catalogue's data quality beyond the source itself: calcuseum's own errors are carried over (status: not-applicable).

## Manual Android acceptance checklist

Use the phone that will run the app, in Chrome (not Incognito), with the app at its final web address.

1. Open the address. Check that the title is "Calculator Collection" and the counters show 0 owned, 0 wishlist and 6,243 in the catalogue.
2. Search `HP 41`, `fx-82`, `ti 30` and `curta`. The first result should be HP 41C (or 41CV), Casio FX82, TI 30 and a Curta.
3. Tap **Owned** on two models and **Wish** on Curta Type II. Check the counters.
4. Open Chrome's menu → **Install app**. Check the icon and the name "Calculators" on the home screen. Open the app from the icon: it should show the same marks.
5. In the app, tap the **Marktplaats** and **eBay** links of the Curta Type II. Check that each opens a sensible search (with *vintage rekenmachine* or *vintage calculator*) in the browser app or the site's own app, not in a tab on top of this app. Then return to the app.
5a. Search for a model that is not listed, tap **Add it yourself**, complete the form with the on-screen keyboard and save. Check that it is listed as *added by you*, that **Find year** opens a web search, then edit and delete it.
5b. Tap **Edit** on a catalogue calculator, change its year and save. Check that it shows *corrected by you* with the new year, then open it again and tap **Restore catalogue values**.
5c. Mark a calculator owned, tap **Edit** and fill in the number owned (2), condition, date bought (with the date picker) and price paid (with the decimal keyboard), and a note. Check the summary under the row, the duplicate count at the top, and **Entries → With your details**. Then check the details in **Export list**.
6. Tap **Manage → Export collection**. Check that the share sheet opens and save the file (for example to Drive or Files).
7. Remove one mark, import the saved file with **Merge**, and check that the mark is back.
8. Turn on airplane mode, close the app completely (swipe it away), and open it from the icon. It should open with your marks.
9. Turn the phone to landscape and check that nothing is cut off and there is no sideways scrolling.
10. Turn on TalkBack. Check that each row reads the model name and that the Owned and Wish buttons say "Owned, <model>" and "Wish, <model>" with their on or off state.
11. Use the back gesture after tapping **Manage**. It should return to the top of the list, not close the app unexpectedly.
12. Note the phone model, the Android and Chrome versions, and the result of each step.
