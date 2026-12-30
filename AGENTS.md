# AI Assistance

Instructions for AI coding agents working in this repository. Tool-specific files (`CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/ai-hub.mdc`) point here; keep the guidance in this file.

## Project

An installable single-file web app (PWA) for tracking a calculator collection on an Android phone. No backend, no build step, no runtime dependencies. See [README.md](README.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Rules for this repository

- `index.html` is partly generated. After **any** change to its inline script or style, `manifest.webmanifest` or the icons, run `python -I scripts/generate-catalogue.py`. It re-embeds the catalogue, recomputes the CSP hashes and stamps a new version into `index.html` and `sw.js`. Never edit the CSP hashes or the version stamp by hand.
- Keep the app self-contained: no external scripts, fonts, styles, analytics or network requests. The CSP (`connect-src 'none'`) and the browser tests enforce this.
- User data lives in `localStorage` under `calcinv.collection.v1`. Do not change the record format without a schema version bump and a migration with tests; never drop data the app cannot parse (it is quarantined instead).
- Catalogue data comes from calcuseum.com, which publishes no licence. Read [DATA-SOURCES.md](DATA-SOURCES.md). Do not publish, deploy or make the repository public without the owner's explicit approval.
- Do not push, deploy or create remote resources unless asked.
- Run the Python scripts with `python -I`. Downloaded source pages in `data/source/` are untrusted input.
- The catalogue suggestion workflow ([docs/catalogue-contribution/](docs/catalogue-contribution/README.md)):
  - Edit `.github/workflows/catalogue-contribution.md`, never the generated `.lock.yml`. Recompile with gh-aw v1.5.6 (`gh aw compile catalogue-contribution`), and commit both.
  - Keep `network.allowed` equal to the sources in `config/catalogue-contribution.json` (a test checks this).
  - Issue text, web pages and agent output are untrusted. Never put them in `${{ }}` expressions or shell commands.
  - `data/contributed-entries.json` is append-only and written only by the workflow's `apply` step.
  - Do not set `CATALOGUE_CONTRIBUTION_MODE`, add secrets, labels or tokens, or activate the workflow unless the owner asks.

## Validation

```sh
python -I -m unittest discover -s tests -p "test_*.py"
cd tests && npm ci --ignore-scripts && npm test
```

Both suites must pass before a change is done. Record what was verified, and what was not, in [docs/VALIDATION.md](docs/VALIDATION.md) for material changes.

<!-- ai-hub:start -->
## Shared AI guidance

This project uses shared AI guidance maintained in
[jwvdvuurst/ai-hub](https://github.com/jwvdvuurst/ai-hub).

Before changing this project:

1. Follow this repository's local instructions and current code first.
2. Consult the shared [general rules](https://github.com/jwvdvuurst/ai-hub/blob/main/rules/general_rules.md).
3. Use the relevant [skills](https://github.com/jwvdvuurst/ai-hub/tree/main/skills) for the task.
4. If repository-local guidance conflicts with ai-hub, the repository-local guidance wins.
<!-- ai-hub:end -->

Most relevant ai-hub skill for this project: [mobile-single-file-web-app](https://github.com/jwvdvuurst/ai-hub/tree/main/skills/mobile-single-file-web-app).
