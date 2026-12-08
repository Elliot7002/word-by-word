# Word by Word

A reader for EPUB books that shows one word at a time (rapid serial visual presentation), made for phones. It runs in the browser, works with no internet once it has been opened, and can sync your books and reading places between devices.

## What it does

- Opens EPUB 2 and EPUB 3 files. Books are read on your device; copy-protected (DRM) books can't be opened.
- Shows one word at a time with a fixed red focus letter, from 100 to 1,000 words a minute, with a little extra time at punctuation.
- Tap to play or pause, swipe or use the arrows to skip a sentence, open the chapter list, or drag the progress bar.
- When you pause, it shows the current paragraph; tap any word to carry on from there.
- Remembers every book and your place in it. Dark by default, with a light/dark button in the top bar.
- **Offline:** after the first visit, the website keeps working with no connection. On a phone, add it to your Home Screen.
- **Sync (optional):** sign in with an email and password, and your books, places and speed settings follow you between phone and laptop. Each account only sees its own books. Changes made offline sync the next time you're online.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The website (built from `src/reader.html`) |
| `word-by-word-offline.html` | One self-contained file without sync, for opening straight from a device's storage |
| `sync.js` | Sign-in and sync, using Firebase |
| `firebase-config.js` | Your Firebase project's web settings (`null` turns sync off) |
| `firestore.rules` | Security rules: each account can only read and write `users/<its own id>` |
| `sw.js`, `manifest.webmanifest`, icons | Offline support and Home Screen app details |
| `vendor/firebase.js` | The Firebase SDK, bundled so it works offline |
| `src/` | Source and build script |

## Turning on sync

1. Go to the [Firebase console](https://console.firebase.google.com/) and add a project (Analytics isn't needed).
2. **Authentication** > Get started > **Email/Password** > Enable > Save.
3. **Authentication** > Settings > **Authorized domains** > add your GitHub Pages domain, such as `yourname.github.io`.
4. **Firestore Database** > Create database > choose a location > start in production mode. Then open the **Rules** tab, paste in the contents of `firestore.rules` and press Publish.
5. **Project settings** (gear icon) > Your apps > Web (`</>`) > register an app. Copy the `firebaseConfig` object into `firebase-config.js` in place of `null`:

   ```js
   export default {
     apiKey: "…",
     authDomain: "….firebaseapp.com",
     projectId: "…",
     storageBucket: "…",
     messagingSenderId: "…",
     appId: "…"
   };
   ```

These values are meant to be public. The security rules are what keep each account's data private. Everything fits in Firebase's free Spark plan for personal use.

## Running it locally

Serve the folder with any static server, for example `python3 -m http.server 8000`, then open <http://localhost:8000>. To test sync without a real project, run the Firebase emulators (`firebase emulators:start --only auth,firestore --project demo-wbw`) and add `emulator: true` to the config object.

## Changing the reader

Edit `src/reader.html`, `src/sw.js` or `sync.js`, then run `python3 src/build.py` to rebuild `index.html` and the offline file. When you change any cached file, bump the cache name in `src/sw.js` (`wbw-v4`) so phones pick up the new version.

The Firebase bundle in `vendor/` is built from `src/vendor/firebase-entry.js`:

```sh
npm install firebase esbuild
npx esbuild src/vendor/firebase-entry.js --bundle --format=esm --minify --outfile=src/vendor/firebase.js
```
