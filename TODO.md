# To do

Open work after the review against the updated ai-hub skills (ai-hub `082d495`), 2026-12-28. Items 1 to 12 of that review are done; see [docs/VALIDATION.md](docs/VALIDATION.md).

## Open review findings (low severity, no data at risk)

From the adversarial review of the storage safeguards (commit `7afdb53`). L1 and L4 to L7 are fixed (see [docs/VALIDATION.md](docs/VALIDATION.md), change of 2026-12-29).

- **L2.** A failed overwrite of the pre-update copy removes the older copy under the same key. Only after a storage downgrade.
- Re-review of the fixes for L1 and L4 to L7 by an independent reviewer. Not done yet.

## Catalogue renames

- A stored record whose only rename effect is a conflict (corrections or details under both the old and the new identifier, with no mark or entry that moves) shows no rename notice. The old entries stay under the old identifier and are counted as not in the catalogue, but the user is not told. Show this once, for example in the entries filter or under Manage.
- The first real catalogue refresh will be the first time `refresh_report`, `approvedRemovals` and the alias map run on live data. Check the report by hand that time.

## Catalogue suggestions

Part 1 (the form and the app's button) is done; see [docs/VALIDATION.md](docs/VALIDATION.md), change of 2026-12-29.

- Create the `catalogue-suggestion` label in the GitHub repository (`gh label create catalogue-suggestion`), and push the form. Try one suggestion from the app on the phone.
- Part 2 is implemented as an AI-assisted workflow on branch `feature/catalogue-contribution-workflow` ([docs/catalogue-contribution/](docs/catalogue-contribution/README.md)). It is not activated yet. Next steps, in order:
  1. review and merge the branch;
  2. follow the activation checklist in [operations.md](docs/catalogue-contribution/operations.md#activation);
  3. do dry runs and the live evaluation, and record them in [docs/VALIDATION.md](docs/VALIDATION.md);
  4. only then enable pull-request mode.
- Independent or adversarial review of `scripts/catalogue_contribution.py` and the workflow. Not done yet.
- Recall of the suggestion check: the first dry run verified none of 5 real models (casio.com and hpmuseum.org refuse automated access; the agent spent its fetches on menu pages). Do a second dry run with skill 1.1.0. If recall stays low, consider more reachable specialist sources (owner's choice), or a manual research path for `UNCERTAIN` lines.
- Find out how issues #1 and #3 were created without the form's headings (the GitHub app on Android?). The workflow now reads such issues, but the form is the intended route.
- Run `actionlint`, `shellcheck` and `zizmor` on the compiled workflow (`gh aw compile --actionlint --shellcheck --zizmor`, needs Docker). Not done yet.
- Decide whether the repository stays public: it is public now, which [AGENTS.md](AGENTS.md) does not allow without the owner's approval (calcuseum publishes no licence).
- Part 3 is done (branch `feature/catalogue-approve-and-adopt`): the app offers to move an added calculator onto the matching catalogue entry. Try it on the phone after the first release that contains one of your added calculators.
- Maintainer approval (`/catalogue-approve`, [ADR 0005](docs/adr/0005-maintainer-approval-by-comment.md)) is implemented on the same branch. After merging, try it on test issue #6 with one model, and record the run in [docs/VALIDATION.md](docs/VALIDATION.md).
- Pull-request mode: on 2026-12-31 the GitHub API still showed no ruleset on `main` and "Allow GitHub Actions to create and approve pull requests" off. Once both are on, set `CATALOGUE_CONTRIBUTION_MODE=pull-request`. Consider `CATALOGUE_PR_TOKEN`, since the ruleset's required checks do not start on PRs opened with `GITHUB_TOKEN`.

## Maintenance

- Upgrade `playwright-core` in `tests/` to a version that supports Ubuntu 26.04. Then rerun the browser tests, update the Chromium build named in [docs/VALIDATION.md](docs/VALIDATION.md), and return the browser job and `submit_verification` to `ubuntu-latest`. They are pinned to `ubuntu-24.04` until then.

## Reviews and acceptance

- Independent or adversarial review of the platform layer, the external links, the catalogue scripts and the alias migration. Not done yet.
- Test on the owner's phone: the links and intents, the share and download backup flow, the merge dialog, and the reload notice after an update. Not reported yet.

## Outside this repository

- Suggestions for the ai-hub repository from the catalogue suggestion workflow: [docs/catalogue-contribution/ai-hub-feedback.md](docs/catalogue-contribution/ai-hub-feedback.md).

- ai-hub `skills/mobile-single-file-web-app` security guidance tells you to encode dot segments as `%2E`. WHATWG URL parsers (Chromium, Node) decode `%2E%2E` and `%2E` as dot segments, so this does not protect a path. Correct the guidance in the ai-hub repository.
