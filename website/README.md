# The writeSimply website

One page that shows the app, and the app itself under `/app/`, to write online.

The page follows the look of [0xrinx.in](https://0xrinx.in): one narrow column, one size of text, one film of the app, and the downloads as a list. It is always white, also when the visitor's system is dark.

| File | What is in it |
|------|---------------|
| `index.html` | The words. `page.mjs` adds the film and the downloads |
| `site.css` | How it looks |
| `site.ts` | Plays the film, and marks the download for the visitor's system |
| `public/fonts/` | Geist, with its license |

The online app is not a copy. `build.mjs` builds it from `../src` with the app's own Vite config, and adds what a browser tab needs (`online/`). When the app changes, build again.

## Run it

Install the app's packages once with `npm install` in the folder above. Then, in this folder:

```bash
npm run build
npm start
```

The site is at `http://localhost:1450`, the app at `http://localhost:1450/app/`. After a change, build again and reload.

| Command | What it does |
|---------|--------------|
| `npm run build` | Builds everything into `dist/` |
| `npm start` | Shows what is in `dist/` |
| `npm run deploy` | Puts the site online |
| `npm run downloads` | Asks GitHub for the newest files and updates `downloads.json` |
| `npm run pictures` | Films and photographs the built app again; see the top of `pictures.mjs`. Do this when the app looks different |

## Downloads

The download links come from `downloads.json`, never from the visitor's browser. Each system gets the newest release that has a file for it, so a release for one system leaves the others as they are. When a new one is out:

1. Give the release a higher version than the last one, in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Publish it on GitHub with its installers attached.
3. Run `npm run downloads`, then `npm run deploy`.

Three lines in `downloads.json` are written by hand, and decide what the page warns about:

- `matchesPageFrom` is the first version that has what the page shows. Anything before it is called older.
- `testedFrom` has the first version of each system that someone has tried on a real computer. A system that isn't there is called new and not tested yet.
- `signedFrom` has the first signed version of each system. macOS and Windows warn people about the others, so the page does, too.

## Put it online

```bash
npm run deploy
```

This builds the site and sends it to the `gh-pages` branch, which GitHub Pages shows at `writesimply.0xrinx.in`. Commit your changes first, so that the code on GitHub matches the site.

The address is in `deploy.mjs`, and the build needs it so that shared links show a picture. **Don't change it lightly.** Browsers keep the online notes per address. If the site moves, the notes people wrote stay behind at the old one.

## Good to know

- Online notes live in the browser's storage, which holds about 5 MB.
- The app opens in one tab at a time, because every tab saves all notes at once.
- Browsers keep some shortcuts for themselves, such as `⌘N` and `⇧⌘T`. Everything is in `⌘K`, too.
- Local music and the notes folder are for the desktop, and the online app says so.
- Don't add a file called `tsconfig.json` here while the app runs with `npm run dev`: Vite would reload it.
