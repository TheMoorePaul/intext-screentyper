# InText Screentyper

> **macOS, Windows, Linux and Android**, plus a web app you can host yourself. Grab the installer (or the Android APK) from
> [Releases](../../releases). iPhone and iPad are on hold for now: the web app works there in the meantime.
>
> **Android users on 0.45.1 or earlier:** this project moved from `TheMoorePaul/intext` to `TheMoorePaul/intext-screentyper`.
> GitHub redirects the old address, so desktop updates carry on as usual. On Android, though, older versions only accept downloads
> from the old address, so their one-tap update to 0.46.0 is refused. When it says the download couldn’t start, choose **Copy the link** and paste it into
> your browser, or download the APK from [Releases](../../releases). Obtainium users: if updates stop, change the app's source to
> `https://github.com/TheMoorePaul/intext-screentyper`. From 0.46.0 on, both addresses work.

Writing software designed by humans for humans, written by robots.

Look, I have a job, I have a life, and I have a stack of half-finished scripts. The sum total of my nightly free time after I've done everything that needs doing is probably somewhere between thirty and ninety minutes, and I probably only have about ten to thirty minutes of energy left before I collapse and turn on The Office or something. So, when the choice is using that time fighting my screenwriting software because something is out of sync or misformatted or whatever, that's time I don't have. And I love Obsidian, but it's way too easy to get distracted with all the little bits and pieces. Also, I really don't want to wake up tomorrow and find out whatever I'm using has decided to switch to a monthly service, and suddenly I'm mass-exporting my screenplays to PDFs and figuring out if it's going to be easier to use some other software's import tool or just retype it myself.

So I followed in the footsteps of every Hollywood great, abandoned every ethical fiber I had and told Claude to make InText. It's a
Fountain screenwriting editor. Your screenplays and notes are plain text files on your own computer. If InText vanishes tomorrow, your work doesn't.
That's the whole pitch, honestly. Everything else is detail, and the detail is in **[the guide](docs/GUIDE.md)**.

## Installing

Go to [Releases](../../releases), download the installer for your system, run it. That's it. That's the section.

- **macOS**: there are builds for Apple silicon and Intel Macs.
- **Windows** and **Linux**: one installer each.
- **Android**: the APK (`InText_<version>_droid_aarch64.apk`). Open it on the phone to install. [Obtainium](https://github.com/ImranR98/Obtainium)
  can install and update it straight from this repository, and InText adds itself to Obtainium from Settings › Updates. See
  [ANDROID.md](ANDROID.md).
- **In a browser**: InText also runs as a web app you can host yourself, for you or a whole writers' room. It installs to
  your dock or home screen, works offline, and keeps Binders in the browser. See [Hosting InText yourself](docs/SELF-HOSTING.md).
- **On your server**: run InText in Docker or Podman, with your Binders kept on the server and the same on every device you sign
  in from. See [The InText server](docs/SERVER.md).

Once it's installed, InText keeps itself up to date. Out of the box it checks for a newer version when it starts and once a
day, and *asks* before doing anything; Settings › Updates can make it update by itself while you're away, or never look at all
(see [Updates](docs/GUIDE.md#updates)). Every update is signed, and the app won't install anything whose signature
doesn't match. (On Android, the new APK downloads to your phone and you tap to install it; see [ANDROID.md](ANDROID.md).) macOS
and Windows will warn you the first time you open it, though. That's next.

## "Apple could not verify…" and "Windows protected your PC"

The first time you open InText, your Mac or PC is going to tell you, in fairly alarming language, that it doesn't trust it. Here's
why, and how to get past it.

**Why it happens.** Apple and Microsoft only fully trust apps from developers who pay for a code-signing identity: Apple's
Developer Program (a yearly fee, plus sending every build to Apple to be "notarized"), and on Windows a certificate from one of the
companies Microsoft trusts (also yearly, also not cheap). InText is free and made by one person, so the Mac and Windows builds aren't
signed that way. Your computer can't tell who made the app, so it warns you. That's all the warning means: *unknown developer*, not
*something bad was found*. It says nothing about what's inside.

What InText *does* sign is every update, with a key only the project has. Once it's installed, the app checks each update's
signature and refuses anything that doesn't match, so the trust you give it on day one isn't handed to whoever comes along later.

**Only do this for a copy you got from this project's [Releases](../../releases) page.** If you downloaded InText anywhere else, don't
override the warning; get it from Releases instead. The warnings below exist for a good reason, and "click past this" is exactly what
malware tells people to do.

### On a Mac

macOS Sequoia (15) and later, including Tahoe (26) and Golden Gate (27), no longer let you Control-click an app and choose Open to
skip the check. You approve it once in System Settings instead:

1. Drag InText from the downloaded disk image into **Applications**, then open it. macOS says it can't verify the developer and
   offers only **Done** or **Move to Trash**. Choose **Done**.
2. Open **System Settings › Privacy & Security** and scroll down to **Security**. You'll see a line saying InText was blocked. Click
   **Open Anyway**. (The button is there for about an hour after you tried to open the app. If it's gone, open InText again first.)
3. Confirm with **Open Anyway**, then enter your Mac's password.

That's it. From then on it opens like any other app. Updates InText installs itself come straight from the app, not a browser,
so they normally don't bring the warning back.

**If macOS says "InText is damaged and can't be opened"** (and there's no Open Anyway anywhere), nothing is actually damaged. It's
the same check, worded worse, and it's most common on Apple silicon Macs. Clear the "downloaded from the internet" flag the
browser put on the app: open **Terminal** (Applications › Utilities) and run

    xattr -dr com.apple.quarantine /Applications/InText.app

Then open InText normally. (If you put it somewhere other than Applications, use that path instead. The easy way: type
`xattr -dr com.apple.quarantine ` with a space at the end, drag InText's icon into the Terminal window, and press Return.)

### On Windows

1. Run the installer. A blue window says **Windows protected your PC**, with only a **Don't run** button.
2. Click **More info**. You'll see "Publisher: Unknown publisher", and a **Run anyway** button appears. Click it.
3. Install as usual.

**If there's no Run anyway button:** right-click the installer, choose **Properties**, check **Unblock** at the bottom of the General
tab, click **OK**, and run it again. (On a work or school PC, an administrator may have turned the override off; ask them.)

**If Windows blocks it outright with no options at all,** that's **Smart App Control**, which is on for some fresh installs of
Windows 11. It doesn't allow exceptions for unsigned apps. The only way past it is to turn it off in **Windows Security › App &
browser control › Smart App Control settings**, which turns it off for every app, not just InText. That's your call; if you'd rather
keep it on, the [web app](docs/SELF-HOSTING.md) works in any browser with no installer at all.

Linux doesn't do any of this. If the AppImage won't start, it just needs permission to run: right-click it, **Properties ›
Permissions**, check "Allow executing file as program" (or run `chmod +x InText_*.AppImage`).

## What it does

- **You type, it formats.** `INT. KITCHEN - NIGHT` is a scene heading because it looks like one. The page on screen is the page
  that prints. ([Writing](docs/GUIDE.md#writing))
- **It saves itself**, keeps timed backups, and shows what changed since any of them.
  ([Saving and backups](docs/GUIDE.md#saving-backups-and-going-back))
- **A project is a folder**, called a Binder: screenplays, notes and pictures, all ordinary files.
  ([Binders](docs/GUIDE.md#binders)) Several that belong together, like the seasons of a show, can share a
  [Bible](docs/GUIDE.md#bibles-binders-that-belong-together).
- **It knows your scenes and characters:** scene lengths, running time, who's in what and how much they say, and cards for both.
  ([Scenes and characters](docs/GUIDE.md#scenes-and-characters))
- **It opens what you already have:** Final Draft, Fade In, Highland, Celtx, Trelby, Word, PDF and plain text.
  ([Opening other formats](docs/GUIDE.md#opening-other-formats))
- **It exports** PDF, Final Draft, Word, plain text and sides. ([Exporting](docs/GUIDE.md#exporting))
- **It gets out of the way.** Focus mode, no pop-ups, no account, no internet needed.

What InText promises about your files, and how to get work back after a crash, is in [docs/FILE-FORMAT.md](docs/FILE-FORMAT.md).

## Planned

Stuff that's been picked for a later round. Same rules as everything else: quiet, lives in the left Infodrawer, no pop-ups.

- **Revision marks:** an asterisk in the margin beside every line changed since a draft you choose, with the revision's color and
  date at the top of the page.
- **iPhone and iPad:** InText on iOS and iPadOS, as Android has it, with the same Binders and files. On hold for now; the web
  app works there in the meantime.
- **F-Droid:** listing the Android app in the IzzyOnDroid repository, so F-Droid apps can install and update it (see ANDROID.md).

## How InText gets made, and what it's for

**The process.** InText is built in conversation. I'm a screenwriter. I decide what the software should do and how it should feel,
and an AI (Claude) writes the code. We work in rounds. Each round starts with me asking for something. The code gets written with
comments that explain *why* it does what it does, so a person can read it and change it. Then the simulation suite (`npm test`, which
runs the real code against a real screenplay) checks the behavior, and where it matters, pages and PDFs get rendered and actually
looked at. Then I run it, I find the thing that's wrong, and that starts the next round. Every round is written down in `CHANGELOG.md`
under a version number. Libraries are only used if they're open source and their licenses allow use by AI (`THIRD_PARTY_NOTICES.md`).

Claude wrote this README too, working from my notes and from how the app actually behaves. I'll get around to rewriting it in my own
words when I have the time and energy. For now, the screenplay gets that energy.

**The intent.** InText is for human writers, and it should keep being built with them in mind. The goal is for humans to take the
project over in the end: people reading, changing and maintaining the code themselves. Claude is the first coder because it gets the
tool built while I get back to writing screenplays, which is the whole point of having the tool. The comments that explain *why*,
the tests and the changelog are there so that handing it over to people is easy when the time comes.

Its whole job is to get out of the way:

- **The page comes first.** Nothing should compete with the words. New features live in menus, the Infodrawer or the right-click menu,
  never in some toolbar that's always on screen, and Focus mode should always be able to strip everything else away.
- **No interruptions.** No pop-ups, badges, streaks, nags or notifications while someone's writing. I get enough of that from my
  phone. Anything the app needs to say waits for a pause, or for you to ask (updates are offered, never forced).
- **Fewer, better controls.** Menus stay short. A feature earns its spot by helping someone write. If it mostly adds options, it
  probably doesn't belong. (The Tab key passed this test. Barely. Kidding. Mostly.)
- **Your work stays yours.** Screenplays and notes are plain `.fountain`, `.md` and `.txt` files that any other app can open. InText's extras sit
  beside them in `.binder`, never inside them. Saving is automatic, and nothing is ever deleted without asking. If this app dies, your
  screenplay doesn't. If someone ever tries to turn it into a subscription, your screenplay is still sitting right there in a folder,
  and the code is MIT-licensed, so you can just keep running the version you have.
- **The words are yours.** The robots write the software; you write the screenplay. Help with the craft (formatting, spelling,
  structure, exporting) is welcome. Anything that would write in your place should be approached with a lot of care, if at all.
- **Quiet and fast.** It should open quickly, stay snappy in a 120-page screenplay, and work offline.

When in doubt about a change, ask: does this help someone stay in the scene they're writing?

## Releases and updates

`CHANGELOG.md` lists every version so far. InText uses semantic versioning, and installed copies update themselves
([Updates](docs/GUIDE.md#updates)). Building InText from source, where everything in the code lives, the tests and how a release
is made are in [docs/BUILDING.md](docs/BUILDING.md).

## License

InText is released under the **MIT License** (see `LICENSE`). Which means it's yours too. Its libraries, the Courier Prime font (SIL
Open Font License 1.1) and the English spelling dictionary keep their own licenses, all of which allow this; `THIRD_PARTY_NOTICES.md`
lists them and what each one asks for. `npm run build` writes the full license texts of the bundled packages to
`public/third-party-licenses.txt` so they ship with the app; the desktop and Android builds add the Rust crates (and on Android
the AndroidX and Kotlin libraries) compiled into them. You can read it all in the app: Help › Licenses and notices…. The screenplay
the tests run against isn't in the repository and isn't covered.

Final Draft, Fade In, Highland, Celtx, Trelby, Microsoft Word, WriterDuet, Fontsource, Google Fonts and the other product names mentioned here are trademarks of
their owners, named only to say what InText works with. InText isn't affiliated with or endorsed by any of them.

## Credits, and how to support them

InText is a thin layer on top of other people's generous work. Everything below is free to use; where the people behind it accept
money, the last column says where. If InText is useful to you, they deserve it more than InText does.

**In the app**

| What | Used for | License | Support it |
| --- | --- | --- | --- |
| [CodeMirror 6](https://codemirror.net) (state, view, commands, language, search, autocomplete) and [Lezer](https://lezer.codemirror.net), with Marijn Haverbeke's small helpers style-mod, w3c-keyname, crelt and find-cluster-break | the Writing Desk itself (the text editor) | MIT | [marijnhaverbeke.nl/fund](https://marijnhaverbeke.nl/fund) (GitHub Sponsors, Patreon, card or PayPal) |
| [Tauri](https://tauri.app) 2, with its plugins (dialog, fs, persisted-scope, updater, process, window-state) and the [wry](https://github.com/tauri-apps/wry) and [tao](https://github.com/tauri-apps/tao) libraries under it | the desktop and phone app around the Writing Desk | MIT or Apache-2.0 | [Open Collective](https://opencollective.com/tauri) or [GitHub Sponsors](https://github.com/sponsors/tauri-apps) |
| [Courier Prime](https://quoteunquoteapps.com/courierprime), designed by Alan Dague-Greene for John August and Quote-Unquote Apps, packaged by [Fontsource](https://fontsource.org) | the screenplay typeface, on the Writing Desk and embedded in every PDF | SIL Open Font License 1.1 | free, no donation page; Fontsource: [GitHub Sponsors (Ayuhito)](https://github.com/sponsors/ayuhito) |
| [nspell](https://github.com/wooorm/nspell) and [dictionary-en](https://github.com/wooorm/dictionaries), by Titus Wormer | spell checking | MIT (the dictionary files themselves: MIT and BSD, from SCOWL) | [GitHub Sponsors (wooorm)](https://github.com/sponsors/wooorm) |
| [SCOWL](http://wordlist.aspell.net) word lists, by Kevin Atkinson and contributors (the data inside dictionary-en) | the English word list | SCOWL terms (MIT-like, keep the notice) | no donation page found |
| [fflate](https://github.com/101arrowz/fflate), by Arjun Barrett | Yeet Binders, zipped imports | MIT | no donation page found |
| [serde](https://serde.rs) and serde_json, by David Tolnay and others | reading the app's settings and passing messages, inside Tauri | MIT or Apache-2.0 | [GitHub Sponsors (dtolnay)](https://github.com/sponsors/dtolnay) |
| [trash](https://github.com/Byron/trash-rs), by Artur Kovacs and Sebastian Thiel | sending removed files to the Trash / Recycle Bin | MIT | [GitHub Sponsors (Byron)](https://github.com/sponsors/Byron) |
| [windows](https://github.com/microsoft/windows-rs) (Microsoft) and [objc](https://github.com/SSheldon/rust-objc) (Steven Sheldon) | the Windows Share panel; the macOS Dock icon | MIT or Apache-2.0; MIT | no donation page found |

**Online services InText can reach** (only when you use the feature)

| What | Used for | Terms | Support it |
| --- | --- | --- | --- |
| [Openverse](https://openverse.org), by WordPress, and the people who share their pictures as CC0 | Settings › Theme › Background: Find a CC0 Picture… (searching, previews and the picture itself) | the API's terms of use; the pictures are CC0 | — |
| [Open-Meteo](https://open-meteo.com) geocoding, by Patrick Zippenfenig | Location › Manual: finding the city you typed | free for non-commercial use | [GitHub Sponsors (open-meteo)](https://github.com/sponsors/open-meteo), or a paid API plan |
| [GeoNames](https://www.geonames.org), founded by Marc Wick (the place data behind Open-Meteo's search) | the same | CC BY 4.0 | [geonames.org/donations](https://www.geonames.org/donations.html) |
| [Fontsource](https://fontsource.org) and the [jsDelivr](https://www.jsdelivr.com) CDN | Settings › Page › Fonts: finding and installing open-licensed fonts | each font's own license | Fontsource: [GitHub Sponsors (Ayuhito)](https://github.com/sponsors/ayuhito); jsDelivr: [GitHub Sponsors](https://github.com/sponsors/jsdelivr) or [Open Collective](https://opencollective.com/jsdelivr) |
| [Google Fonts](https://fonts.google.com) | Settings › Page › Fonts: installing a Google font by name | each font's own license | no donation page |
| [wooorm/dictionaries](https://github.com/wooorm/dictionaries), by Titus Wormer and the dictionaries' authors, through npm and jsDelivr | Settings › Spelling › Global Dictionary: spelling in other languages | the collection: MIT; each dictionary its own (shown beside it) | [GitHub Sponsors (wooorm)](https://github.com/sponsors/wooorm) |
| [PDF.js](https://mozilla.github.io/pdf.js/), by Mozilla, through npm and jsDelivr | Settings › Saving › Open PDFs with PDF.js: reading PDFs InText's own reader can't (downloaded once, only with the setting on, and checked against its pinned checksum; your PDF stays on the device) | Apache-2.0 | no donation page |
| GitHub (Releases, Issues, the API) | updates, Report a problem, the list of dictionary languages | GitHub's terms | — |

**Building it** (not shipped in the app)

| What | Used for | License | Support it |
| --- | --- | --- | --- |
| [Vite](https://vite.dev) and the [Tauri CLI](https://tauri.app) | building the app | MIT; MIT or Apache-2.0 | Vite: [Open Collective](https://opencollective.com/vite) or [GitHub Sponsors](https://github.com/sponsors/vitejs); Tauri: as above |
| [tauri-action](https://github.com/tauri-apps/tauri-action) | release builds on GitHub | MIT | Tauri, as above |
| [rust-toolchain](https://github.com/dtolnay/rust-toolchain), by David Tolnay, and [rust-cache](https://github.com/Swatinem/rust-cache), by Arpad Borsos | installing and caching Rust in the builds | MIT or Apache-2.0; LGPL-3.0 | [GitHub Sponsors (dtolnay)](https://github.com/sponsors/dtolnay); [GitHub Sponsors (Swatinem)](https://github.com/sponsors/Swatinem) |
| GitHub's own actions (setup-node, setup-java, upload-artifact) | the builds | MIT | — |

**Ideas and methods**

- [Fountain](https://fountain.io), the plain-text screenplay format, created by John August and Stu Maschwitz.
- Sunrise and sunset (the Daylight theme) use the NOAA solar-position approximation.
- Compare With a Backup uses Eugene Myers's diff algorithm (1986), in its linear-space form, written for InText.
- InText's own PDF reader follows the PDF specification (ISO 32000), written for InText; it reads text and positions only.
- Backups name their copies of pictures and fonts with the FNV-1a checksum (Glenn Fowler, Landon Curt Noll and Kiem-Phong Vo),
  which is in the public domain; comment colors use it too, to give each set of initials its color. The picture optimizer is InText's own, on top of the web engine's built-in image decoding and
  encoding.

The full license texts of everything bundled into the app ship with it (`third-party-licenses.txt`, also at Help › Licenses and
notices…); `THIRD_PARTY_NOTICES.md` says what each license asks for.

Now go write something. I'm going to try to.
