# ADR 0002: GitHub Agentic Workflows with the Copilot engine

- Status: accepted (implemented, not yet run on GitHub)
- Date: 2026-12-30

## Context

The specification asks for GitHub Agentic Workflows (gh-aw) with Copilot. The repository is personal (not owned by an organisation), has no backend and uses no paid services. The AI Hub's provider-neutrality reference asks for controls to be enforced by the host, not by the prompt.

## Decision

- Use gh-aw **v1.5.6** (latest release on 2026-12-30), the `copilot` engine, and commit both the source `.md` and the compiled `.lock.yml`. CI recompiles with a checksum-verified binary and fails on any difference.
- Host-enforced controls, all from gh-aw:
  - the AWF firewall with an allowlist equal to the trusted sources;
  - `github: false`, and `bash` limited to four `cat` commands;
  - `roles: [admin, maintainer]`;
  - threat detection with `continue-on-error: false`;
  - limits on turns, time and AI credits;
  - read-only agent permissions;
  - a **custom safe-output job**, `submit_verification`, that receives the proposal only after threat detection passes.
- Copilot on a personal repository needs a fine-grained PAT (`COPILOT_GITHUB_TOKEN`, account permission *Copilot Requests: Read*). `copilot-requests: write` is only available to organisation-owned repositories, so it is set to `none`.
- Research uses `web-fetch` only: `web-search` is not supported with the Copilot engine in this version. Search result pages are never scraped.

## Consequences

- gh-aw is a technical preview; every release so far is a pre-release. Pinning the version and every action SHA and container digest limits drift, but an upgrade needs a recompile and a review of the lock file diff.
- Copilot usage is billed to the token owner's Copilot plan (premium requests). This is the only cost, and it has not been measured yet.
- The agent cannot search the web, so it relies on the trusted sites' own structure. Recall for obscure models is limited.
- Without `CATALOGUE_PR_TOKEN`, PRs opened with `GITHUB_TOKEN` do not start CI (a GitHub rule). This is documented, and the token is optional.

## Alternatives considered

- **A plain Actions workflow calling a model API:** this needs an API key secret, and the sandboxing, firewall and threat detection would have to be built by hand. Rejected.
- **The Claude or Codex engines of gh-aw:** these need another paid subscription. The specification asks for Copilot and forbids silently adding paid services.
