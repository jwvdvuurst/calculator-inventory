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
- Part 2: `scripts/import-suggestions.py` reads open suggestions with `gh issue list --label catalogue-suggestion`, treats them as untrusted, compares them with the catalogue, and adds the ones the owner approves to `data/manual-entries.json` with the issue number as source.
- Part 3: when a new catalogue has a model the user added, offer to move the user's mark and details to it and remove the added entry (a migration with tests).

## Reviews and acceptance

- Independent or adversarial review of the platform layer, the external links, the catalogue scripts and the alias migration. Not done yet.
- Test on the owner's phone: the links and intents, the share and download backup flow, the merge dialog, and the reload notice after an update. Not reported yet.

## Outside this repository

- ai-hub `skills/mobile-single-file-web-app` security guidance tells you to encode dot segments as `%2E`. WHATWG URL parsers (Chromium, Node) decode `%2E%2E` and `%2E` as dot segments, so this does not protect a path. Correct the guidance in the ai-hub repository.
