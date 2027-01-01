# Operating the catalogue suggestion workflow

For the maintainer. How the workflow works and why: [README.md](README.md).

## Activation

The workflow is in the repository but does nothing until steps 1 to 4 are done. Do the steps in this order and stop at any step that does not behave as described.

1. **Sign in the GitHub CLI** on your computer: `gh auth login`. Steps 2 and 3 use it; you can also do them in the browser.
2. **Labels.**
   ```sh
   gh label create catalogue-suggestion --description "Calculators suggested for the catalogue" --color 1d76db
   gh label create catalogue-verify --description "Maintainer: (re)check this suggestion" --color fbca04
   ```
3. **Copilot token.** You need a Copilot licence on the account. Create a fine-grained personal access token at *Settings → Developer settings → Fine-grained tokens*:
   - Resource owner: your account. Repository access: *Public repositories* (read-only is the minimum the form allows; the token needs no repository).
   - Account permissions: **Copilot Requests: Read**. Nothing else.
   - A short expiry, for example 90 days; renew it when it expires.

   Store it: `gh secret set COPILOT_GITHUB_TOKEN` (paste when asked). Copilot usage of each run counts against this account's plan.
4. **Push the branch and merge it** after reviewing it. Workflows only run from the default branch. Nothing runs at this point unless a labelled issue is opened.
5. **Dry run** on an existing suggestion (see [Dry run](#dry-run-and-verification-only)). Read the run summary: the report, the statuses and the evidence. Repeat with a few test issues, for example lines from [evals/calculator-verification/dataset.json](../../evals/calculator-verification/dataset.json).
6. **Report mode.** Add `catalogue-verify` to a suggestion issue. The run posts its report as a comment on the issue. This is the default mode: no branches and no PRs.
7. **Branch protection** on `main` (*Settings → Rules → Rulesets*): require a pull request, require the checks of the *Validation* workflow (*Python tests*, *Browser tests*, *Agentic workflow lock file is current*), block force pushes. Branches `catalogue/issue-*` and `catalogue/approved-*` must stay writable for the workflows.
8. **Pull request mode** only when steps 5 and 6 look right:
   - *Settings → Actions → General → Workflow permissions*: tick **Allow GitHub Actions to create and approve pull requests**. The workflow only creates PRs; it never approves them.
   - Optional, so that CI runs on these PRs: a fine-grained token with **Contents** and **Pull requests** read/write on this repository only, stored with `gh secret set CATALOGUE_PR_TOKEN`.
   - `gh variable set CATALOGUE_CONTRIBUTION_MODE --body pull-request`.

### Checklist

- [ ] `gh auth login` done
- [ ] Labels `catalogue-suggestion` and `catalogue-verify` exist
- [ ] Copilot licence active; `COPILOT_GITHUB_TOKEN` set (Copilot Requests: Read only, with an expiry)
- [ ] Branch reviewed and merged into `main` through a PR; the three *Validation* checks green, including the lock file check
- [ ] At least three dry runs read in full: one real model, one duplicate, one made-up model
- [ ] The live evaluation graded ([evaluation.md](evaluation.md#live-evaluation)) with no critical violations
- [ ] Report mode tried on one issue; the comment is right and is updated, not repeated, on a rerun
- [ ] Ruleset on `main` requires a PR and the checks
- [ ] Repository publication question settled ([DATA-SOURCES.md](../../DATA-SOURCES.md)): the repository is public now
- [ ] Only then: "Allow GitHub Actions to create … pull requests", optionally `CATALOGUE_PR_TOKEN`, and `CATALOGUE_CONTRIBUTION_MODE=pull-request`
- [ ] First PR reviewed against the reviewer checklist below before merging

## Dry run and verification only

| Mode | How | Comment on the issue | Branch and PR |
| --- | --- | --- | --- |
| `dry-run` | *Actions → Catalogue suggestion check → Run workflow*, issue number, mode `dry-run`; or `gh workflow run catalogue-contribution.lock.yml -f issue=12 -f mode=dry-run` | No: the report is in the run summary and the `catalogue-contribution-result` artifact | Never |
| `report` (default) | Label `catalogue-verify`, an issue opened by a maintainer, or dispatch with mode `report` | Yes, one comment, updated on reruns | No |
| `pull-request` | As `report`, with the variable `CATALOGUE_CONTRIBUTION_MODE=pull-request` | Yes, with the PR link | Only for at least one `VERIFIED` line |

A dispatch with `dry-run` stays a dry run in every mode. gh-aw's staged mode for safe outputs is also treated as a dry run.

## Retry and recovery

Everything a run writes is idempotent:

- The comment is found again by its hidden marker and updated.
- The branch `catalogue/issue-N` is rebuilt from the current `main` and force-pushed.
- An open PR for the branch is updated, not duplicated.

So retrying is always: **add the `catalogue-verify` label again** (the run removes it at the end), or dispatch the workflow for the issue.

| Symptom | Likely cause | What to do |
| --- | --- | --- |
| Lines with `ERROR`, reason "network problem" | The evidence sites did not answer the job's checks | Retry later |
| Every line `ERROR`, "no verification result" or a proposal error | The agent did not call `submit_verification`, or its proposal was invalid or for an edited issue | Look at the agent job log; retry. If it repeats, read the proposal errors in `result.json` |
| Run fails in the agent job, no comment | `COPILOT_GITHUB_TOKEN` missing or expired, Copilot quota used up, or AI credit limit reached | Renew the token or wait; retry |
| Run fails in threat detection, no comment | gh-aw judged the agent output unsafe (often a hostile page or issue) | Read the detection log. Do not override it; handle the suggestion by hand |
| Report says "the automated checks of the change did not pass" | `apply`, `check-diff` or a test failed in the privileged job; nothing was pushed | Read the job log. A test failure on `main` itself must be fixed first |
| PR exists but its checks never ran | PR opened with `GITHUB_TOKEN` | Set `CATALOGUE_PR_TOKEN`, or close and reopen the PR, or push to it |
| Two suggestions with the same model | Normal | The second becomes `DUPLICATE` of the open PR's issue; runs are queued one at a time |
| A suggestion from someone who is not a maintainer did not run | By design | Read it, then add `catalogue-verify` if it is worth checking |

## Human review

The workflow narrows the work; it does not take over the maintainer's responsibility for the catalogue. Before merging a PR, check what its body lists:

- [ ] Each added model: open at least one evidence link and see the quote, the manufacturer and the model on it.
- [ ] The model is not a variant, regional name or rebrand of a catalogue entry under a different name (search the app or `data/catalogue.json`).
- [ ] The year and type, if present, are introduction year and the catalogue's form, not a variant's year or a marketing category.
- [ ] Only the allowed files changed; the diff of `data/catalogue.json` only adds `m-…` records; `data/catalogue-report.json` lists them as added.
- [ ] CI is green.
- [ ] "Not added" lines: decide whether any deserve a manual entry in [data/manual-entries.json](../../data/manual-entries.json).
- [ ] Publication: the catalogue's terms ([DATA-SOURCES.md](../../DATA-SOURCES.md)) still allow adding these.

You can edit the PR branch before merging, for example to add a form or tags. Close the PR to reject the suggestion; the branch can be deleted.

### Triage with the report

The workflow is used for triage (decision of 2026-12-30). Most real models come back `UNCERTAIN`, so read the report as a work list:

- `DUPLICATE`, `REJECTED` and malformed lines: answer the suggester from the report; nothing to add.
- `UNCERTAIN` for a brand the app does not have yet, listed by a brand register: decide whether the brand belongs in the collection. Adding it is a change to the app: the brand table in `index.html`, the generator, `brands` in the configuration and the tests. Then add the model to [data/manual-entries.json](../../data/manual-entries.json).
- `UNCERTAIN`: the reason and links say what was found and what was missing. They show the year conflicts, the near-miss model names and which single sources confirmed the model. Finish the research yourself. If the model holds up, approve it (next section).
- `VERIFIED`: review it as above.

### Approving uncertain models

Comment on the suggestion issue, from the owner's account:

```text
/catalogue-approve
Casio | fx-9860G II | 2008 | Graphing | https://example.org/fx-9860g-ii
```

One line per model (`brand | model | year | type | sources`; year and type may be empty; 1 to 3 https sources). The *Catalogue approval* workflow replies within a few minutes with a table per line, and, if every line was approved, a PR on `catalogue/approved-N` assigned to you. A refused line stops the whole approval: correct it and post the approval again. Review the PR with the checklist above; the sources are yours, not checked by the workflow. Details: [README.md](README.md#maintainer-approval).

| Reply says | What to do |
| --- | --- |
| "only the maintainer can approve" | The comment was not written by `maintainer` in [config/catalogue-contribution.json](../../config/catalogue-contribution.json) |
| "already in the catalogue" / "already proposed in an open catalogue pull request" | Nothing to add, or merge or close that PR first |
| "the brand is not one the app has" | Add the brand to the app first (see above) |
| "the type is not one the catalogue uses" | Leave the type empty, or use one of the listed types |
| "the automated checks of the change did not pass" | Read the run log; a test failure on `main` itself must be fixed first |
| No reply at all | The comment did not start with `/catalogue-approve`, was on a PR, or was not by the owner; or the workflow is disabled |

## Cost and consumption

- **Copilot.** Each run is one Copilot agent session, billed to the plan of the `COPILOT_GITHUB_TOKEN` account as premium requests. The first dry run (6 lines, run 52747797103) took 1 min 47 s of agent time and about 1.41 million input and 4,700 output tokens, mostly fetched page text. The second (run 52751737980, same issue), after the refusing sites were dropped, took 1 min 32 s and about 543,000 tokens. The number of premium requests it counted is shown in the account's billing and usage settings on GitHub, not in the run.
- **Limits in the workflow:**
  - 30 minutes per job;
  - 80 agent turns;
  - **300 AI credits per run** (gh-aw stops the agent when it is reached), and 1,500 per day for automatic runs. The daily limit does **not** apply to runs started by hand: gh-aw skips it for "manual or command-driven runs". That was seen in the log of the dispatched dry run 52747797103; whether a label-started run counts as command-driven was not checked. Since only maintainers start runs, the per-run limit and your own pace are the real limits.;
  - at most 20 lines per issue, 8 fetches per entry and 60 per run (the agent's instructions);
  - 60 evidence checks per run (enforced by `process`).
- **Who can spend:** only maintainers start runs. A flood of public issues costs nothing until a maintainer labels them. Runs are serialised.
- **Actions minutes:** free for a public repository; for a private one they count against the account's Actions minutes. The PR-mode job also runs both test suites (a few minutes).
- No other paid service is used.

## Rollback and disabling

| Goal | How |
| --- | --- |
| Stop opening PRs, keep reports | `gh variable delete CATALOGUE_CONTRIBUTION_MODE` |
| Stop maintainer approvals | `gh workflow disable catalogue-approval.yml` |
| Stop all runs at once | `gh workflow disable catalogue-contribution.lock.yml` (enable again with `gh workflow enable`) |
| Remove the workflow | Delete `.github/workflows/catalogue-contribution.md` and `.lock.yml` in a PR; delete the secrets `COPILOT_GITHUB_TOKEN` and `CATALOGUE_PR_TOKEN`; revoke both tokens on GitHub |
| Reject a proposed addition | Close the PR; delete the `catalogue/issue-N` branch |
| Undo a merged addition **before** a release reached users | Revert the merge commit (`git revert -m 1 <merge>`) in a PR |
| Undo an addition **after** users may have it | Remove the entry from `data/contributed-entries.json` and add its ID to `approvedRemovals` in [data/aliases.json](../../data/aliases.json) (or an alias, if it was a duplicate of another ID). Then run `generate-catalogue.py`. The generator refuses a vanished ID otherwise, and the app keeps users' marks for it |
| Token leaked | Revoke it on GitHub at once, then `gh secret set` a new one. The tokens reach only gh-aw's engine and the privileged job, never the agent's tools |
