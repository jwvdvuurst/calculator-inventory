# Identity Policy

When are two names the same catalogue entry? The deterministic rules below are implemented in `BrandTable`, `compact` and `CatalogueIndex` in [scripts/catalogue_contribution.py](../../../../scripts/catalogue_contribution.py), the same way the existing importers compare names.

## Same Entry (deterministic, automatic)

Two names of the same brand are the same entry when they are equal after:

- ignoring case, accents, spaces, hyphens and punctuation (`CASIO FX82NL` = `Casio fx-82NL`);
- reading `+` as "plus" and `€` as "euro" (`fx-991ES+` = `fx-991ES PLUS`);
- dropping calcuseum's `(version-N)` suffix and a leading brand name or abbreviation (`TI-30XIIS` = `30XIIS (version-1)`, `Canola 120` = `120`);
- also comparing a name in brackets, the "also known as" names, the label and the product number of catalogue entries.

The brand is resolved through `brands` in the config (`Hewlett-Packard` = `HP`, `Adler` and `Triumph` = `Triumph-Adler`, `Canola` = `Canon`). A brand that is not listed is outside the catalogue's scope: adding one needs a change to the app.

## Possibly the Same (investigate, never automatic)

Names that only resemble each other are listed under `possibleDuplicates` in the brief: one name starts with the other, or they differ by a character or two. These are not duplicates by rule. The agent investigates them, and the checker keeps a line `UNCERTAIN` unless each one is addressed in `distinctFrom` or `duplicateOf`.

## Different Entries

- **Variants and revisions with their own designation** are separate entries: `fx-82MS` and `fx-82MS 2nd edition`, `12C` and `12C Platinum`, `fx-991ES` and `fx-991ES PLUS`.
- **Rebadged calculators** are separate entries under each brand: the brand is part of the identity. Triumph-Adler is the exception the catalogue already makes: Adler, Triumph and Triumph-Adler badges are one brand with one row per badge.
- **Regional variants** with a different designation are separate entries. The same designation sold in several regions is one entry.
- **Generations sharing a name** are one entry unless the sources give them different designations; the catalogue's `(version-N)` entries come from calcuseum and are not created by suggestions.

## Normalised Names

The proposed `model` keeps the designation as the manufacturer writes it (`fx-991ES PLUS`, not `FX991ESPLUS`). For HP and TI the checker moves a leading `HP-`/`TI-` into "also known as", as the catalogue does (`TI-84 Plus CE` becomes model `84 Plus CE`, also known as `TI-84 Plus CE`). A proposed model that compares differently from the submitted one is not accepted automatically: a correction of the name is the maintainer's decision.

## Recheck

The checker compares again with the catalogue on the current default branch and with the entries of other open suggestion pull requests just before it writes, and `apply` compares once more while writing. Fuzzy similarity never removes or merges an entry.
