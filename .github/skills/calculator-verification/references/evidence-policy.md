# Evidence Policy

The authoritative values are in [config/catalogue-contribution.json](../../../../config/catalogue-contribution.json) (`sources`, `acceptance`). The deterministic checker in [scripts/catalogue_contribution.py](../../../../scripts/catalogue_contribution.py) enforces them. This page explains them so that a proposal can meet them.

## Evidence Tiers

| Tier | What | Counts towards acceptance |
| --- | --- | --- |
| 1 | The manufacturer: product pages, manuals, catalogues, announcements, also as an archived copy on web.archive.org | Yes; one confirmed tier-1 source is enough |
| 2 | Specialist calculator museums and historical archives on the trusted list | Yes; two from different families are needed |
| 3 | Reference and collector sites on the trusted list (calculator.org, Wikipedia, hpcalc.org) | No; useful for finding tier-1 or tier-2 sources |
| 4 | Marketplaces, auctions, forums, search snippets, any host not on the list | Never; the firewall blocks them and the checker ignores them |

Search engines are not available to the agent and are discovery aids at most, never evidence.

## When a Source Counts

A cited source counts only when all of these hold:

1. Its host is on the trusted list (an archived copy counts as the site it archives).
2. The checker fetched the page again and found the quote on it, after normalising case, whitespace, dashes and quote marks.
3. The quote contains the model designation (for a short designation, with the brand in front of it).
4. The brand is shown: the page is the manufacturer's, the page names the brand, or the quote names brand and model together.
5. It is independent: two pages of one site, or a page marked `derivedFrom` another, are one family.

## Acceptance

A line becomes `VERIFIED` only when the brand and the model designation are supported by:

- at least one confirmed tier-1 source; or
- confirmed tier-2 sources from at least two different families; or
- one confirmed tier-2 source of a strong document type (`digitised-manual`, `digitised-catalogue`, `photograph`), only while `allowSingleStrongSpecialist` is true in the config. It is false until the owner decides otherwise.

Attributes are separate:

| Attribute | Recorded when | Otherwise |
| --- | --- | --- |
| Year (`y`, `t`) | `yearStatus` is `verified` or `approximate` and a confirmed tier-1 or tier-2 quote contains that year | Left empty, with a warning |
| Approximate year | As above with `approximate`: shown as `~1975` | Left empty |
| Type (`f`) | `formStatus` is `verified`, the form is one of `allowedForms`, and a confirmed source supports `category` | Left empty, with a warning |
| Tags (`g`) | With a recorded type, only tags the catalogue already uses | Dropped |

Years before 1900 are kept as text only, because the catalogue sorts by year from 1900. Nothing is invented to fill the schema.

## Outcomes

| Status | Meaning | Added to the catalogue |
| --- | --- | --- |
| `VERIFIED` | The evidence meets the policy and the model is not in the catalogue | Yes, through a reviewed pull request |
| `DUPLICATE` | Already in the catalogue, in an open suggestion pull request, or twice in this suggestion | No |
| `UNCERTAIN` | Too little confirmed evidence, a possible duplicate that was not ruled out, or a name the maintainer must decide | No; the maintainer may add it by hand |
| `CONFLICTING` | Sources contradict each other on identity | No |
| `REJECTED` | Invalid line, a brand the catalogue does not cover, or demonstrably not a calculator | No |
| `ERROR` | Technical failure: no valid proposal, pages could not be fetched | No; run the check again |

Absence of evidence is not evidence of absence: a calculator nobody could document online is `UNCERTAIN`, not `REJECTED`. A failed fetch is `ERROR` or `unavailable`, never a negative finding. The checker can lower an agent's `VERIFIED` to `UNCERTAIN`, `DUPLICATE` or `ERROR`; it never raises any status to `VERIFIED`.
