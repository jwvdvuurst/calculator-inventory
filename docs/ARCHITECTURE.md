# Architecture

Built with the ai-hub skill `mobile-single-file-web-app`, using the **offline variant**, for the target platform **android**.

## Decisions

| Decision | Choice | Rationale | Rejected alternatives |
| --- | --- | --- | --- |
| Delivery | `index.html` (with the catalogue embedded) plus `sw.js`, `manifest.webmanifest` and two icons | Chrome on Android installs it as a standalone app that starts offline; any free static HTTPS host works | One file only (on Android that gives a browser-tab shortcut that needs the network to start); the earlier Spring and Python server app (hosting cost) |
| Stack | HTML, CSS and vanilla JavaScript; no build step at runtime | One user and about 6,000 rows need no framework; no runtime dependencies | React, Vue, bundlers |
| Catalogue | Immutable JSON in `<script type="application/json">`, generated from four pinned calcuseum pages | Data is not executed, diffs can be reviewed, and it can be rebuilt | Hand-edited data; fetching the catalogue at runtime (network, CSP) |
| Catalogue refresh | Fetch into a candidate folder; promote it only with the owner's approval code for that candidate; the generator reports identifiers added, removed and renamed, and stops on a removal without an alias or approval | A new download cannot silently change what the catalogue is built from; renamed identifiers keep the user's data through the alias map | Fetching straight over the pinned pages; matching renamed models by name at runtime (guesswork) |
| Identifiers | Calcuseum's numeric item ID from each row's detail link; `m-…` for entries added to the catalogue by hand; `u-…` (random) for calculators the user adds in the app | Stable, unique (checked) and linkable; the prefixes cannot collide | Brand plus model (not unique: calcuseum has several versions of one model) |
| User-added calculators, corrections and details | Stored in the same record as the marks (schema versions 2, 3 and 4), merged into the catalogue at runtime | One atomic save for an entry and its mark; travels in the same backup file | A separate storage key (two saves, two backups); editing the embedded catalogue (needs a rebuild and a deploy) |
| Persistence | `localStorage`, one versioned key, values `owned` or `wish` | A few kB; the synchronous API keeps the read-replay-write cycle simple | IndexedDB (not needed) |
| Rendering | Rows built on first use; 100 at a time with "Show more" | About 6,000 rows with two buttons each are too many DOM nodes to build at start-up on a phone | Building all rows at once; virtual scrolling (complexity) |
| Base | The DMC floss app's reviewed persistence, import and export code | Same needs; it already includes fixes from two independent reviews | Writing persistence again |

## Logical layers in `index.html`

The inline script is one IIFE:

1. **Validation**: the identifier pattern, the allowed statuses, size limits, and cleaning of text before it is echoed.
1a. **Platform**: the only code that knows which browser or OS the app runs on, between `// PLATFORM-BEGIN` and `// PLATFORM-END`. It answers questions about capabilities (`isStandalone()`, `canShareFiles()`, `hasWebLocks()`, `withLock()`, `requestPersistence()`) and builds every external link (`checkUrl()`, `intent()`, `externalLink()`). The one user-agent check is a recorded exception: in the app installed on Android (`display-mode: standalone`, `fullscreen` or `minimal-ui`, and an Android user agent), every external link is written as an Android intent (`intent://host/path?query#Intent;scheme=https;…;S.browser_fallback_url=…;end`), so the page opens in the browser app, or in the site's own app, rather than in a browser tab over the app; nothing can be feature-detected for that. Elsewhere links are plain addresses with `target="_blank"`. A static test fails when `userAgent`, `navigator.platform`, `display-mode`, `navigator.canShare`, `navigator.share`, `navigator.locks` or `.persist(` appears in the script outside the markers (CSS media queries in `<style>` are not covered). Another static test fails on `localStorage.clear()` in any form, because other apps on the same origin share the storage.
2. **Catalogue**: parses and freezes the embedded catalogue and precomputes the search text. Also builds, from fixed templates with the `URL` API, the detail URL (from the validated calcuseum number only), the marketplace search links and, for calculators the user added, a web search for the year of introduction. Names go only into an encoded query or one encoded path segment, with `/` replaced by a space. A path segment made only of dots gets no link: the URL parser treats `.` and `..` as path steps, and `%2E` and `%2E%2E` as well (checked in Chromium and Node).
3. **Collection**: the data model, schema migrations and statistics.
4. **Storage**: `localStorage` access, verification by reading back, saved copies (damaged data, data removed by another page, the pre-update copy) and the copy cap.
5. **Query**: pure functions for normalised search (ignoring case, accents and punctuation), filters and natural sort.
6. **Transfer**: export (share sheet or download), validated import, and the merge rule.
7. **State**: the single application state.
8. **View**: DOM rendering with `textContent` only.
9. **Controller**: event wiring and workflows.

`window.CALCINV` exposes the pure functions and the live state to automated tests.

## Data model

A catalogue entry, using short keys to keep the embedded catalogue small (about 785 KiB of JSON; `index.html` is about 850 kB in total):

```json
{ "id": "08944", "b": "hp", "m": "10", "p": "10", "y": 1977, "t": "1977", "f": "Desktop with Display+Printer", "g": [] }
```

`b` brand, `m` model, `k` also known as, `l` label on the back, `p` product number, `y` sortable year, `t` year as written, `f` primary type, `g` further classifications. Empty fields are left out.

The collection, stored under `calcinv.collection.v1` (the key name stays; the record carries its own schema version):

```json
{ "schemaVersion": 4, "updatedAt": "2026-12-27T12:00:00.000Z",
  "items": { "08944": "owned", "m-curta-2": "wish", "u-mjk2x1q4abc": "owned" },
  "custom": { "u-mjk2x1q4abc": { "b": "Commodore", "m": "SR4148", "y": 1976, "f": "Pocket" } },
  "corrections": { "08944": { "y": 1980 }, "m-curta-2": { "m": "Type II (late)", "f": "Hand-cranked" } },
  "details": { "08944": { "q": 2, "c": "Good", "w": "yes", "s": "1234A", "d": "2024-05-01", "p": 45.5, "f": "Marktplaats", "t": "Box and manual" },
               "m-curta-2": { "r": 1, "x": 800 } } }
```

`custom` holds the calculators the user added: `b` brand and `m` model (required, at most 40 and 60 characters), `y` year (integer 1600 to 2100) and `f` type (at most 40 characters) optional. Text is cleaned of control and bidi characters and its whitespace collapsed. A brand that matches a catalogue brand (`casio`, `Texas Instruments`, `TI`, `Hewlett Packard`) is stored with that brand's name and joins its models; any other brand becomes a brand of its own (`x:<name>` in the brand filter).

`corrections` holds the user's corrections to catalogue calculators, keyed by catalogue identifier (never `u-`): `m` model, `y` year and `f` type, each optional but at least one present, with the same limits as above. Only the fields that differ from the catalogue are stored; a correction without fields is removed, which restores the catalogue values. The brand cannot be corrected. A corrected calculator keeps its identifier and mark, and its catalogue entry stays available (`original`) to show and restore. Corrections for identifiers that a later catalogue no longer has are kept, like marks.

`details` holds the user's own details per calculator, keyed by any identifier (catalogue or `u-`): `q` number owned (2 to 99; one is the default and is not stored), `c` condition (40 characters), `w` works (`yes`, `partly` or `no`), `s` serial number (40), `d` date bought (`YYYY-MM-DD`, from 1900), `p` price paid in euros, `f` bought from (60), `t` note (1,000 characters, lines kept); for the wishlist `r` priority (1 high, 2 medium, 3 low) and `x` the most the user would pay. Amounts are numbers from 0 with at most two decimals. Every field is optional; an entry without fields is removed. Details are kept when the mark changes (the form shows the copy fields for an owned calculator and the wishlist fields for a wished one), and are removed with an added calculator.

Version 1 had no `custom`; the migration from 1 to 2 adds an empty one. Version 2 had no `corrections`; the migration from 2 to 3 adds an empty one. Version 3 had no `details`; the migration from 3 to 4 adds an empty one. Stored older data is rewritten as version 4 on the next save. An older copy of the app that is still open then sees "newer" data and stops saving, as designed, until it is reloaded.

## Persistence

These rules are carried over from the DMC app:

- Changes are stored as operations and replayed on freshly read storage.
- A save counts only when the read-back matches what was written.
- Damaged data is copied aside before anything can overwrite it, and entries that cannot be read are skipped without losing the rest.
- Data from a newer schema is never overwritten.
- If storage is blocked, the app works in memory and warns.
- Identifiers that are not in the catalogue are kept.

New in this app:

- **Web Locks.** Each save runs inside `navigator.locks.request(KEY, …)`, so saves from several tabs or windows run one at a time. Without Web Locks the app saves directly and keeps each saved change *unconfirmed*: it is applied on top of whatever is read, and saved again, until a re-read 300 to 600 ms later shows it stored (at most 10 rounds; after that the app warns). In that window a change to the same calculator made in another tab can be overridden. Chrome on Android has Web Locks, so this is only a fallback.
- **Merge rule.** On import, *owned* wins over *wish*, so a merge never removes an owned mark. A merge cannot carry removals: the import summary counts the entries in the file that are not in the collection now and says a merge adds them back and that only *Replace* undoes removals, and the merge confirmation repeats it. When the collection here is empty, the summary recommends *Replace* (the device-move case) and that button gets the focus. User-added calculators are merged by identifier: ones not present are added, ones already present are kept as they are. *Replace* and *Clear* also replace or remove the added calculators; deleting an added calculator also removes its mark. Corrections and details follow the same rule as added calculators: a merge adds the missing ones and keeps the user's own; restoring the catalogue values keeps the mark.
- **Operations.** Adding or editing a user calculator is a `custom` operation, correcting a catalogue calculator a `correct` operation, the user's details a `details` operation (each with a `set` for its mark, saved together), replayed on freshly read storage like the other operations, and verified the same way without Web Locks.
- **Limits.** An import file may hold at most 20,000 entries, 2,000 added calculators, 20,000 corrections and 20,000 details, and a merge is refused if the result would exceed either. Stored data is never treated as damaged because of its size.
- **Size limit, and every backup imports again.** The stored collection (its JSON text) may hold at most 2,500,000 characters (`MAX_STATE_CHARS`). Chrome gives a site about 5.24 million characters of `localStorage` (measured with the pinned Chromium), so the collection plus one safety copy fit. Every change that would make the collection larger than that, or take it past the import's count limits, is refused before it is applied (a mark, the form, a merge or replace import); a change that makes an over-limit collection smaller is allowed. The import limit is derived from it: the collection limit plus 1,000 characters for the backup's own fields (`MAX_IMPORT_CHARS`), and 3 bytes per character in the file (`MAX_IMPORT_BYTES`, about 7.5 MB), because UTF-8 needs at most 3 bytes per character of JavaScript text. A backup is indented for reading, or compact when indenting would make it too large to import. Before an export counts as a backup, the app checks that it would import (size and counts). If it would not (stored data over a limit, for example from two tabs at once, since `save()` replays on freshly read data and does not re-check the size), it is still downloaded, named `…-too-large.json`, with a warning, and not counted as a backup. Browser tests store the largest collection the limits allow, worst case in characters (`"`, escaped as two) and in bytes (`€`, three bytes), and import its backup again.
- **Storage emptied by another page.** All GitHub Pages projects of one account share one origin, so another page can call `localStorage.clear()` or remove the key. If a collection was stored and the key is now missing, the app keeps showing the collection, copies it to `calcinv.collection.v1.cleared.<time>`, turns saving off and offers *Restore it* or *Leave it empty*. The check is whether this window's last known collection is non-empty, so a removal is also caught after damaged data was set aside. While the lock is on, changes made in the window are written into the same copy, so the copy and the download hold everything shown, and an export needs no warning. Restoring is an operation that `save()` drops when anything was stored in the meantime, with a message, so it never overwrites a newer collection. If another window stores a different collection while this one is locked, the lock stays: the window keeps showing the removed collection and offers *Download this collection* or *Show the stored collection* (with a warning if no copy could be saved). If another window restored the same collection, the lock lifts by itself. Clearing inside the app stores an empty collection, so it is not mistaken for this.
- **Copy before a schema update.** Before the first save that writes a new schema version, the stored record is copied to `calcinv.collection.v1.pre-v<N>`; only the latest such copy is kept. It is removed after successful saves on 3 different days (`….pre-v<N>.saves` holds the count and the last day counted), so a few quick reloads do not remove it, or when the user deletes it. If there is no room for the copy, saving stops and the user can download the data and then *Continue without a copy*.
- **Saved copies.** Damaged data, data removed by another page and the pre-update copy are listed under Manage, Saved copies, and can be downloaded or deleted one at a time, after confirmation. At most 3 copies of each kind (`MAX_COPIES`) are kept, so they cannot fill a quota other apps share. When the cap is reached, no copy is deleted without the user: the new copy fails, saving stays off, and the message asks the user to download and delete copies. Deleting one retries the copy.
- **Damaged data at start-up.** If the stored collection cannot be read and this window has never read a good collection, the app copies it aside and turns saving off. It does not continue with an empty collection. The user can download the stored data or choose "Start with an empty collection". Saved copies can be downloaded one at a time, exactly as stored, so a readable copy can be imported again.
- **Backup reminder.** The time of the last JSON backup made on this device is kept outside the collection record: under `calcinv.lastbackup.v1` when the share sheet resolved (a share target was chosen, so the backup is likely saved), and under `calcinv.lastdownload.v1` for a download, which the app cannot confirm. A cancelled share sheet records nothing. At start-up the app shows a reminder when the collection holds data and there was never a backup, or the collection changed after the newest backup and that backup is at least 30 days old (shared) or 7 days old (downloaded). Manage shows the date of the last backup and says when it was only a download. Older versions recorded downloads under `calcinv.lastbackup.v1` too; those are treated as confirmed.
- **Renamed catalogue identifiers.** The catalogue carries an alias map (`"aliases": {"old": "new"}`, from `data/aliases.json`). The app uses an entry only if the old identifier is canonical, is not an added calculator's `u-` identifier and is not in the catalogue, and the new one is in the catalogue; other entries are ignored. When stored data is read, and when a backup is imported, marks, corrections and details move from the old identifier to the new one. A mark on both: *owned* wins over *wish*. A correction or details on both: the new identifier's are kept, and the old ones stay under the old identifier (counted as not in the catalogue), so nothing is dropped. Opening the app does not rewrite storage. Before the first save after a move, the stored record is copied to `calcinv.collection.v1.pre-alias-<catalogue version>`, with the same rules as the pre-update copy: only the latest is kept, and it is removed after saves on 3 days. A banner says how many calculators moved and lists the conflicts; the import summary says the file is older than the catalogue.
- **Canonical keys only.** Import and storage keys must already be in canonical form, so `" 12345 "` cannot override `"12345"` in the same file.

## Offline behaviour and updates

- `sw.js` pre-caches the five deployed files on install. It answers navigations with the cached `index.html` (cache first) and only handles requests to its own origin.
- The generator writes the same `VERSION` into `sw.js` and into `<meta name="app-version">` in `index.html`. It is a hash of `index.html` (with that stamp blanked), the manifest and the icons. A deployed change gives a new `sw.js`. Chrome finds it on the next launch and installs it, then removes the old cache. The page then says "A new version of the app is installed" with a reload button, and asks the user to reload every open copy of the app, so that no tab keeps running the old version (after a schema update an old copy would see newer data and stop saving).
- On install the service worker fetches `index.html?v=VERSION`, which bypasses CDN caches, and accepts it only if it carries the same version stamp. A half-finished deploy, where a CDN serves the new `sw.js` with the old `index.html`, therefore fails to install and leaves the previous version running. A failed install deletes its own partial cache.
- If something else deletes the cache (for example another app on the same origin), the next online visit is served from the network and refills the cache, so offline start works again.
- Cache names include the service worker's scope (`calcinv-<scope>-<version>`), so two copies of the app on one origin never delete each other's cache.
- Registration only happens in a secure context (HTTPS or localhost). Opened from disk, the app still works but has no offline start.

## Security model

| Threat | Mitigation | Residual risk |
| --- | --- | --- |
| Malicious import file | Size (2.5 million characters, 7.5 MB) and count limits, an identifier allowlist pattern, strict values, `textContent` only, cleaning before echo | Low |
| Injection through the catalogue | The generator rejects `<`, `>` and control characters; the JSON escapes `<`; text is rendered with `textContent` | Low |
| Remote code or data exfiltration | CSP `default-src 'none'`, `connect-src 'none'`, hash-pinned script and style; `worker-src`, `manifest-src` and `img-src` allow `'self'` only | A `<meta>` CSP cannot set `frame-ancestors` |
| Link manipulation or data leaks through external links | Links are built with the `URL` API from fixed templates, the name only in an encoded query or path segment; `Platform.checkUrl` accepts only `https:` on five allowed hosts (Marktplaats, eBay, Google, calcuseum, GitHub) without user name, password or port, and an address that fails is shown as plain text; intents are built from the checked URL object; links are built from catalogue data and the user's own model names only; `noopener noreferrer`; `no-referrer` policy | A marketplace learns that someone searched for that model |
| Service worker serving stale or foreign content | Same-origin requests only; a versioned cache; the old cache is deleted on activation | A broken deployment stays cached until the next fixed version |
| Other pages on the same origin | Distinct storage key, lock name and scope-specific cache names; the service worker scope is limited to the app's folder | All GitHub Pages projects of one account share `<user>.github.io`: any of them can read or change `calcinv.*` data, use up the shared storage quota, or clear caches. Only trusted apps should share the origin; a custom (sub)domain gives the app its own origin |
