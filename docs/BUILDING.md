# Building InText

For people changing InText, or making releases of it. To just write, get the installer from [Releases](../../../releases).

## Building it yourself

Building from source is for people who are changing InText themselves, or running a system customized
enough that the regular installers won't do. If that's you, welcome, and good luck. Here's how it's put together.

Under the hood: Vite + CodeMirror 6, no framework, wrapped as a desktop app with Tauri 2.

First time only: install Rust (https://rustup.rs) and your platform's Tauri prerequisites (Xcode command line tools on macOS,
WebView2 + Visual Studio Build Tools on Windows, `webkit2gtk` on Linux). Yes, it's a lot. You only do it once. Go make coffee.

    npm install
    npm run tauri dev       # native window with hot reload (instead of a browser tab)
    npm run tauri build     # installer/bundle for your OS, in src-tauri/target/release/bundle

The same web app also runs in a plain browser, without the native window:

    npm run dev       # local dev server
    npm run build     # static site in dist/

Where things live (each file starts with a comment saying what it's for, and why):

- `src/boot.js`  the first script: draws the start page and your Shelf at once, then loads the rest
- `src/main.js`  the app itself: Binders and files, autosave and backups, the Infodrawer, menus, Settings and most panels
- `src/editor.js`  CodeMirror setup: per-line styling, hidden force flags and Markdown symbols, history; `src/parser.js` the
  Fountain line parser; `src/tools.js` force flags and Tab / Shift+Tab element cycling
- `src/import.js`, `src/convert.js`  opens Fountain, FDX, Fade In, Highland, Celtx, Trelby, Word and plain text, because your old screenplays deserve to come with you
- `src/pdfread.js`, `src/pdflayout.js`, `src/pdfjs.js`  PDFs: InText's own reader, the screenplay from the page layout, and PDF.js when it's turned on
- `src/docx.js`, `src/textexport.js`  Export to Word (a styled .docx) and Export as Text (the PDF's layout in spaces)
- `src/pdf.js`, `src/pdffont.js`  screenplay PDF export, no library, just math and stubbornness (and embedded fonts); `src/fdx.js` Final Draft export
- `src/exports.js`  the export panel, where exports are saved, and Settings › Export
- `src/audit.js`  the structure audit's rules, and backup thinning; `src/cards.js` Character and Scene Cards; `src/titlepage.js` title pages
- `src/colors.js`  the eight colors offered everywhere (cards, scenes, comment signers), and how scene and comment colors are kept
- `src/keys.js`  every keyboard shortcut and its default; `src/spell.js` spelling (other languages each in a `src/spellworker.js` worker); `src/fonts.js` custom fonts; `src/imgopt.js` the picture optimizer; `src/diff.js` Compare With a Backup; `src/versions.js` two versions of a file: how they're shown, and which file a conflict copy belongs to; `src/merge.js` merging them, and `src/mergebox.js` the panel that asks about clashes
- `src/pack.js`  Yeet Binders; `src/limits.js` the safety limits (files and folders too big to open)
- `src/native.js`  files on disk in the installed app (`src/webfs.js` in the browser's storage, `src/serverfs.js` on an InText server)
- `src/bible.js`  Bibles: what each Binder in one is called, episode numbering, `.bible/bible.json`; `src/shelf.js` On Your Shelf
  (recent Binders, Bibles and loose screenplays, and how their covers are drawn)
- `src/a11y.js`  the keyboard and screen readers (focus in dialogs, on the start page and in the Infodrawer; real tabs and
  menus); `src/dialogs.js` one panel at a time; `src/ui.js` the right-click menu and the question dialog
- `src/meta.js`  the title page block; `src/episode.js` Series episodes on the title page; `src/margins.js` and
  `src/comments.js` comments in the margins
- `src/pictures.js`  how a picture is written in a screenplay and in a note; `src/today.js` and `src/todaybox.js` the Today count
- `src/names.js`  how long a file's name may be, and the names InText builds itself
- `src/space.js`  running out of storage: the yellow or red strip, and what it says
- `src/markdown.js` notes' Markdown styling; `src/emphasis.js` Fountain's bold, italic and underline; `src/folding.js`
  collapsing scenes; `src/scenes.js` scene lengths and running time; `src/complete.js` suggestions while you type a cue or a
  scene heading
- `src/profile.js`  profiles; `src/location.js` and `src/sun.js` where you are, and sunrise and sunset for the Daylight theme
- `src/movepanel.js`  the Move or copy to Binder panel; `src/outlines.js` the story structures for New Note; `src/dumbidea.js`
  Give me a dumb idea; `src/findcase.js` and `src/matchcase.js` Find and replace's Keep capitalization; `src/quotes.js` the
  start page's quotes; `src/html.js` text made safe for HTML
- `src/sw-template.js`  the web app's service worker; `src/opfs-write.js` writing to the browser's storage from a worker
- `src/style.css`  all the styles, with the corner radius and the motion timings at the top
- `src-tauri/src/lib.rs`  the native side: moving files to the Trash (and, for Move to Binder, a loose screenplay you opened
  yourself), renaming, duplicating, trashing and showing what's on the Shelf, emptying a Binder's Trash, finding Binders and Bibles, making a Bible and moving Binders in and out of one, Email PDF, installing an update, and opening InText's own pages
  (the guide, a problem report, the release page)
- `src-tauri/tauri.conf.json`  app name/id, window size, which dev server to load, bundle icons, the content security policy.
  It also sets `requireLiteralLeadingDot: false` for the fs plugin; without it, macOS and Linux refuse to touch `.binder`. Ask me
  how I found out.
- `src-tauri/capabilities/`  the short list of what the window may do: the dialogs, and files only in the folders you choose (plus
  `Documents/InText` and the app's own configuration folder)
- `src-tauri/icons/`  the app icon (drawn by `src/icon.js`: a clapperboard with teal stripes, and an ink I/E with a teal slash on the board). Regenerate with
  `npx tauri icon <1024px png>` if you change it. While the app runs, the browser tab, window and Dock icons follow your accent color,
  which is a small thing that makes me unreasonably happy
- `scripts/android-patch.mjs`  what the Android project needs on top of Tauri's own (storage access, system bars, links,
  update downloads, handing updates to Obtainium, and the Back button)

The Android app uses the same wrapper (`npx tauri android init`, then `node scripts/android-patch.mjs`); building and signing it
is in [ANDROID.md](../ANDROID.md). iOS is on hold.

## The window

On Windows and Linux the window has no system frame (`decorations: false`): the header is the title bar and InText draws the window
  buttons itself. macOS keeps its traffic lights over the header (`src-tauri/tauri.macos.conf.json`: `titleBarStyle: "Overlay"`).

## Tests

    npm test        # node tests/simulate.mjs

Runs the parser, title page, Tab cycling (yes, it's tested, I take my promises seriously), spell-check word selection, PDF layout
(every option combination), the Daylight theme in 13 time zones, and the real Binder code from `src/main.js` (autosave, backups,
rename/move/delete, conflicts, packs, dictionaries) against `tests/fixtures/SunsetNights.fountain` in a temporary folder. Only the
browser and Tauri are stood in for.

    npm run build && npm run test:editor     # node tests/editor.mjs

Opens the built app in a real Chrome and uses it the way you would, with real key presses: typing and Enter, dual dialogue and the
arrow keys, Focus mode, Undo, find and replace, saving and reopening, PDF and Final Draft export, and getting around with the
keyboard alone (menus, dialogs, the Infodrawer).

    npm run build && npm run test:web        # node tests/webapp.mjs

Runs the web app in the same Chrome, with the security headers a self-hosted copy sends: making a Binder in the browser's
storage, writing, reopening after a reload, the Trash, opening again with the server switched off, and much of the rest:
Settings, the card grid and the card panel, background pictures, Android's Back button (as the page sees it).

    npm run test:server                      # node tests/server.mjs

Starts the InText server (the Docker/Podman version) and tries to get past it: signing in, wrong passwords, paths that try to
leave the data folder, requests from other sites, saving, the Trash, proxy sign-in. All four suites run on
every push (the Tests workflow) and again before every release.

## Making a release

Compiled versions are built by GitHub Actions and delivered to installed copies by InText's own updater (Tauri's updater plugin).
Every update is signed, and the app only installs files whose signature matches the public key baked into it.

**One-time setup** (tedious, but you only do it once)
1. Put the project on GitHub.
2. Make the signing key pair. Keep the private key and its password somewhere safe and never commit them (`*.key` is in `.gitignore`):
   `npm run tauri signer generate -- -w ~/.tauri/intext.key`
3. Point the updater at your repository and store the public key: `npm run updater:setup -- <owner>/<repo> ~/.tauri/intext.key.pub`
4. On GitHub, Settings › Secrets and variables › Actions, add `TAURI_SIGNING_PRIVATE_KEY` (the private key file's contents) and
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
5. Commit `package-lock.json` (then you can turn on npm caching in the workflow).

**Each release**
1. Add a `## [x.y.z] - date` entry to `CHANGELOG.md`. It becomes the release notes on GitHub and in the in-app update dialog.
   A `> **Name:** …` line at the top of the entry (a minor version's film-history name) opens the release notes; the release
   itself is called just "InText vx.y.z".
2. `npm run release -- x.y.z` sets the version everywhere it's kept (`package.json`, `tauri.conf.json`, `Cargo.toml` and InText's
   own entry in the two lock files). Commit and push.
3. Start the Release workflow by hand (GitHub › Actions › Release › Run workflow, on main). Don't push a `vx.y.z` tag yourself:
   publishing the release makes it, and a pushed tag would build everything twice.
4. The workflow tests the code, makes one **draft** release, then builds macOS (Apple silicon and Intel), Windows, Linux, the
   Android APK (signed with the release key from the `ANDROID_RELEASE_*` secrets) and the web app side by side, each uploading
   its own files to that draft. One last step writes `latest.json` (the update feed) from the update bundles' signatures, so
   builds never trip over each other. Look it over and press Publish. The actions it uses are pinned to exact commits, so nothing
   changes under it without an edit to the workflow. (If GitHub cancels a Mac build for lack of runners, re-run the failed jobs.)
5. Before you press Publish, wait for the **Android scan** workflow, which starts by itself after a successful release run. It has
   Google Play Protect scan the draft's APK on emulated phones, so fewer people are asked to. Its summary says whether it's ready
   ([ANDROID.md](../ANDROID.md) has the details). It can't stop or change a release.

**Trying a release out first.** Tick **Set as a pre-release** before you publish the draft. Only people with **Early Versions** on
(Settings › Updates) are offered it. Fine? Edit the release, untick that and tick **Set as the latest release**: the same files go
to everyone. Something wrong? Fix it in the next version number, since an installed copy isn't offered its own version again. Keep
to plain version numbers: InText doesn't list a tag like `v1.2.3-beta.1`.

Local `npm run tauri build` works fine without the private key: signed update bundles are only switched on in CI
(`src-tauri/tauri.updater.conf.json`). Operating-system code signing (Apple notarization, a Windows certificate) is separate and
optional. Without it, macOS and Windows show a scary warning on first install, but updates work either way.

## Versions

InText uses semantic versioning. The current version lives in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`,
kept the same by `npm run release` (the updater compares the app's own version with the newest release). `CHANGELOG.md` lists
every version so far.
