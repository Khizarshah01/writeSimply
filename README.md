<div align="center">

<img src="public/writesimply.svg" width="96" height="96" alt="writeSimply logo" />

# writeSimply
  
**A minimal, distraction-free desktop writing app, offline-first, no accounts, no subscriptions.**

Cross-platform (Linux · macOS · Windows) desktop app built with **Tauri + React + TypeScript**, with a native **Rust** backend for local file storage and audio playback.

![Stars](https://img.shields.io/github/stars/Khizarshah01/writeSimply?style=social)
[![License](https://img.shields.io/badge/license-see%20LICENSE-blue.svg)](./LICENSE)

<img src="https://github.com/user-attachments/assets/fd7f2ed1-5855-465c-a3b7-36df24f24b8d" alt="writeSimply" />
</div>

---

## Overview

writeSimply is a lightweight desktop writing environment for people who just want to write. Notes live on your machine as local files, it works fully offline, opens instantly, and stays out of your way.

Because it's built on **Tauri**, the app ships as a small native binary

> Loved by the community: **43+ GitHub stars** and support from real users through Buy Me a Coffee.

## Screenshots

<div align="center">
  <img src="https://github.com/user-attachments/assets/b4f1bb83-861d-4b72-8b99-fc75412e2bf9" width="49%" />
  <img src="https://github.com/user-attachments/assets/ac8d4a6a-556c-4f87-91e1-969cbd6d8073" width="49%" />
</div>

## Features

**Writing**
- **Rich text without the clutter**: select text for a small formatting toolbar, or type Markdown (`# `, `- `, `[ ] `, `**bold**`) and it turns into headings, lists, checklists and more
- **Focus mode**: nothing but your words. It fills the screen, clears away the bars, holds the line you're writing in place, and dims everything except the current sentence or paragraph. Scroll to read back at full strength; `Esc` brings you back, and tells you how much you wrote.
- **Typewriter mode** keeps the current line in place without the rest
- **The bars step aside** while you type
- **Find and replace** within a note
- **Writing sprints**: a timer with a bell and a count of the words you wrote
- **Daily goal, streak and a calendar** of the days you wrote

**Your notes**
- **Folders and notes** in a side panel, stored as local files
- **Search and commands** in one place (`⌘K` / `Ctrl+K`), across the text of every note
- **A safety net**: autosave, unsaved writing that survives a crash, earlier versions with the changes marked (also when a note was changed somewhere else at the same time), and a trash that keeps deleted notes for 30 days
- **Share a sentence as a picture** (`⇧⌘P`): on paper, at dawn or under the stars, with the cat sitting on your words. Copy it or save it as a PNG.
- **Watch a note write itself**: switch on "Remember how notes are written" in Settings, and any note you write from then on can be played back as a short film, with every hesitation and second thought, and the cat stealing the last letter. Save it as a video in a wide, square or tall shape. It's off until you ask for it, stays on your computer, leaves out what you deleted unless you say otherwise, and can be forgotten note by note.
- **Import** Markdown or plain text, and **export** to PDF, Markdown, a web page or plain text
- **Fully offline**: no account, no cloud, no telemetry; your writing never leaves your machine

**Making it yours**
- **Themes**: Paper, Sepia, Dark, or Auto to follow your system
- **Font, text size and line width**
- **Music**: play a folder of your own songs while you write
- **A cat**, if you want one. It follows your pointer, swats when you click, and falls asleep when nothing happens. While you write it sits in the corner and types along on its own little keyboard, pressing the keys you press. You can also pick it up by the scruff: it dangles, swings, and purrs if you hold it still. Choose black, ginger, grey or white under Settings → Cat. It's off until you let it in, and its meows have their own switch.
- **The cat is a cat**: stop writing for a while and it sneaks up on your last line, looks you in the eye, and knocks a letter off. Your text never changes, and the letter hops back when you return. There's a switch for this, too. Can't wait? `⌘K`, then "Dare the cat".

### Keyboard shortcuts

On Windows and Linux, use `Ctrl` in place of `⌘`. The full list is in the app under `⌘/`.

| Shortcut | Action |
|----------|--------|
| `⌘K` | Search and commands |
| `⌘N` | New note |
| `⌘S` | Save, and keep a version |
| `⌘\` | All notes |
| `⌘F` | Find and replace |
| `⇧⌘F` | Focus mode (`Esc` to leave) |
| `⇧⌘T` | Typewriter mode |
| `⇧⌘H` | Earlier versions |
| `⇧⌘P` | Share a sentence as a picture |
| `⌘P` | Export as PDF or print |
| `⌘,` | Settings |

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Desktop shell** | [Tauri 2](https://tauri.app/) |
| **Native backend** | Rust (`serde`, `serde_json` and the standard library) |
| **Frontend** | React 19, TypeScript, Vite 7 |
| **Editor** | [Lexical](https://lexical.dev/) |
| **Styling** | Tailwind CSS 4, Lucide icons |
| **Intro animation** | Motion |
| **Testing** | Vitest, `cargo test` |

**Design highlights**
- **Plain files on disk**: each note is a JSON file holding its plain text next to the formatted document, so it stays readable without the app. Folders in the app are real folders.
- **Careful writes**: a save goes to a temporary file that then replaces the note, so a crash can't leave half a note behind. Names coming from the window can't reach outside the notes folder.
- **A narrow bridge**: the window has no general access to your files. It calls a small set of Rust commands, and import and export only touch a file you pick in the system dialog.
- **Native audio**: music plays through `afplay` on macOS, PowerShell on Windows and `ffplay` on Linux.
- **A cat without images**: it is a small skeleton posed and drawn in code on a canvas, frame by frame.

### Where your notes live

| System | Folder |
|--------|--------|
| macOS | `~/Library/Application Support/com.rinx.writesimply` |
| Windows | `%APPDATA%\com.rinx.writesimply` |
| Linux | `~/.local/share/com.rinx.writesimply` |

Notes are in `user_data`, with `versions` and `trash` beside it.

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) 20.19+ or 22.12+, with npm
- [Rust toolchain](https://www.rust-lang.org/tools/install) (for Tauri)
- Tauri system dependencies for your OS — see the [Tauri prerequisites guide](https://tauri.app/start/prerequisites/)
- Linux only: `ffmpeg` (provides `ffplay`) for the music player

### Development

```bash
git clone https://github.com/Khizarshah01/writeSimply.git
cd writeSimply

# install frontend deps
npm install

# run the app in dev mode
npm run tauri dev
```

For quick work on the interface, `npm run dev` runs it in a browser at `http://localhost:1420`. Notes are then kept in the browser, and music isn't available.

### Tests

```bash
npx vitest run
cargo test --manifest-path src-tauri/Cargo.toml
```

### Build a release binary

```bash
npm run tauri build
```

The installers end up in `src-tauri/target/release/bundle/`.

For a Mac app that opens without a warning on other people's Macs, sign and notarize it. You need a paid Apple Developer account with a "Developer ID Application" certificate in your keychain. Save your login once with `xcrun notarytool store-credentials writesimply`, then run:

```bash
scripts/release-mac.sh
```

## Contributing

Ideas and PRs are welcome, if there's a feature that would help other writers, open an issue or a pull request.

## Support

If writeSimply helps you write, you can support development here:

[![Buy Me A Coffee](https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20coffee&slug=khizarshah01&button_colour=FFDD00&font_colour=000000&font_family=Comic&outline_colour=000000&coffee_colour=ffffff)](https://www.buymeacoffee.com/khizarshah01)

## License

See [LICENSE](./LICENSE).

The cat's meow, `public/meow.mp3`, is not covered by that license. It is [Cat Meow 8 FX](https://pixabay.com/sound-effects/nature-cat-meow-8-fx-306184/) by SOUND_GARAGE, used under the [Pixabay Content License](https://pixabay.com/service/license-summary/). To use the sound elsewhere, get it from Pixabay.
