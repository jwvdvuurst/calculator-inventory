# ADR 0001: The AI proposes, deterministic code decides, the maintainer approves

- Status: accepted (implemented, not yet run on GitHub)
- Date: 2026-12-30
- Context: [docs/catalogue-contribution/README.md](../catalogue-contribution/README.md)

## Context

Suggestions for the catalogue arrive as GitHub issues, which anyone can open and which may contain anything. Checking whether a model exists, and whether it is new, needs research on the web: that is the part an AI agent is good at. A wrong entry reaches every user's app, and removing it later needs an approved removal (see [DATA-SOURCES.md](../../DATA-SOURCES.md)). The AI Hub rules treat retrieved content as data, and they require host-enforced approval for actions at operating level 3 (writing to shared systems).

## Decision

Split the workflow at a hard boundary:

1. A **read-only agent** (Copilot in gh-aw) researches and returns one structured proposal. It has no GitHub tools and no write token.
2. A **deterministic job without AI** re-derives every fact it relies on:
   - it parses the issue again and binds the proposal to it;
   - it validates the schema;
   - it fetches the cited pages itself, with its own SSRF guard, and finds the quotes;
   - it applies the evidence and identity policies;
   - it rechecks duplicates.

   Only then does it change files. It checks the diff and runs the tests.
3. The **maintainer** reviews and merges. Nothing approves or merges automatically.

The agent's statuses are claims. Code can only confirm a claim or downgrade it, and the deterministic `DUPLICATE` and `REJECTED` outcomes always win.

## Consequences

- A hijacked or mistaken agent can cost time and Copilot requests, but it cannot add an entry the checks would not accept on their own evidence.
- Evidence must be quotable text on a trusted page. Facts that only appear in images, PDFs or JavaScript-rendered pages give `UNCERTAIN`. Precision is chosen over recall.
- The checker (`scripts/catalogue_contribution.py`, about 1,000 lines) is security-relevant code. It has 84 tests, which run the 19 guard evaluations and include a check that the guard suite fails against a credulous checker.

## Alternatives considered

- **Agent writes the change itself** (gh-aw `create-pull-request` safe output with a patch): this is simpler, but the content of the PR would be the AI's. Rejected: the diff policy would then guard AI-written files, rather than code-written ones.
- **No AI; maintainer researches by hand:** this is the existing process (TODO part 2). It stays the fallback for every `UNCERTAIN` line.
- **Several agents** (researcher, verifier, reviewer): rejected. The AI Hub's agent-team-design reference advises the least complex mechanism, and the independent check here is deterministic code rather than a second model.
