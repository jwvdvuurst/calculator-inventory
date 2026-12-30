# Calculator Collection

A small, private, installable web app for an Android phone that keeps track of which calculators you own and which you want. Its catalogue has 6,243 models: Casio, Texas Instruments, HP, Sharp, Canon, Sinclair and Triumph-Adler (with its Adler and Triumph badges) from the CALCUSEUM listing, 25 models added by hand (the Curta Type I and II, and 23 recent models such as the Casio fx-CG50 and HP-49G), and 330 models from a collector's list: models calcuseum lacks (such as the TI-84 Plus CE and TI-Nspire) and eight more brands (Commodore, Friden / Singer, Monroe, Philips, Radio Shack, Remington / Sperry, Victor and Wang). See [DATA-SOURCES.md](DATA-SOURCES.md).

It has no backend, no account and no analytics. Your collection stays in the browser on your phone.

## Features

- An overview of owned and wishlist counts, and owned models per brand.
- One tap to mark a model **Owned** or **Wish**. A second tap removes the mark, and marking a wished model as owned moves it off the wishlist.
- Search by model, product number, alternative name or brand. Search ignores letter case, accents and punctuation, so `fx-82`, `FX 82` and `fx82` find the same model, and `ti 30` finds the TI-30 first.
- Filters for owned, wishlist, brand, type (pocket, desktop, credit card and so on) and decade. Sort by brand and model, model, oldest first or newest first.
- **Add a calculator** that is not in the catalogue: brand, model, and optionally year and type. A search with no results offers to add it, filled in from the search. Added calculators can be edited and deleted, appear in search, filters and counts, and are included in backups. **Find year** searches the web for when one was introduced.
- **Correct a catalogue calculator** with **Edit**: model name, year and type. Corrections are shown instead of the catalogue values, are included in backups, and **Restore catalogue values** undoes them.
- **Your own details** per calculator, in the same form: number owned, condition, whether it works, serial number, date and price bought, where from, and a note; for the wishlist a priority and the most you would pay. They are shown in the list, included in backups and in the exported list.
- Filter on **Entries**: added by you, corrected by you, or with your details.
- A **backup reminder** when the last backup is a month old and the collection has changed since (or there was never one).
- In the app installed on Android, links open in the browser app (or the site's own app), not in a tab on top of the app.
- Wishlist items show ready-made **Marktplaats** and **eBay** searches: the model plus *rekenmachine* (Marktplaats) or *calculator* (eBay), and *vintage* when the model is more than 20 years old. A link opens the marketplace's website; the app itself sends nothing.
- Each calcuseum model links to its calcuseum page.
- Copy the wishlist as text.
- Backup: export to JSON (share sheet or download), import with validation and a choice of *merge* or *replace*, and clear with confirmation.
- **Export list**: a readable text file of the owned calculators and the wishlist, sorted by brand and model, with year and type (your corrections included). It is for reading and sharing, not for importing.
- Installable from Chrome as an app with its own icon, and it starts without a network once installed.
- Light and dark mode, 44 px touch targets, and screen-reader labels.

## Files

```text
index.html               the application, with the catalogue embedded
sw.js                    service worker: offline start and updates
manifest.webmanifest     app name, icons, standalone display
icon-192.png, icon-512.png
data/                    generated catalogue and report, source manifest, alias map, hand-added entries
scripts/                 fetch, promote, collector-list import, catalogue and icon generators, suggestion checker (Python standard library)
config/, schemas/        configuration and data contracts of the catalogue suggestion workflow
evals/                   evaluations of the catalogue suggestion workflow
.github/                 issue form, workflows (CI, catalogue suggestion check), agent and skill for the suggestion check
tests/                   data and static tests (Python), browser tests (Node + Playwright)
docs/                    architecture, validation, Android installation guide, catalogue suggestion workflow, decision records
DATA-SOURCES.md          provenance and terms of the catalogue data
```

Deploy these five files together: `index.html`, `sw.js`, `manifest.webmanifest`, `icon-192.png` and `icon-512.png`.

## Run locally

```sh
python -m http.server 8000
```

Open <http://localhost:8000/>. The service worker also runs on `localhost`.

## Host and install

Host the five files on any static HTTPS host and keep the address the same, because the collection is stored per web address. Step-by-step instructions for GitHub Pages and for installing on Android are in [docs/INSTALL-ANDROID.md](docs/INSTALL-ANDROID.md). Read [DATA-SOURCES.md](DATA-SOURCES.md) before you publish: the catalogue comes from calcuseum.com, which publishes no licence.

## Update the catalogue

1. Run `python -I scripts/fetch-calcuseum.py`. It downloads the four listing pages into a candidate folder (`data/source.candidate/` and `data/source-manifest.candidate.json`). The pinned pages are not changed.
2. Run `python -I scripts/promote-sources.py`. It shows what changed against the pinned manifest and prints an approval code for this candidate. Only the owner decides to promote: `python -I scripts/promote-sources.py --approve CODE`. Record the code in the commit message.
3. Run `python -I scripts/generate-catalogue.py`. It rebuilds `data/catalogue.json`, embeds it in `index.html`, recomputes the Content Security Policy hashes and gives `sw.js` a new version. It stops when an identifier has disappeared and has neither an alias nor an approval in [data/aliases.json](data/aliases.json).
4. Review `refresh` in `data/catalogue-report.json` (identifiers added, removed and renamed), then run the tests below.

Existing collections are kept. When calcuseum renames a model's identifier, add `"old": "new"` to `aliases` in `data/aliases.json`. The app then moves the user's marks, corrections and details to the new identifier, after saving a copy of the old record. A model that disappears without an alias (listed under `approvedRemovals`) stays stored, but it is not counted. See [DATA-SOURCES.md](DATA-SOURCES.md#updating-the-catalogue).

Run `generate-catalogue.py` after **any** change to the inline script or style, the manifest or the icons. Otherwise the CSP blocks the changed code, or installed apps keep the old version. The tests check this.

## Catalogue suggestions

In the app, **Manage → Suggest for the catalogue** opens a GitHub issue form with the calculators the user added. A GitHub Agentic Workflow can check these suggestions:

- a read-only Copilot agent researches them;
- deterministic code checks its evidence and rechecks the catalogue for duplicates;
- only verified new models are proposed as a pull request, which the owner reviews and merges.

The workflow is **not activated**. It needs a Copilot licence and token, and explicit activation steps. See [docs/catalogue-contribution/](docs/catalogue-contribution/README.md).

## Tests

```sh
python -I -m unittest discover -s tests -p "test_*.py"    # data and static checks
cd tests && npm ci --ignore-scripts && npm test            # browser tests (Chromium, playwright-core 1.57.0)
```

The browser tests need the matching Playwright Chromium build installed locally (`npx playwright-core install chromium`). They start a loopback server and make no network requests.

## Known limitations

- Data lives only in this browser on this phone, for this address. Android or Chrome can delete website data, so export backups regularly.
- The collection can hold at most 2.5 million characters of data (for example around 2,000 calculators with full 1,000-character notes), so that it and one safety copy fit in the browser's storage. Changes beyond that are refused, with a message.
- Calcuseum covers vintage and classic electronic calculators well, but some recent models are still missing, for example the Casio fx-CG50 and HP Prime (the TI-84 Plus CE and TI-Nspire now come from the collector list). Add those with **Add a calculator**.
- Nothing has been tested on a physical Android phone yet. See [docs/VALIDATION.md](docs/VALIDATION.md).
