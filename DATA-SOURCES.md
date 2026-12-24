# Data Sources

## CALCUSEUM listing

- **Source:** CALCUSEUM, Vintage Electronic Calculators, <https://www.calcuseum.com>. The listing pages per letter are at `https://www.calcuseum.com/LISTINGS/CALCUSEUM_Listing_<LETTER>_Calcs.htm`.
- **Pages used:** C (Canon, Casio), H (HP), S (Sharp, Sinclair) and T (Texas Instruments).
- **Retrieved:** 2026-12-24. The URLs and SHA-256 checksums are in [data/source-manifest.json](data/source-manifest.json). The downloaded pages are not committed.
- **Fields used per row:** the model title, "Also Known As", the label on the back, the product number, the year of introduction, the classification, and the numeric identifier from the link to the model's calcuseum page.
- **Selection:** the listing prefixes `CANON`, `CASIO`, `HP_calcs`, `SHARP`, `SINCLAIR` and `TEXAS INSTRUMENTS`. Excluded are `CASIO_watches`, `HP_watches`, `SINCLAIR_watches`, `TEXAS INSTRUMENTS_pacs` (plug-in modules) and `CANON_perips` (peripherals). Rebadged models sold under other brand names stay under those brands and are not included.
- **Result:** 5,587 models from calcuseum. With the 2 hand-added Curta entries, the app's catalogue has 5,589. The counts per brand and any year that could not be parsed are in [data/catalogue-report.json](data/catalogue-report.json).
- **Years:** shown as calcuseum writes them (for example `~1975`, `sep-1965`, `197?`). For sorting and the decade filter, `197?` counts as 1970. Years later than the year after the retrieval date are treated as unknown, so the same pinned input always gives the same catalogue. 1,717 models have no year.
- **Spelling:** model names are kept exactly as in the listing, including calcuseum's version suffixes such as `(version-2)` and spellings such as `FX92 Collége`.

### Terms of use

The calcuseum pages state no licence or terms of use. The listing is a collector's compiled work. In the EU, a compiled database can be protected even when the individual facts are not. Using it in a private copy for your own collection is low-risk. **Publishing** the app on a public website, or committing `data/catalogue.json` to a public repository, republishes a substantial part of the listing. Before you do that, either:

- ask the calcuseum owner for permission; or
- host the app privately, for example from a private repository, or on a host with access control.

This project credits calcuseum in the app (Manage → Good to know) and here.

## Hand-added entries

[data/manual-entries.json](data/manual-entries.json) holds models that calcuseum does not list, because calcuseum covers electronic calculators:

| ID | Model | Year of introduction | Source |
| --- | --- | --- | --- |
| `m-curta-1` | Curta Type I (model `Type I`, brand Curta) | 1948 | <https://en.wikipedia.org/wiki/Curta> |
| `m-curta-2` | Curta Type II (model `Type II`, brand Curta) | 1954 | <https://en.wikipedia.org/wiki/Curta> |

Add further entries in the same format, with an `m-` identifier, and run `scripts/generate-catalogue.py`.

## Coverage gaps

Calcuseum focuses on vintage and classic electronic calculators. It lists 120 HP models, and many recent models are missing (for example the Casio fx-CG50, TI-84 Plus CE, TI-Nspire and HP Prime). Recent models could be added from the manufacturers' own product lists as hand-added entries, if needed.

## Trademarks

Casio, Texas Instruments, HP, Sharp, Canon, Sinclair and Curta are trademarks of their owners. This project is not affiliated with them or with calcuseum.com.
