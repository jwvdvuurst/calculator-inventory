# To do

Open work after the review against the updated ai-hub skills (ai-hub `082d495`), 2026-12-28. Items 1 to 12 of that review are done; see [docs/VALIDATION.md](docs/VALIDATION.md).

## Open review findings (low severity, no data at risk)

From the adversarial review of the storage safeguards (commit `7afdb53`):

- **L1.** `save()` replays operations on freshly read data and does not check the size again, so two windows together can take the collection past `MAX_STATE_CHARS`. This is documented, and the export check marks such a backup as too large. Fix: check the size of the replayed result in `save()`, and refuse it with a message.
- **L4.** Deleting the copy that matches the lock while the lock is on re-creates it at the next save.
- **L5.** A write from another window lifts the pre-update lock (no room for the `.pre-v<N>` copy) until the next save attempt locks again.
- **L6.** The *Leave it empty* wording does not fit the case where another window already restored the collection.
- **L7.** Without Web Locks, the cap of 3 copies per kind is not atomic across windows, so two windows can each add a copy at the same time.

## Catalogue renames

- A stored record whose only rename effect is a conflict (corrections or details under both the old and the new identifier, with no mark or entry that moves) shows no rename notice. The old entries stay under the old identifier and are counted as not in the catalogue, but the user is not told. Show this once, for example in the entries filter or under Manage.
- The first real catalogue refresh will be the first time `refresh_report`, `approvedRemovals` and the alias map run on live data. Check the report by hand that time.

## Reviews and acceptance

- Independent or adversarial review of the platform layer, the external links, the catalogue scripts and the alias migration. Not done yet.
- Test on the owner's phone: the links and intents, the share and download backup flow, the merge dialog, and the reload notice after an update. Not reported yet.

## Outside this repository

- ai-hub `skills/mobile-single-file-web-app` security guidance tells you to encode dot segments as `%2E`. WHATWG URL parsers (Chromium, Node) decode `%2E%2E` and `%2E` as dot segments, so this does not protect a path. Correct the guidance in the ai-hub repository.
