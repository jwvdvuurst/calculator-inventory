# ADR 0004: Maintainer-started runs, report mode by default

- Status: accepted (implemented, not yet run on GitHub)
- Date: 2026-12-30

## Context

The specification forbids silently enabling privileged autonomous processing of public issues, and asks for a maintainer-only way to retry, reprocess or dry-run. The repository is currently public, so anyone can open an issue. Every run spends Copilot requests.

## Decision

- **Who starts a run:**
  - gh-aw's `roles: [admin, maintainer]` check;
  - an issue opened by the owner or a maintainer runs at once;
  - any other suggestion runs only when a maintainer adds the `catalogue-verify` label, or dispatches the workflow.
- **What a run may do:**

  | Mode | When | Effect |
  | --- | --- | --- |
  | `dry-run` | Requested on dispatch | Run summary and artifact only |
  | `report` | The default | Also an issue comment |
  | `pull-request` | Only when the repository variable `CATALOGUE_CONTRIBUTION_MODE` is `pull-request` | Also a branch and a PR |

  A dispatch asking for a dry run is always a dry run.
- **Retry** means adding the label again (the run removes it) or dispatching the workflow. Every output is idempotent.

## Consequences

- Merging the workflow enables nothing that writes to `main`, and nothing that runs on strangers' issues. Activation is an explicit set of steps for the owner ([operations.md](../catalogue-contribution/operations.md#activation)).
- Suggestions from contributors wait for the maintainer's label. This is a deliberate cost to throughput.

## Alternatives considered

- **Run on every labelled issue:** rejected. It lets anyone spend the owner's Copilot plan, and it exposes the agent to unreviewed input at scale.
- **A slash command in comments** (`label_command` in gh-aw): this cannot be combined with the `issues: opened` trigger in gh-aw v1.5.6, and labels are simpler for one maintainer.
