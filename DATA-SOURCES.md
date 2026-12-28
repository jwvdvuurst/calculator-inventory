# Data Sources

## CALCUSEUM listing

- **Source:** CALCUSEUM, Vintage Electronic Calculators, <https://www.calcuseum.com>. The listing pages per letter are at `https://www.calcuseum.com/LISTINGS/CALCUSEUM_Listing_<LETTER>_Calcs.htm`.
- **Pages used:** C (Canon, Casio), H (HP), S (Sharp, Sinclair) and T (Texas Instruments).
- **Retrieved:** 2026-12-24. The URLs and SHA-256 checksums are in [data/source-manifest.json](data/source-manifest.json). The downloaded pages are not committed.
- **Fields used per row:** the model title, "Also Known As", the label on the back, the product number, the year of introduction, the classification, and the numeric identifier from the link to the model's calcuseum page.
- **Selection:** the listing prefixes `CANON`, `CASIO`, `HP_calcs`, `SHARP`, `SINCLAIR` and `TEXAS INSTRUMENTS`. Excluded are `CASIO_watches`, `HP_watches`, `SINCLAIR_watches`, `TEXAS INSTRUMENTS_pacs` (plug-in modules) and `CANON_perips` (peripherals). Rebadged models sold under other brand names stay under those brands and are not included.
- **Result:** 5,587 models from calcuseum. With the 2 hand-added Curta entries and the 330 entries from the collector list (see below), the app's catalogue has 5,919. The counts per brand and any year that could not be parsed are in [data/catalogue-report.json](data/catalogue-report.json).
- **Years:** shown as calcuseum writes them (for example `~1975`, `sep-1965`, `197?`). For sorting and the decade filter, `197?` counts as 1970. Years later than the year after the retrieval date are treated as unknown, so the same pinned input always gives the same catalogue. 1,717 models have no year.
- **Spelling:** model names are kept exactly as in the listing, including calcuseum's version suffixes such as `(version-2)` and spellings such as `FX92 Collége`.

### Terms of use

The calcuseum pages state no licence or terms of use. The listing is a collector's compiled work. In the EU, a compiled database can be protected even when the individual facts are not. Using it in a private copy for your own collection is low-risk. **Publishing** the app on a public website, or committing `data/catalogue.json` to a public repository, republishes a substantial part of the listing. Before you do that, either:

- ask the calcuseum owner for permission; or
- host the app privately, for example from a private repository, or on a host with access control.

This project credits calcuseum in the app (Manage → Good to know) and here.

### Updating the catalogue

The pinned pages are the input of the catalogue, so a new download never replaces them directly:

1. `scripts/fetch-calcuseum.py` downloads to `data/source.candidate/` and `data/source-manifest.candidate.json` (both ignored by git). It checks each page's size and that it is a CALCUSEUM listing.
2. `scripts/promote-sources.py` shows the differences with the pinned manifest: the retrieval date, and for each page unchanged, changed, added or removed. The owner decides whether to promote. The approval code is derived from the candidate manifest, so an approval promotes only the candidate it was given for. The code goes in the commit message.
3. `scripts/generate-catalogue.py` rebuilds the catalogue and adds a `refresh` section to `data/catalogue-report.json`: the previous catalogue version, and the identifiers added, removed and renamed.

[data/aliases.json](data/aliases.json) holds the decisions about identifiers that disappear:

- `aliases`: `"old identifier": "new identifier"` for a model whose identifier changed. The generator checks that the old identifier is no longer in the catalogue, that the new one is, and that there are no chains. Aliases are never changed or removed once published, because old backups may still use them. The app moves the user's data along them.
- `approvedMerges`: old identifiers whose alias points at a model that already existed (two entries merged into one). This needs the owner's decision, because the user's data of both lands on one model.
- `approvedRemovals`: identifiers that disappear without a replacement. Users keep their marks; the app shows them as not in the catalogue.

The generator stops on an identifier that disappears without one of these. Two runs on the same input give byte-identical output; a test checks this.

## Hand-added entries

[data/manual-entries.json](data/manual-entries.json) holds models that calcuseum does not list, because calcuseum covers electronic calculators:

| ID | Model | Year of introduction | Source |
| --- | --- | --- | --- |
| `m-curta-1` | Curta Type I (model `Type I`, brand Curta) | 1948 | <https://en.wikipedia.org/wiki/Curta> |
| `m-curta-2` | Curta Type II (model `Type II`, brand Curta) | 1954 | <https://en.wikipedia.org/wiki/Curta> |

Add further entries in the same format, with an `m-` identifier, and run `scripts/generate-catalogue.py`.

## Collector list

[data/collector-list.csv](data/collector-list.csv) is a list of 1,070 models from 114 brands, compiled by the owner from these pages:

- <https://calculator-museum.nl/?additions>
- <https://www.oldcalculatormuseum.com/calcman.html>
- <https://www.vintage-calculators.nl/electronic_calculators.html>
- <https://www.electronixandmore.com/adam/calculator.html>
- <https://www.datamath.org/Alphabetical.htm>

It has brand, model and source page only: no years or types. `scripts/import-collector-list.py` selects from it and writes [data/collector-entries.json](data/collector-entries.json), with the list's SHA-256 and the source pages of each entry. The selection, as decided on 2026-12-26:

- **Models of brands the catalogue already has that calcuseum does not list:** 222 (Texas Instruments 182, Casio 13, HP 10, Sharp 4, Canon 1). The comparison is by name, ignoring case, accents, punctuation, calcuseum's `(version-N)` suffixes and a leading `HP-`, `TI-` or `Canola`. 536 models of the list were already in the catalogue. A model calcuseum spells very differently can therefore appear twice, and two different models with names that differ only in punctuation (for example `€-2000` and `€-2000+`) count as one.
- **New brands:** every brand of the list with at least the average number of models per brand (9.4): Monroe 21, Commodore 18, Friden / Singer 18, Radio Shack 14, Wang 14, Philips 12, Remington / Sperry 12 and Victor 11, all their models (120).

`HP-` and `TI-` before a number are left out of model names, as calcuseum does (`HP-50G` becomes `50G`); the original name is kept as "also known as".

The same publication caveat as for calcuseum applies: these sites state no licence for their lists, and the list repeats a selection of them.

## Coverage gaps

Calcuseum focuses on vintage and classic electronic calculators. It lists 120 HP models, and many recent models are missing (for example the Casio fx-CG50 and HP Prime; the TI-84 Plus CE and TI-Nspire were added from the collector list). Recent models could be added from the manufacturers' own product lists as hand-added entries, if needed.

## Trademarks

Casio, Texas Instruments, HP, Sharp, Canon, Sinclair, Curta, Commodore, Friden, Singer, Monroe, Philips, Radio Shack, Remington, Sperry, Victor and Wang are trademarks of their owners. This project is not affiliated with them, with calcuseum.com or with the other sites named here.
