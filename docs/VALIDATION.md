# Validation

This file records what was checked, how, and what was **not** checked. The statuses are **pass**, **fail**, **blocked**, **not-run** and **not-applicable**.

State: commit `7f5425a`, 2026-12-24. Tools: Python 3.13.5, Node.js 22.23.4, and playwright-core 1.57.0 (pinned dev dependency) with Chromium 143.0.7499.4 (build 1200).

## Change of 2026-12-28: catalogue refresh with owner approval, refresh report and renamed identifiers

Follows the ai-hub skill `pinned-catalogue-sourcing` (ai-hub `082d495`): items 10 to 12 of the review.

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 33/33 (9 new) | pass |
| Fetch writes only the candidate | With a fake downloader and temporary paths: 4 pages and the candidate manifest are written; the pinned manifest and pages are byte-identical afterwards; a page that is not a listing stops the fetch | pass |
| Promote needs the approval for this candidate | Without a code and with a wrong code: the differences are shown and nothing changes; a candidate page changed after the code was given is refused; the right code replaces the pages (a removed page goes), writes the candidate manifest and removes the candidate | pass |
| Refresh report and alias rules | Added, removed and renamed are reported; a removal without alias or approval stops the generator; rejected: an old identifier still in the catalogue, a missing target, a chain, a merge without approval, an earlier alias changed or dropped, `u-` and malformed identifiers | pass |
| Reproducible output | The generator runs twice in a copy of the repository; `index.html`, `sw.js`, `data/catalogue.json` and `data/catalogue-report.json` are byte-identical between the runs and with the committed files | pass |
| Browser tests | 76/76 (3 new: stored data moves on load and the old record is copied before the first save; an old backup imports under the new identifiers; no aliases means no change) | pass |
| New tests fail on broken versions | No alias step when reading, no alias step on import, no pre-rename copy, a wish beating an owned mark, and a promote that accepts any code: each fails its test | pass |
| Rename notice on every load | Found by the new test: leftover conflicts showed the notice at every start. Now shown only when something moved | pass |
| Catalogue unchanged | The alias map is empty, so the catalogue version stays `2026-12-24.02c07cd` | pass |
| Live download from calcuseum | Not run; the tests use a fake downloader | not-run |
| Independent or adversarial review of this change | not done | not-run |

Not verified: a real catalogue refresh with renamed identifiers (none exist yet), and the rename banner and copy on the phone. Open items are in [TODO.md](../TODO.md).

## Change of 2026-12-28: platform layer and checked external links

Follows the updated ai-hub skill `mobile-single-file-web-app` (architecture: thin platform layer; security: external links; ai-hub `082d495`).

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 24/24 (2 new: platform checks only inside the markers; no `localStorage.clear()` in any form) | pass |
| Browser tests | 73/73 (72 earlier tests, one using `CALCINV.Platform` instead of `CALCINV.Links`; plus 1 new) | pass |
| Existing link URLs unchanged | The earlier tests that compare exact Marktplaats, eBay, Google, calcuseum and intent addresses pass unchanged | pass |
| New tests fail on broken versions | Planted outside the markers: a `navigator.userAgent` read, a `display-mode` query, a `navigator.locks` check; planted anywhere: `localStorage.clear()`, `Storage.store["clear"]()`, `Storage.prototype.clear.call(…)`: each fails its static test. Without the host check, the link test fails | pass |
| Encoded dot segments | `%2E%2E` and `%2E` in a path are resolved as `..` and `.` by Chromium and Node, so the skill's advice to encode them does not work; a dots-only segment now gets no link | pass |
| Independent or adversarial review of this change | not done | not-run |
| Links and intents on the owner's phone | not reported yet | not-run |

The new browser test checks the exact addresses for names with `# ; ? % / .. &` and a bidi character, a dots-only path segment, a year search with `&`, `=` and `#`, detail links only for calcuseum numbers, the address check (http, another host, a look-alike host, user and password, a port, `javascript:`, not an address), plain text for a refused address, an intent whose query holds an encoded `;`, and the hosts of the links of an added calculator with such a name.

## Change of 2026-12-28: merge dialog, unconfirmed downloads, reload every copy after an update

Follows the updated ai-hub skill `mobile-single-file-web-app` (import, export and offline-variant references, ai-hub `082d495`).

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 72/72 (70 earlier tests, two with updated assertions: the backup status after a download and the update message; plus 2 new) | pass |
| New and updated tests fail on the previous commit (`7afdb53`) | 4/4 fail there | pass |
| Independent or adversarial review of this change | not done. The merge rules, the stored collection format and the service worker are unchanged; the change adds the `calcinv.lastdownload.v1` key and changes texts and focus | not-run |
| The import dialog, the share sheet and the update message on the owner's phone | not reported yet | not-run |

New tests cover: the import summary for an empty collection (Replace recommended and focused) and for a collection with data (entries a merge would add back are counted, Merge focused, the merge confirmation warns, declining changes nothing); a backup through a stubbed share sheet (confirmed; a cancelled sheet records nothing), a later download (unconfirmed, with its own message and status), the reminder after an 8-day-old download and none after an 8-day-old share, and a share newer than a download counting as confirmed.

Not verified: what Chrome on the phone does with the share sheet result (whether choosing a target and then backing out still resolves the share), and whether the download lands in Downloads.

## Change of 2026-12-28: size limit, every backup imports again, storage emptied by another page, pre-update copy, copy cap

Brings persistence in line with the updated ai-hub skill `mobile-single-file-web-app` (persistence and testing references, ai-hub `082d495`).

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 70/70 (57 earlier tests, four with updated assertions: the import limit, the reworded messages, the copy's start counter; plus 13 new) | pass |
| Each new test fails on a broken version | Nine fixes were broken one at a time (no size check, no compact export, the old 1 MB limit, no detection of a removed key, a restore that overwrites, no copy cap, no pre-update copy, a copy that is never removed, a too-large export not flagged): the matching tests failed each time. The five tests for the review findings fail on the code before those fixes | pass |
| Chromium `localStorage` capacity | 5,242,308 characters per origin (pinned Chromium 143), the basis for the 2.5 million character limit | pass |
| Adversarial review of this change (a separate agent, given the rules and the diff) | 3 high, 3 medium and 7 low findings, see below | pass |
| The new messages on the owner's phone | not reported yet | not-run |

New tests cover: the largest collection the limits allow, worst case in characters (`"`) and in bytes (`€`), stored, exported and imported again; growth past the size limit refused (a mark, the form) and shrinking allowed; stored data over the limit loads and its backup is marked too large and not counted; marks past the import's count limits refused, and a backup past them marked too large; storage emptied by another page (copy, saving off, changes kept in the copy, restore, leave empty, restore dropped when something was stored meanwhile, another window's write while locked, removal after damaged data was set aside); the copy cap (no copy deleted without confirmation, deleting one lets saving go on); the pre-update copy (written before the first save in version 4, only the latest kept, removed after saves on 3 days, a full quota during the copy).

Review findings:

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| H1 | high | While a removed collection was shown, another window's write lifted the lock and replaced it silently, losing it if no copy could be made | fixed: the lock stays, with *Download* and *Show the stored collection*; test added |
| H2 | high | After damaged data was set aside, a removal of the key was not detected and the window continued empty | fixed: detection is based on the last known collection; test added |
| H3 | high | A backup past the import's count limits (more than 20,000 entries) was counted as a backup but did not import | fixed: growth past the count limits is refused, and an export is checked to import before it counts; test added |
| M1 | medium | Changes made while the removed collection was shown were in no copy, and *Leave it empty* dropped them | fixed: the copy is updated with each change; test added |
| M2 | medium | Under that lock, the export warned that the backup was incomplete | fixed: no warning under that lock; test added |
| M3 | medium | A restore dropped outside `restoreCleared` gave no message | fixed: `save()` reports it |
| L1 | low | `save()` replays on freshly read data and does not re-check the size, so two windows can take the collection past the limit | open: documented; the export check marks such a backup too large |
| L2 | low | A failed overwrite of the pre-update copy removes the older copy under the same key | open: only after a storage downgrade |
| L3 | low | The pre-update copy went after 3 quick reloads | fixed: counted on 3 different days; test updated |
| L4 to L7 | low | Deleting the matching copy under the lock re-creates it; a write lifts the pre-update lock until the next save; *Leave it empty* wording when another window restored; the copy cap is not atomic across windows without Web Locks | open: no data at risk |

Not verified: the messages and the Manage, Saved copies list on the phone; Chrome's real quota on the phone (it may differ from the desktop build); the re-review of the fixes by the reviewer.

## Change of 2026-12-27: your own details, number owned, entries filter, backup reminder

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 57/57 (52 earlier tests, six of them updated for schema version 4, plus 5 new) | pass |
| Independent or adversarial review of this change | not done | not-run |
| The details form, the filter and the reminder on the owner's phone | not reported yet | not-run |

New tests cover: details for an owned and a wished calculator (stored, cleaned, shown in the row, duplicates counted only when owned, kept when the mark changes, removed when emptied, refused when invalid); details of an added calculator saved and deleted with it; the entries filter for added, corrected and detailed calculators; details in the exported list, in merge and replace, and invalid details in imports (twelve cases); migration of version 3 data; and the backup reminder (none for an empty collection; shown without a backup; hidden by Later; cleared by a backup and not shown after a reload; shown for a 40-day-old backup with a change since; not shown without a change since).

Not verified: the date picker and the decimal keyboard on the phone, and how the longer form scrolls with the on-screen keyboard open.

## Change of 2026-12-27: export list as text

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 | pass |
| Browser tests | 52/52 (one new) | pass |
| Export list on the owner's Android phone after deploying `aa71036` | Reported by the owner on 2026-12-27: it works | pass |

The new test seeds a collection with a catalogue calculator, a corrected one, an added one and an identifier not in the catalogue. It checks the exact text: sections, order by brand and model, year (or "year unknown") and type, the corrected year, the list of unknown identifiers, and the file for an empty collection.

## Change of 2026-12-27: corrections to catalogue calculators, year search, links on Android, author line

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 22/22 (the author link is created by script, so the markup still holds no remote address) | pass |
| Browser tests | 51/51 (45 earlier tests, five updated for schema version 3 and the year-search link, plus 6 new) | pass |
| Independent or adversarial review of this change | not done | not-run |
| Update and intent links on the owner's Android phone after deploying `c673c73` | Reported by the owner on 2026-12-27: the update arrived and links open in Chrome, not in a tab over the app | pass |
| Corrections and **Find year** on the owner's phone | not reported yet | not-run |

New tests cover: an Edit button on every row; correcting a catalogue calculator (only the differences are stored, the brand is read-only, unchanged saves store nothing, the decade filter follows, kept after a reload, restore keeps the mark, an empty year or type keeps the catalogue's); corrections in merge, replace and clear, and invalid corrections in imports; migration of version 2 data; a correction in two tabs without Web Locks; the form's year search; and intent links when the page runs as an installed app with an Android user agent (both simulated).

Not verified: what Chrome on Android actually does with the intent links from the installed app. The intent has no fixed package, so Android picks the default browser, or an app that handles the site (such as the eBay or Marktplaats app). If Chrome keeps such links inside the app, step 5 of the checklist will show it. Google is used for the year search; its results were not checked for quality.

## Change of 2026-12-26: catalogue extended from the collector list

| Check | Result | Status |
| --- | --- | --- |
| Import (`scripts/import-collector-list.py`) | 1,070 rows; 536 already in the catalogue; 330 added: 222 for existing brands, 120 for 8 new brands | pass |
| Catalogue generation | 5,919 calculators; identifiers of at most 40 characters are now enforced | pass |
| Data, static and generator tests | 22/22 (new: brands match the app, collector entries present and traceable to the list's checksum) | pass |
| Browser tests | 45/45; three tests changed because Commodore is now a catalogue brand | pass |
| Owner's Android phone after deploying `ee50bce` | Reported by the owner on 2026-12-26: the update arrived and the new brands are visible | pass |

Found during testing: one generated identifier had 42 characters. The app accepts at most 40, so it rejected the whole catalogue and showed no list. The import now shortens identifiers and the generator rejects longer ones.

Not verified: whether models in the list are the same as calcuseum models with a different name (the comparison is by name only; see DATA-SOURCES.md).

## Change of 2026-12-26: calculators added by the user; marketplace search words

| Check | Result | Status |
| --- | --- | --- |
| Data, static and generator tests | 20/20 | pass |
| Browser tests | 45/45 (34 earlier tests, two updated for schema version 2 and the new search words, plus 11 new) | pass |
| Independent or adversarial review of this change | not done | not-run |
| Automatic update on the owner's Android phone after deploying `c3f6684` to GitHub Pages | Reported by the owner on 2026-12-26: the installed app picked up the new version. Phone model and Android and Chrome versions not recorded | pass |
| The add form and the new search words on the phone | not reported yet | not-run |

New tests cover: adding (saved, listed, searchable, brand filter, counts, marketplace links, reload); adding from an empty search with brand and model filled in; field checks, text cleaning and the duplicate warning; editing and deleting (the mark goes too); merge, replace and clear with added calculators; invalid added calculators in imports; migration of version 1 data; a damaged stored entry being skipped and copied aside; two tabs; saving without Web Locks; the form's layout at 320 px and closing it with Escape. The marketplace test checks *rekenmachine* and *calculator*, and *vintage* only for a known year more than 20 years ago.

Not verified: the form on a real phone (on-screen keyboard, `<dialog>` with TalkBack, the brand and type suggestions), and whether Marktplaats and eBay give useful results with the extra words (*vintage* in particular narrows the results to listings that use it).

## Summary (state of `7f5425a`)

| Check | Result | Status |
| --- | --- | --- |
| Catalogue generation (checksums, validation, minimum counts per brand) | 5,589 calculators: 5,587 from calcuseum plus 2 Curta | pass |
| Data, static and generator tests (`tests/test_catalogue.py`) | 20/20 | pass |
| Browser tests, Chromium with an Android-sized touch viewport (`tests/app.test.js`) | 34/34, in two consecutive full runs | pass |
| Independent verifier review of `c0a0b73` | accept-with-fixes; findings fixed in `7f5425a` | pass |
| Adversarial review of `c0a0b73` | accept-with-fixes; findings fixed in `7f5425a` | pass |
| Re-review of `7f5425a` by the reviewers | not done | not-run |
| Physical Android phone, real Chrome, TalkBack | not available | not-run |

Chromium in Playwright uses the same engine as Chrome on Android, but it runs on a desktop with a simulated phone viewport and touch input. Passing tests there do not prove behaviour on a phone. See [Not verified](#not-verified).

## How to reproduce

```sh
python -I scripts/fetch-calcuseum.py        # only to refresh; otherwise use the downloaded pages
python -I scripts/generate-catalogue.py
python -I -m unittest discover -s tests -p "test_*.py"
cd tests && npm ci --ignore-scripts && npm test
```

## Requirements traceability

| Requirement | Evidence |
| --- | --- |
| Installable Android app, no backend or account, data on the device | The manifest is checked by `test_manifest`. The verifier confirmed it with Chrome DevTools (`Page.getInstallabilityErrors` gave `[]`). The browser tests fail on any request other than the five app files. |
| Starts offline after installation; updates arrive | `service worker installs, and the app starts offline…`; `under a subpath: offline start, then an update is announced…`, which also rejects a half-finished deploy; `if something else clears the cache…` |
| Catalogue: Casio, TI, HP, Sharp, Canon, Sinclair, plus Curta I and II | `test_brand_counts`, `test_curta_entries`, `test_known_models_present`, `test_excluded_lines`. The verifier reproduced every record from the source pages with an independent parser: 0 mismatches. |
| Re-scraped with a repeatable, pinned generator | `test_provenance_recorded`; the generator checks the SHA-256 of every downloaded page against `data/source-manifest.json` |
| Generator treats source text as untrusted | `GeneratorTests` (markup, bidi and zero-width characters, tags, year parsing) |
| Owned and wishlist marks; Marktplaats and eBay search links | `owned and wish toggles…`, `marketplace search text…` |
| Search, filters, sorting | `search matches punctuation-free…`, which includes a query only the punctuation-free match can find; `filters by brand, type and decade…` |
| Export; import with merge or replace; clear with confirmation | `export, then import with merge (owned wins) and replace`, `replace and clear ask for confirmation…`, `merging cannot grow the collection past the limit…` |
| Invalid imports change nothing | `invalid imports are rejected…`: malformed JSON, newer or missing schema, wrong types, markup, `__proto__`, bidi characters, duplicate keys after trimming, another app's backup, deep nesting, an oversized file, and a stale error cleared by the next file |
| No silent data loss | `damaged storage at start…`, `one bad stored entry…`, `data from a newer schema…`, `schema migration…`, `unavailable storage…`, `two tabs…`, `rapid taps in two tabs…` (Web Locks), `without Web Locks, simultaneous taps…` |
| Mobile layout | No horizontal scroll, touch targets of at least 44 px and input text of at least 16 px at 320×568, 360×780, 375×667, 390×844, 412×915, 430×932, 915×412, 844×390 and 1280×800 |
| Accessibility | `keyboard operation and accessible names`; text contrast of at least 4.5:1 in light and dark mode |
| Content Security Policy | `test_csp_hashes_match_inline_code`, `test_no_remote_resources`, `test_no_dynamic_code_or_html_injection`, `test_no_inline_style_attributes_or_handlers`. The browser tests fail on any console error, which includes CSP violations. |
| Deployed files stay in step | `test_service_worker_version_is_current`: the version in `sw.js` and in `index.html` matches the current files. It fails when the generator was not run (checked by changing one character of the style). |

## Reviews

### Independent verifier (`c0a0b73`)

Verdict: accept-with-fixes. It ran both test suites, reproduced the catalogue independently, checked installability, and checked subpath hosting and the update path by hand.

| Finding | Severity | Fix | Status |
| --- | --- | --- | --- |
| V1: VALIDATION.md and the on-device checklist were missing | medium | this file | fixed |
| V2: no automated test of the update path or of subpath hosting | medium | the "under a subpath" test | fixed |
| V3: the search test could not detect broken punctuation-free matching | low | query `hp 41-c` | fixed; fails when that matching is removed |
| V4: the layout viewports did not match the skill | low | added 375, 390, 430 and 844×390 | fixed |
| V5: catalogue size and count wording | low | docs corrected | fixed |
| V6: "/" in model names broke Marktplaats links | low | replaced with a space; tested | fixed |
| V7: generator output depended on the run date | info | year limit taken from the retrieval date | fixed |
| V8–V10 | info | no change needed (the "hewlett packard" string, back gesture, double download on install) | closed |

### Adversarial review (`c0a0b73`)

Verdict: accept-with-fixes. No script injection, CSP bypass or foreign request succeeded. It found one path to data loss and several hardening points.

| Finding | Severity | Fix | Status |
| --- | --- | --- | --- |
| A1: two large merge imports could push storage past the limit; on reload it was treated as damaged, and the app continued empty | high | merge refused above 20,000 entries; stored data never declared damaged for its size; damaged data at start locks saving until the user chooses; saved copies download as importable files | fixed |
| A2: once something else cleared the cache, offline start never recovered | medium | a cache miss is served from the network and refills the cache | fixed |
| A3: a CDN could pair the new `sw.js` with the old `index.html` | medium | version stamp in `index.html`; install fetches `?v=VERSION` and requires a match | fixed (reasoned; tested on loopback, not on a real CDN) |
| A4: without Web Locks, two tabs could lose marks | low | saved changes stay unconfirmed and are re-applied until a re-read confirms them | fixed |
| A5: `" 12345 "` could override `"12345"` in one file | low | only canonical keys are accepted | fixed |
| A6: an old import error stayed visible | low | cleared when a file is analysed successfully | fixed |
| A7: the generator did not check tags, bidi characters or loose year digits | low | stricter validation; generator tests added | fixed |
| A8: the origin is shared with other apps | info | scope-specific cache names; documented in ARCHITECTURE and INSTALL-ANDROID | fixed / documented |

The tests for A1, A2, A3, A4, A5 and A6, and the update test, were each run against the app code of `c0a0b73`. All of them fail there, so they detect the old faults.

The fixes have been tested but have **not** been re-reviewed by the reviewers.

## Not verified

These have **not** been tested. They need the Android phone.

- Installing from Chrome on Android, the icon and standalone window (status: not-run; installability was checked only through Chrome DevTools on a desktop).
- Starting offline on the phone after the app was closed (status: not-run).
- An update arriving on the phone after a new deploy: confirmed by the owner on 2026-12-26 for `c3f6684` on GitHub Pages (status: pass; device details not recorded).
- The Android share sheet for export, and where downloads end up (status: not-run; only download was tested).
- TalkBack (status: not-run).
- The Android back gesture (status: not-run). The app is a single screen; "Manage" is an in-page anchor.
- Opening the Marktplaats and eBay links from the installed app, and whether those sites accept the queries (status: not-run; only the URLs were checked).
- Behaviour when Android or Chrome removes website data (status: not-run).
- The catalogue's data quality beyond the source itself: calcuseum's own errors are carried over (status: not-applicable).

## Manual Android acceptance checklist

Use the phone that will run the app, in Chrome (not Incognito), with the app at its final web address.

1. Open the address. Check that the title is "Calculator Collection" and the counters show 0 owned, 0 wishlist and 5,919 in the catalogue.
2. Search `HP 41`, `fx-82`, `ti 30` and `curta`. The first result should be HP 41C (or 41CV), Casio FX82, TI 30 and a Curta.
3. Tap **Owned** on two models and **Wish** on Curta Type II. Check the counters.
4. Open Chrome's menu → **Install app**. Check the icon and the name "Calculators" on the home screen. Open the app from the icon: it should show the same marks.
5. In the app, tap the **Marktplaats** and **eBay** links of the Curta Type II. Check that each opens a sensible search (with *vintage rekenmachine* or *vintage calculator*) in the browser app or the site's own app, not in a tab on top of this app. Then return to the app.
5a. Search for a model that is not listed, tap **Add it yourself**, complete the form with the on-screen keyboard and save. Check that it is listed as *added by you*, that **Find year** opens a web search, then edit and delete it.
5b. Tap **Edit** on a catalogue calculator, change its year and save. Check that it shows *corrected by you* with the new year, then open it again and tap **Restore catalogue values**.
5c. Mark a calculator owned, tap **Edit** and fill in the number owned (2), condition, date bought (with the date picker) and price paid (with the decimal keyboard), and a note. Check the summary under the row, the duplicate count at the top, and **Entries → With your details**. Then check the details in **Export list**.
6. Tap **Manage → Export collection**. Check that the share sheet opens and save the file (for example to Drive or Files).
7. Remove one mark, import the saved file with **Merge**, and check that the mark is back.
8. Turn on airplane mode, close the app completely (swipe it away), and open it from the icon. It should open with your marks.
9. Turn the phone to landscape and check that nothing is cut off and there is no sideways scrolling.
10. Turn on TalkBack. Check that each row reads the model name and that the Owned and Wish buttons say "Owned, <model>" and "Wish, <model>" with their on or off state.
11. Use the back gesture after tapping **Manage**. It should return to the top of the list, not close the app unexpectedly.
12. Note the phone model, the Android and Chrome versions, and the result of each step.
