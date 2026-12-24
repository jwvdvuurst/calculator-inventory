# Architecture

Built with the ai-hub skill `mobile-single-file-web-app`, using the **offline variant**, for the target platform **android**.

## Decisions

| Decision | Choice | Rationale | Rejected alternatives |
| --- | --- | --- | --- |
| Delivery | `index.html` (with the catalogue embedded) plus `sw.js`, `manifest.webmanifest` and two icons | Chrome on Android installs it as a standalone app that starts offline; any free static HTTPS host works | One file only (on Android that gives a browser-tab shortcut that needs the network to start); the earlier Spring and Python server app (hosting cost) |
| Stack | HTML, CSS and vanilla JavaScript; no build step at runtime | One user and 5,589 rows need no framework; no runtime dependencies | React, Vue, bundlers |
| Catalogue | Immutable JSON in `<script type="application/json">`, generated from four pinned calcuseum pages | Data is not executed, diffs can be reviewed, and it can be rebuilt | Hand-edited data; fetching the catalogue at runtime (network, CSP) |
| Identifiers | Calcuseum's numeric item ID from each row's detail link; `m-…` for hand-added entries | Stable, unique (checked) and linkable | Brand plus model (not unique: calcuseum has several versions of one model) |
| Persistence | `localStorage`, one versioned key, values `owned` or `wish` | A few kB; the synchronous API keeps the read-replay-write cycle simple | IndexedDB (not needed) |
| Rendering | Rows built on first use; 100 at a time with "Show more" | 5,589 rows with two buttons each are too many DOM nodes to build at start-up on a phone | Building all rows at once; virtual scrolling (complexity) |
| Base | The DMC floss app's reviewed persistence, import and export code | Same needs; it already includes fixes from two independent reviews | Writing persistence again |

## Logical layers in `index.html`

The inline script is one IIFE:

1. **Validation**: the identifier pattern, the allowed statuses, size limits, and cleaning of text before it is echoed.
2. **Catalogue**: parses and freezes the embedded catalogue and precomputes the search text. Also builds the detail URL and the marketplace search links.
3. **Collection**: the data model, schema migrations and statistics.
4. **Storage**: `localStorage` access, verification by reading back, and quarantine.
5. **Query**: pure functions for normalised search (ignoring case, accents and punctuation), filters and natural sort.
6. **Transfer**: export (share sheet or download), validated import, and the merge rule.
7. **State**: the single application state.
8. **View**: DOM rendering with `textContent` only.
9. **Controller**: event wiring and workflows.

`window.CALCINV` exposes the pure functions and the live state to automated tests.

## Data model

A catalogue entry, using short keys to keep the embedded catalogue small (849 kB in total):

```json
{ "id": "08944", "b": "hp", "m": "10", "p": "10", "y": 1977, "t": "1977", "f": "Desktop with Display+Printer", "g": [] }
```

`b` brand, `m` model, `k` also known as, `l` label on the back, `p` product number, `y` sortable year, `t` year as written, `f` primary type, `g` further classifications. Empty fields are left out.

The collection, stored under `calcinv.collection.v1`:

```json
{ "schemaVersion": 1, "updatedAt": "2026-12-24T12:00:00.000Z", "items": { "08944": "owned", "m-curta-2": "wish" } }
```

## Persistence

These rules are carried over from the DMC app:

- Changes are stored as operations and replayed on freshly read storage.
- A save counts only when the read-back matches what was written.
- Damaged data is copied aside before anything can overwrite it, and entries that cannot be read are skipped without losing the rest.
- Data from a newer schema is never overwritten.
- If storage is blocked, the app works in memory and warns.
- Identifiers that are not in the catalogue are kept.

New in this app:

- **Web Locks.** Each save runs inside `navigator.locks.request(KEY, …)`, so saves from several tabs or windows run one at a time. Without Web Locks the app saves directly, with the small race documented for the DMC app.
- **Merge rule.** On import, *owned* wins over *wish*, so a merge never removes an owned mark.

## Offline behaviour and updates

- `sw.js` pre-caches the five deployed files on install. It answers navigations with the cached `index.html` (cache first) and only handles requests to its own origin.
- `VERSION` in `sw.js` is a hash of `index.html`, the manifest and the icons, written by the generator. A deployed change gives a new `sw.js`. Chrome finds it on the next launch, installs it, and removes the old cache. The page then says "A new version of the app is installed" with a reload button.
- Registration only happens in a secure context (HTTPS or localhost). Opened from disk, the app still works but has no offline start.

## Security model

| Threat | Mitigation | Residual risk |
| --- | --- | --- |
| Malicious import file | Size (1 MB) and count limits, an identifier allowlist pattern, strict values, `textContent` only, cleaning before echo | Low |
| Injection through the catalogue | The generator rejects `<`, `>` and control characters; the JSON escapes `<`; text is rendered with `textContent` | Low |
| Remote code or data exfiltration | CSP `default-src 'none'`, `connect-src 'none'`, hash-pinned script and style; `worker-src`, `manifest-src` and `img-src` allow `'self'` only | A `<meta>` CSP cannot set `frame-ancestors` |
| Leaking data through external links | Links are built from catalogue data only; `noopener noreferrer`; `no-referrer` policy | A marketplace learns that someone searched for that model |
| Service worker serving stale or foreign content | Same-origin requests only; a versioned cache; the old cache is deleted on activation | A broken deployment stays cached until the next fixed version |
| Other pages on the same origin | Distinct storage key and cache prefix; the service worker scope is limited to the app's folder | All GitHub Pages projects of one account share `<user>.github.io` storage |
