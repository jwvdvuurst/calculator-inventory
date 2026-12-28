# Installing on Android

## 1. Host the app

The app needs a static HTTPS host. Upload these five files to the same folder:

`index.html`, `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`

Read [DATA-SOURCES.md](../DATA-SOURCES.md#terms-of-use) first: a **public** host republishes the calcuseum-derived catalogue.

**GitHub Pages** (free for public repositories; private repositories need a paid plan):

1. Create a repository and put the five files in the root of `main`.
2. Go to Settings → Pages → *Deploy from a branch* → `main` / `(root)` → Save.
3. After a minute the app is at `https://<user>.github.io/<repository>/`.

Other free static hosts that can deploy from a private repository work the same way. Keep the address the same afterwards: the collection is stored per web address.

All GitHub Pages sites of one account share one web origin (`<user>.github.io`), and with it the browser storage. Your other apps there use different storage keys, so nothing collides, but any page on that origin could read or change the collection. Host only your own, trusted apps there, or give this app its own (sub)domain. If another page there empties the storage, the app keeps showing your collection, saves a copy and asks whether to restore it.

## 2. Install on the phone

1. Open the address in **Chrome** (not in an Incognito tab).
2. Open Chrome's menu (⋮) and tap **Install app**. On some versions it says **Add to Home screen** → **Install**.
3. Open the app from its new icon. It opens in its own window, without the address bar.

From then on, always use the icon. The installed app and Chrome share the same storage for this address, but an Incognito tab does not keep anything.

## 3. Using it

- Search for a model, for example `fx-82`, `HP 41C` or `Cambridge`, and tap **Owned** or **Wish**.
- Tap **Wishlist** at the top to see only wished models. Each one has **Marktplaats** and **eBay** search links. Your Curta Type II is a good one to start with.
- **Manage → Export collection** makes a backup. Choose Google Drive or Files in the share sheet. Do this regularly: if Chrome's site data is cleared, the collection is gone.
- **Manage → Import collection** restores a backup. **Merge** keeps what you have now; **Replace** makes the collection equal to the backup.

## 4. Updates

When a new version is deployed, the installed app picks it up the next time it starts with a network connection. It then shows "A new version of the app is installed" with a **Reload now** button.
