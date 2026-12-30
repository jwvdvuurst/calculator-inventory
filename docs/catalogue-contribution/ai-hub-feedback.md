# Suggestions for the AI Hub

These came out of building the catalogue suggestion workflow against [jwvdvuurst/ai-hub](https://github.com/jwvdvuurst/ai-hub) at commit `67c9a03`. **They have not been applied to the AI Hub.** The owner can take them over there if useful.

## Guidance that was applied

| AI Hub item | Used for |
| --- | --- |
| `rules/general_rules.md` | Repository rules first; retrieved content is data; report what was and was not verified |
| `rules/ai-agent-safety.md` | Operating levels: the agent at level 1 (read and propose), the deterministic job at level 3 only behind host-enforced controls and human merge |
| `rules/third-party-data-publication.md` | Contributed entries keep their sources; the public-repository finding |
| `references/agent-threat-model.md` | ASI01–ASI10 table in [threat-model.md](threat-model.md) |
| `references/agent-evaluation.md` | Three evaluation layers, scenario fields, known-fail check, pass^k for live runs |
| `references/verification-strategy.md`, `agents/verification-workflow.md` | Outcome vocabulary (pass, fail, blocked, not-run) in [docs/VALIDATION.md](../VALIDATION.md) |
| `references/harness-and-context-engineering.md` | Brief instead of raw issue; skill loaded on demand; small fixed tool set |
| `references/agent-team-design.md` | One agent plus deterministic checks, not a team |
| `references/provider-neutrality.md` | Controls enforced by the host (firewall, permissions, safe outputs), not only by the prompt |
| `agents/researcher.agent.md`, `agents/verifier.agent.md` | Evidence hierarchy and the verifier's stance in [.github/agents/catalogue-verifier.agent.md](../../.github/agents/catalogue-verifier.agent.md) |
| `skills/README.md` (format), `skills/verified-software-change`, `skills/pinned-catalogue-sourcing` | Skill format of [.github/skills/calculator-verification](../../.github/skills/calculator-verification/SKILL.md); validation record; pinned sources |

## Suggested additions

1. **A gh-aw reference or skill.** The AI Hub has no GitHub Agentic Workflows guidance. Lessons worth recording:
   - Commit the `.lock.yml` and check in CI that it is current, using a checksum-verified compiler.
   - Copilot on personal repositories needs a `COPILOT_GITHUB_TOKEN` PAT; `copilot-requests: write` is for organisations only.
   - `web-search` is not available with Copilot.
   - Custom safe-output jobs run after threat detection. Set `threat-detection.continue-on-error: false`.
   - `safe-outputs.concurrency-group` only covers gh-aw's own job, so use workflow concurrency for cross-run consistency.
   - PRs from `GITHUB_TOKEN` do not trigger CI.
   - `label_command` cannot be combined with `issues: opened`.
2. **A "propose, re-derive, enforce" pattern** for agents whose output leads to writes. The agent returns a schema-bound proposal with no fields for actions. A privileged deterministic step re-derives every fact it depends on: it re-parses the input, binds by digest, re-fetches the evidence and finds the quotes. That step alone acts. This generalises beyond catalogues (for example dependency updates or data loads).
3. **Guard evaluations as a layer** in `references/agent-evaluation.md`: deterministic scenarios with *synthetic agent behaviour* (honest, over-claiming, injected, malicious) run against the real enforcement code. Add a mandatory known-fail check with a weakened enforcer. They are cheap, run in CI, and test the part that matters most for safety, independent of model quality.
4. **Evidence checking rules** for research agents (`agents/researcher.agent.md`):
   - an exact quote that the checker finds on the fetched page;
   - source families, so that copies and archives count once;
   - tiers;
   - attributes (year, category) accepted only when a confirmed quote contains them.
5. **An SSRF checklist for agent-cited URLs:**
   - HTTPS on 443 only, no user info, no IP literals;
   - resolve the host and refuse any non-global address;
   - connect to the checked address with SNI (no rebinding);
   - revalidate every redirect;
   - limit type, size and time.
6. **The skill format** could add an optional `outputs:` field (the schema the skill's result must match), so that tooling can link a skill to its contract.
7. **Correction to an earlier item** (already in [TODO.md](../../TODO.md)): `skills/mobile-single-file-web-app` advises encoding dot segments as `%2E`, which WHATWG URL parsers decode.
