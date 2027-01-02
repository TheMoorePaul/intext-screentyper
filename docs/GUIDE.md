# The InText guide

How everything works, by what you're trying to do. In the app, Help (⋯ › Help…, or F1) has the short version.

- [Starting out](#starting-out)
- [The start page and your Shelf](#the-start-page-and-your-shelf)
- [Binders](#binders)
- [Writing](#writing)
- [Title pages](#title-pages)
- [Scenes and characters](#scenes-and-characters)
- [Notes and outlines](#notes-and-outlines)
- [Pictures](#pictures)
- [Saving, backups and going back](#saving-backups-and-going-back)
- [Opening other formats](#opening-other-formats)
- [Exporting](#exporting)
- [Bibles: Binders that belong together](#bibles-binders-that-belong-together)
- [Sharing with other InText people](#sharing-with-other-intext-people)
- [Settings](#settings)
- [When something is wrong](#when-something-is-wrong)

## Starting out

The short version, for a first evening with it:

1. On the start page, press **Create Binder** and choose a folder for it. A Binder is a folder for a project, and InText asks what it's for.
2. Give the screenplay a title (or press **Give me a dumb idea**).
3. Type. `INT. KITCHEN - NIGHT` becomes a scene heading, a name in capitals with a line under it becomes a character speaking,
   and everything else is action. Enter leaves the blank line a screenplay wants.
4. There's no step four. It saves itself a second after you stop typing, and keeps backups.

When you want something else: **≡** at the top left opens the Infodrawer (your scenes, characters and files), **⋯** at the top
right has Focus mode, Export, Settings and Help, and a right-click (or a long-press) on nearly anything offers what can be done with it.

## The start page and your Shelf

The start page's **On Your Shelf** is a shelf of covers, side by side: your recent Binders (with a colored spine and rings),
loose screenplays (with brass brads) and loose notes. Scroll or swipe it sideways when it's full (the scrollbar runs along its top), or grab it with the mouse.
Once there are more than five, they stand spine-out, like a real shelf; point at a spine (or tap it) to see its cover. Besides Open Binder / Create
Binder, it offers:

- **New Screenplay**: a screenplay in `Documents/InText`, outside any Binder. It asks for the title page first, and names the file
  from the title and subtitle (see [Title pages](#title-pages))
- **Open Screenplay**: any file, opened right where it is. Fountain, `.md` and `.txt` open as they are; other formats get converted
  into a new `.fountain` in `Documents/InText`. If the file lives inside a Binder that's on your Shelf, it opens in that Binder instead.

Right-click (or long-press) any cover on the Shelf for its menu:
- **Open**, **Rename…** and **Duplicate** (a copy beside it, called "Name copy", then "Name copy 2"; never over anything). A
  renamed screenplay keeps its extension, and a name that's already taken is refused. What InText remembers about it (its place
  on the Shelf, the screenplay you used last, its label, folded scenes, character names, where its PDF goes, a loose
  screenplay's styling and backups) follows the new name.
- **Show in Finder** (File Explorer on Windows, the file manager on Linux), in the desktop app.
- What fits it: for a Binder, **Make a Bible…**, **Move to Bible**, **Copy to Bible** and **Select**; for a Bible, **Yeet
  Bible…**; for a loose screenplay, **Move or copy to Binder…**.
- **Remove from Shelf** takes it off the list only. Nothing on disk changes, and opening it again puts it back.
- **Move to Trash…** asks first, then sends the Binder or screenplay to the Trash (InText's Trash in the browser and on a
  server, where ⋯ › Restore from Trash… brings it back). It's never deleted. A Bible goes by **Delete Bible…** instead, which asks
  what becomes of its Binders. On a phone, a whole Binder can't go to the Trash from InText; use a file manager app.

If what you're renaming or trashing is open on the Writing Desk behind the start page, it's saved and closed first, so nothing
saves to its old place; it opens again from its cover. In the web app, a folder chosen on your computer can only be opened or
taken off the Shelf: the browser gives InText that one folder, not the folder it sits in.

The InText logo in the header (the wordmark, or the I/E on a phone) takes you back to the start page, with your Shelf of Binders and screenplays.

## Binders

When you launch it you get a start page asking for a **Binder**. A Binder is just a folder, like an Obsidian vault or a VS Code
workspace. Nothing magic, nothing proprietary:

    My Binder/
      Pilot.fountain                screenplays are ordinary .fountain files, in whatever folder structure you like
      Old Drafts/Pilot v1.fountain  older drafts, if you let InText tidy them (below)
      Notes/Ideas.md                notes: .md and .txt files, which open on the Writing Desk with Markdown styling, kept in Notes
      Characters/Maya.md            cards (Create Character Cards / Create Scene Cards)
      .binder/                      everything InText adds, kept off to the side, away from your screenplays and notes
        backups/                    timecoded copies while a file changes, every 30 minutes unless Settings › Saving says otherwise
          styles/                   each screenplay backup's fonts, text sizes and picture widths
          files/                    one copy of each picture and font file those backups use
        fonts/ + fonts.json         custom fonts installed for this Binder
        styles/                     which words/lines use which font and text size, one small file per screenplay or note
        images/ + images.json       pictures used in screenplays and notes, and how wide each one is shown
        dictionary.json             this Binder's spelling dictionary
        binder.json                 format version, what the Binder is for, its backup schedule
        binder.md                   a short note explaining what this folder is (written once, never overwritten)
        cards/                      the lists of Character Cards and Scene Cards that the card folders open

Delete `.binder` and you still have every screenplay and note, untouched. That's on purpose. Every file InText writes, what's in it,
what InText promises about it from 1.0 on, and how to get work back after a crash or a full disk are in
[docs/FILE-FORMAT.md](FILE-FORMAT.md).

### Setting one up

**Setting up a new Binder.** When InText creates a Binder it opens **Set Up** (with the Binder's name) with the usual choices already picked:
what it's for (**Feature**, **Series**, **Short** or **Undefined**; Feature picked), shown as a label beside its name under
On Your Shelf (a Binder that was never labeled shows **Undefined**, tinted a quiet red as a nudge; press any Binder's
label there to change it),
and the backup schedule (By Age, 30 days). **Use these settings** chooses them; **Later** leaves them unchosen, and
Binder Settings can choose them any time.

### The Binder tab

The Binder tab in the Infodrawer is a file manager: folders, new screenplay/note/folder, rename, duplicate, move (dragging
works too), delete. A rename or move never replaces another file, and a file's backups and styling go with it. A folder's
marker sits beside it: a small round dot while it's open, a short line while it's closed.

To rename the Binder itself, or its Bible, press the ⋯ beside its name (or right-click the name) and choose **Rename…**. Its folder is
renamed too, and what you have open stays open.

**The bottom of the Binder tab** (This Binder), four buttons, evenly spaced, from left to right:
- **Backups**: every backup of the Binder's screenplays and notes, one group per file (the open one first), newest
  first; a file's ten newest show, and **Show all** lists the rest. Choosing one opens that file in **Compare With a Backup**
  on that backup: what changed since, and **Restore this backup…**, which keeps what's there now as a backup first.
  **‹ All backups** goes back to the list.
- **Refresh**: reads the Binder's folder again and updates the tree, for files added, moved or removed outside InText (in
  Finder or Explorer, or by a sync service). Unsaved typing is saved first. (Reload, a shortcut you can set in Settings › Shortcuts, also reads the open document again from disk.)
- **Empty Trash** (red): the one thing in InText that deletes for good. It removes only what InText trashed from
  inside this Binder, and always asks first, saying how many items and that it can't be undone. (A Mac's Trash can't be
  emptied item by item by an app, so on a Mac it tells you to empty it from the Finder.)
- The **gear**, **Binder Settings**:
  - **What it's for:** Feature, Series, Short or Undefined.
  - **Offer to Move Older Drafts**: the Old Drafts offer (below), on unless you chose "Keep them here".
  - **Backup Schedule.** **By Age** keeps every backup from the last day, one a day for the last 30 days (or as many as you
    set), one a week before that, and each file's newest 10; **By Number** keeps each file's newest 50 (or as many as you
    set). Saving a schedule is your go-ahead: from then on, as the Binder opens, backups beyond it go to the Trash on their
    own, together as one folder ("Older backups …"), once there are a few to spare (30 by age; a tenth of your number, at
    least 5, by number). Until you choose one, the structure audit asks first. Keeping by number says how many hours of
    writing that covers at your backup interval (up to that much: opening a file also makes a backup).
  - The fonts installed in the Binder (remove one, or Install Fonts…), its pictures (with how many screenplays and notes use each;
    remove one), and what of it is in the Trash (with Restore… in the browser and on a server). Removing a font or picture
    moves its file to the Trash.

### Keeping it tidy

**Tidying as a Binder opens.** Notes (`.md`, `.markdown`, `.txt`) live in the Binder's **Notes** folder: + Note makes them
there, and the structure audit (below) offers to move any others into it, from the top or from other folders
(`Research/ideas.md` becomes `Notes/Research/ideas.md`, so your grouping stays). Cards stay in Characters and Scenes, and a
folder holding a code project (a `.git` folder) is left alone. Nothing is overwritten (a clash gets " 2"). If several screenplays sit at the top of the Binder, InText offers, once as it
opens, to keep the most recently changed one there and move the rest into **Old Drafts**: "Not now" asks next time, "Keep
them here" stops asking for that Binder (Binder Settings › "Offer to Move Older Drafts" turns it back on). It's never
offered in a Series Binder, where episodes sit side by side, and a new Untitled screenplay doesn't count as a newer draft.

**Structure audit.** Every time a Binder opens, InText also looks over how it's put together and, if it finds anything,
lists it in a panel, by group, fixing only what you leave checked:
- **Cards:** a list linking to a card that's gone, a card listed twice, a card no list has.
- **Leftovers:** backups and remembered folds of files no longer in the Binder, pictures listed but missing, pictures no
  screenplay or note uses, and, while no backup schedule has been chosen, backups to thin out (30 or more to spare by the usual
  schedule). They go to the Trash together, as one folder ("Older backups …"), so they come back in one step. Once you choose
  a schedule in **Binder Settings** (the gear at the bottom of the Binder tab), InText thins on it by itself and the audit
  stops asking.
- **Folders and names:** notes outside the Notes folder, empty folders, names Windows can't hold (`:` `?` `*` and so on), a sync service's conflict copy.
- **In the screenplays:** `[[image: …]]` for a picture that isn't there, a title page further down that needs the title
  page repair.
- **In the notes:** a picture that isn't there.

Some only need your eyes (a conflict copy, a missing picture) and have no checkbox; a conflict copy has **Compare…** beside it. Fixes rename or move; anything taken
away goes to the Trash. "Leave it" keeps the panel away until something new turns up.

### Moving or copying to another Binder

A screenplay or note that isn't in any Binder keeps its InText extras (backups, styling, pictures, fonts, dictionary) in a **central
`.binder`** in the app's configuration folder. **Move or copy to Binder…** (main menu, or a file's ⋯ menu in the Binder tab) puts a
screenplay or note into a Binder, or from one Binder into another. Choose **Move** or **Copy** at the top of the panel (it starts
on Move); its title, its words and every button follow the choice, so it's always clear which one happens:
- **Move**: the screenplay or note goes with its styling, pictures, picture sizes, the fonts its styling uses, and its backups.
  It copies first, and only sends the original to the Trash after the copy is safely written. A loose screenplay that lives
  outside InText's folders (on the Desktop, say) moves too, on the desktop app: InText makes a narrow exception for a file you
  opened in InText yourself, once its copy is in the Binder. If the original can't go to the Trash, InText says it was copied,
  and where the original still is.
- **Copy**: a copy goes with the same styling, pictures and fonts; the original stays where it is, with its backups, and stays open.

Neither ever overwrites a file with the same name; the new one becomes "Name 2". The capability file allows `$DOCUMENT/InText`
for this. **New Binder…** in the same panel makes the destination: choose or make a folder (as Create Binder does), answer Set
Up (what it's for, its backups), and the screenplay or note moves in, with the new Binder opened on it (or is copied in, and you
stay where you are).

## Writing

The **Writing Desk** is the page in the middle, where you write; the **Infodrawer** is the panel that slides out on the left
(≡ at the top left) with the Scenes, Characters and Binder tabs.

The Writing Desk is drawn as one printed page: 8.5 in wide, text starting 1.5 in from the left and ending 1.0 in from the right, exactly
like the PDF. What you see is what you'll hand to someone. It scales to fit the window, up to 150% of the 16px base. Below 754px wide
(phones, small tablets) the margins go away and the text uses the full width.

The page has visible edges, and the space around it is a shade darker (or your background picture), so your eyes stay on the text.

### Enter, Tab and first lines

Enter leaves a blank line between elements (a scene heading included, as Fountain expects), except where the next element
follows directly: after a character cue and a parenthetical, Enter makes a single line break, and so it does when it splits a
line in two or is pressed on an empty line. Shift+Enter is always a single line break. Because in a screenplay you basically always want
the blank line. Enter always starts a new line, even
while name suggestions are showing; Tab accepts a suggestion.

A parenthetical you leave open, `(quietly`, is closed for you when you leave the line. InText only does this on a line you were
just writing in, and not when a later line of the speech closes it. Undo takes it back.

A blank screenplay (a title page at most) offers its usual first lines on the line the caret is on: **INT.** and **EXT.**
start a scene heading, and **OVER BLACK** writes `OVER BLACK` and a blank line, with the caret on the line after for what's
heard before the first picture (the blank line keeps that from reading as dialogue; no colon, which at the top of a script would make it a title page field). ↑ and ↓ choose, Space or Tab
takes one, or click or tap it. Escape, or typing anything else, puts the list away; Escape keeps it away until the text changes.

I don't use it. I never have. I'd rather just *type* `INT. KITCHEN - NIGHT` and have the software figure out it's a scene heading,
which is the entire point of Fountain. But I know a lot of you grew up on Final Draft and your fingers go to Tab on their own, and who
am I to fight muscle memory at 11pm. So it's in there: **Tab / Shift+Tab** cycles a line between Scene Heading, Action, Character,
Parenthetical and Dialogue, by giving it that element's force flag (`.` `!` `@` and parentheses; Dialogue has none) in place of
the one it had. After Dialogue, Tab comes round to Scene Heading again (Shift+Tab goes the other way). A line that reads
INT./EXT. on its own skips Dialogue, where it would look the same as a scene heading. An empty line starts at Scene Heading and
steps over Action and Dialogue, which would leave nothing to see on an empty line.
(A character flag shows as a character once there's dialogue under it, as Fountain has it.) Use it, ignore it, it won't
judge you either way.

### Emphasis and force flags

**Emphasis**: Fountain's `**bold**`, `*italic*`, `***bold italic***` and `_underline_` are styled on the Writing Desk (the markers hide
except on the line you're editing) and printed in the PDF with Courier Prime Bold / Italic / Bold Italic and a drawn underline.
`\*` prints a literal asterisk.

**Show Force Flags** (Settings › View): the force flags (`.` `!` `@` `>` `~` `^` and the rest) normally hide on every line but
the one you're editing; with this on they stay on every line, in gray. Emphasis marks (`*`, `_`) still hide. Off unless you
turn it on, and kept on this device.

### Fonts, text sizes and text colors

Right-click a word, a selection or a line for **Change font…**, **Text size** (75% to 200%) and **Text color** (the same
eight colors as cards and scenes, or No color; in notes too, where it's the only one of the three). Text color is drawn in
each color's ink, the tone made to read on the page in either theme, and prints in the PDF only with **Print Text Colors** on
(Export to PDF, or Settings › Export for every PDF; off unless you turn it on, since scripts usually print in black). All three are saved in the Binder's
`.binder/styles` folder, not in the screenplay or note, so the file stays plain Fountain or Markdown and reads normally anywhere else.
Both print in the PDF: custom fonts are embedded (fitted to the Courier layout, so the format's margins and indents hold), and
text sizes print at their size. The first time you change a size, InText warns that the PDF's page count won't be standard; the
Infodrawer's page count, scene lengths and running time keep counting standard pages, and show the PDF's own page count beside them. Larger Text and Smaller Text can also be given
a shortcut in Settings… › Shortcuts.

### Scene numbers, and collapsing scenes

Settings… › Page › **Scene Numbers** puts each scene's number in the margins, as the PDF prints them. Point at a scene heading and a small ▾
appears beside it: click it to collapse the scene to its heading (click the ⋯ or the ▸ to open it again). Settings… › View also has
**Collapse All Scenes** and **Expand All Scenes**, for seeing the shape of the whole screenplay at once (on computers; phones and
tablets don't collapse scenes). Collapsed scenes stay collapsed
the next time you open the screenplay (on that device).

### Focus mode and full screen

- Focus mode is in the ⋯ menu (On or Off shows beside it), and can have a shortcut of its own in Settings › Shortcuts. It dims
  everything but the line you're writing. With a mouse or trackpad, it also keeps the line you're writing just below the middle of the window. It's the closest thing to
  a quiet room I could build.
- Full screen: Settings… › View › **Full Screen**, F11, or Ctrl+Cmd+F on macOS.

### Comments

The space around the page is where comments
go: Fountain notes (`[[like this]]`) in screenplays and HTML comments (`<!-- like this -->`) in notes show up as small cards
beside the page, level with their line, with a thin line running to the spot in the text. The comments disappear from the page
itself (a comment on a line of its own takes the line with it) and you edit them right in the cards (Enter or Escape when you're
done; empty a card to delete its comment). Right-click › **Add comment** makes a new one. The file still holds them as ordinary
Fountain notes or HTML comments, so other apps see them as usual. Narrow windows and Focus mode have no room for cards, so there
each comment is a small flag, in the color of whoever signed it (see Comment colors, under Profiles) or the accent color if
nobody did; click it to read or edit the comment.

Comments are signed with your initials: see [Profiles](#profiles).

## Title pages

**A new screenplay starts with its title page.** New Screenplay (+ Screenplay in the Binder tab, the start page, or ⌘N / Ctrl+N in the apps) asks for the title
page first: Title (required), Subtitle (Episode and Episode Title in a Series Binder), Credit, Author, Source, Contact, Copyright, Notes. Author starts as your default pen name
(Settings › Profile › Pen Names; your other pen names are offered as you click or type in the box), Credit and Contact as
they were for your last new screenplay, and Copyright fills itself in from Author ("© 2026 Paul Moore") until you type one
of your own. Under the fields: where the file goes and its name. The file is named "Title - Subtitle.fountain", with the
characters a file name can't have (`< > : " / \ | ? *`) taken out of the name only; the title page keeps them. Change the title
or subtitle later and the file follows, until you rename it yourself. The screenplays InText starts on its own (the first one
in an empty Binder, a new one when the last is moved to the Trash) start as Untitled and then offer the same panel; Cancel
keeps them Untitled. **+ Note** asks for the note's name, showing where it goes and the cleaned name as you type.
Stuck for a title? **Give me a dumb idea**, beside the Title box (in New Screenplay, and in the title page panel of a
screenplay with no title yet), puts two words picked at random from your spelling dictionaries there (English, any Global
Dictionary languages you've added, and your own word lists), and can be asked again until you type a title of your own.
English slurs and strong profanity are never picked; the other languages have no such list.

**New Screenplay** is ⌘N on a Mac and Ctrl+N on Windows, Linux and a keyboard plugged into Android, in the apps. The web app has
no key for it by default, since browsers keep that one for a new window; Settings › Shortcuts can give it one. (A key you've
already given to something else in Settings › Shortcuts stays yours: a new default never takes it.)

**The title page** is edited from the title box in the header. Click it and you get a panel with Title, Subtitle, Credit, Author,
Source, Contact, Copyright and Notes (plus any other fields the file already has). Empty fields are left out; multi-line values keep
Fountain's indented form. The title page is written back to the top of the file on every save, with `Draft date` set to today,
exactly where Fountain expects it. (A screenplay with no title page is left without one.) Keys can be in any capitals: `TITLE:`, `title:` and `Title:` are the same.

The title page sits on its own page above the script, laid out the way it prints. Click it to edit it. Settings… › Page › **Title Page**
hides it if you'd rather not scroll past it, and Focus mode hides it anyway.

**Episodes, in a Series Binder.** In a Binder labeled Series, each screenplay is an episode: the title page panel and New
Screenplay ask for its **Episode** number and **Episode Title** in place of a Subtitle. They're saved as `Episode: 102` and
`Episode Title: Pilot` on the title page, and print under the title the way TV scripts have them: "Pilot", then Episode 102 on
the line below (a number written another way, like `S1 E3`, prints as written). The header and the file name use the episode
title where a subtitle would go ("Night Owl - Pilot"). Changing the Binder's label from Series asks once about all its
screenplays: keep each episode title as the Subtitle, or remove it (the episode number goes either way). Changing it to Series
offers to make each Subtitle the episode title. Each screenplay is backed up before it's changed; Cancel leaves them as they are.

**Title pages that need a hand.** If a screenplay opens with a title page InText can't sort into the header (spaces before the
first line, `Tittle:` or `Email:`, "Written by" and a name typed under the title, blank lines in the middle, the script starting
with no blank line after it), a panel shows it as it is and as it would be, and asks before fixing it. A `Title:` on its own in
the script gets a ⚠ asking whether it's the title page; "No" and it stops asking. Notes above the title page get a ⚠ offering
to fold them away: they stay at the top of the file, folded to one line on the Writing Desk, and don't print. A whole title page
further down the script (a second episode, say) stays where it is, hidden behind a small marker; the PDF prints it as a
title page of its own, and Final Draft export moves it to the title page.

## Scenes and characters

### The Scenes tab

The Scenes tab lists every scene with its length in eighths of a page, as shooting schedules count them, and a strip of bars
above the list shows the pacing: one bar per scene, as tall as the scene is long. Click a scene to go there; drag one to move
it, text and all (Undo puts it back). `#` sections show with how long they run on screen. Under the list are the page count,
scene count, running time (about a page a minute) and how long this sitting has lasted.

#### Today

Under those numbers, **Today** counts the words you've written today, and about how many pages that is. Typing counts, and so
does accepting a suggestion. Deleting takes words away again, but never below zero, so cutting an old scene doesn't undo this
morning's work. Moving text comes out even, and pasting in something from elsewhere doesn't count. Notes aren't included.

Click it for a **target** in words or pages, shown as a thin line that fills as you write. Nothing happens when you reach it,
or don't. There are no streaks (I am not going to guilt you for having a life) and no history: the count is kept on this device only and starts over the next day.
Settings › View › **Today** hides it.

### Scene colors

**Scene colors**: right-click anywhere in a scene (or its row in the Infodrawer's Scenes tab, long-press on a phone) ›
**Scene color**: red, yellow, blue, green, orange, purple, gray or brown, or No color. The scene gets a bar beside it at the
page's edge, its row in the Scenes tab a bar in the same color, its bar in the pacing strip takes the color too, and so do its
sticky notes in the Characters tab (their fill and outline). Use it for
whatever helps (storylines, timelines, scenes that still need work); InText reads nothing into it. It's kept in the screenplay
as a note on the heading, `INT. DINER - NIGHT [[color: blue]]`, so it goes wherever the file goes and survives rewrites and
reordering; InText hides the note, other Fountain apps show it as a note, and PDF and Final Draft exports leave it out.
Find and replace (renaming a character called Grey, say) leaves scene colors alone, and Focus mode dims the bars with the text.

### The Characters tab

The Characters tab lists everyone who speaks, with the scenes they're in. The chip beside a name gives a character a role: Main,
Supporting, Guest or Extra. Whoever speaks most gets a **Lead** tag by itself. Roles are kept with the screenplay (in its
`.binder/styles` file, so they move with it), and Character Cards include them. In a Binder, click (or tap) a name to open that
character's Character Card beside the screenplay; a character without one yet gets a small menu offering **Create and open
Character Card** (a click never makes a card by itself). From the keyboard, Tab reaches each name and Enter opens its card.
Right-click a name for Find and replace: it opens with
that name, whole words only, and **Keep capitalization** on, so Replace all renames the character everywhere (ROY becomes DREW in
cues, Roy becomes Drew in action); if the character has a Character Card, InText offers to rename it too (the file, its title
and its link in the card list). Names spelled two ways can be merged into one character, and the merged spellings work the
same way. The **Keep capitalization** checkbox is in the Find and replace panel for any other search too.

Click the scene count beside a name for that character's **facts**: how many lines and words they say and their share of all the
dialogue, the scene they're first in, and who they share scenes with, scene by scene. A scene counts when they speak in it or
its action names them. For when you suspect your lead has fewer lines than the funny neighbor. (They do.) (The sticky notes under a name are only the scenes they speak in.) Merged names count as one person.
Click a scene number to go there, and the count again to close.

### Character Cards and Scene Cards

**Character Cards and Scene Cards** (every version, the Android app too): ⋯ beside the Binder's name (or right-click it) › Create Character
Cards… makes a note for each character of a screenplay in the Binder's `Characters` folder (`Maya.md`): the screenplay, the
first scene and the scenes they're in (`1ˢ, 4, 7ˢ`: a scene whose action names them counts, and ˢ marks the ones where
they speak), then four questions to answer whenever you like: Who are they? What do
they want? What's keeping them from getting it? What must they do to get what they want (or do they)? The grid shows each
card's questions with your answers. An open Character Card has a **More questions** button that adds nine more (how they see
themselves, the world, and how the world sees them; what they like and dislike; best friend, worst enemy, happy place,
biggest fear) without touching what you've written. A character's role (and Lead) shows beside their name on the grid, and
follows changes in the Characters tab. Create Scene Cards… does the same for each scene
in `Scenes` (`Night Shift Scn 12.md`; cards under another name are renamed when the Binder opens), with who speaks and the synopsis lines. "Only characters with proper names" leaves out
WAITRESS, OLD MAN and COP #2 (it asks the spelling dictionary, so check or uncheck anyone it gets wrong), and a card that's
already there is never written over.
Each run also keeps a list of the cards in the Binder's `.binder/cards` folder (`Pilot-charcards.md`, named after the Binder,
or `Night Shift-scncards.md`, after the screenplay; a list from an earlier version, still in Characters or Scenes, moves
there by itself): a Markdown list of
links with a `#cards` tag. InText opens any note with that tag as a grid of index cards (title, facts and the first lines of
each card; click one to open it; where the cards stand in one column, as on a phone, tapping a card's header folds it), and **Edit list** shows it as text, to reorder or remove cards. A new run adds the new cards
to the end and leaves your changes alone. A card whose note has gone (moved, renamed or removed outside the list) says
so on the grid; click it (or right-click › Remove from list) to take it off the list, which Undo puts back. On a wide
window the cards stand three across.
**Card color**: right-click a card in the grid (long-press on a phone) to give it a background color: red, yellow, blue,
green, orange, purple, gray or brown, as a pastel in the light theme and a dark shade in the dark one. It's only a color, not
a role, tag or category. It's kept on the card's line of the list (`<!-- color: blue -->`, which other Markdown apps don't
show), so it moves with the card when you reorder the list.
In the Binder tab, **Characters** and **Scenes** show as card folders, each with its own icon (a stack of cards, a person or
a film frame on the front). Click one (Enter, or a tap) to open its grid; Scenes with several screenplays' cards opens the
one you're working on, or asks. Click the dot beside it, or double-click it (or ⋯ › Show cards), to unfold the cards its list links to, in the list's
order, under it; anything else in the folder stays out of the way. If the list is missing (a sync app that skips hidden folders,
cards made in another app), opening the folder's grid makes it again from the notes in the folder; an empty folder offers to
make cards.
In a Bible, **This Bible** has both too, under **Cards**. **Characters** is one grid for all of it: the Bible's own cards, and the
cards of anyone who only has one in a Binder, marked with whose it is. New cards join it when you open it, and one you take off
its list stays off. **Scenes** opens a screenplay's Scene Cards, and asks which when there are several.

**A card beside the screenplay**: right-click (or long-press) a scene heading or a character's cue › **Open Scene Card** or
**Open Character Card** shows that card in a small panel floating over the page (drag it by its title, resize it from its
corner; on a phone it takes the bottom half of the screen). The screenplay stays editable underneath, and the card saves a
moment after you stop typing. Where there's no card yet, **Create and open** makes it the way Create Character Cards or
Create Scene Cards would (and adds it to the card list). **Open on Writing Desk** moves the card onto the Writing Desk; Escape or × closes it.

## Notes and outlines

**Notes**: `.md`, `.markdown` and `.txt` files open on the Writing Desk in a mode that only styles standard Markdown (headings,
emphasis, code, quotes, lists, links). The raw text is never changed. Like force flags in a screenplay, the Markdown symbols
(`#`, `>`, `**`, `_`, `` ` ``, a link's brackets and address) are hidden except on the line you're editing, where they show in
gray; a list's `-` shows as a bullet. Notes have no title page, force flags or PDF; the Infodrawer's
first tab becomes an outline of your headings. "Make a screenplay copy" (the file's ⋯ menu in the Binder tab) turns a note into a screenplay, for when
the 2am idea turns out to be good.

In notes, a `#word` with no space after the # is a **tag** (`# Word`, with the space, is a heading). Tags are tinted in the text,
listed with their counts at the bottom of the Outline tab, and searchable: click one in the Outline tab, or Ctrl/Cmd+click it in the
text, to find it in the note.

**Outlines.** New Note's **Start from** can make the note an outline of a story structure to fill in, the ones that fit
what the Binder is for, with a line under the choice saying what it's good for.
It's named after the structure and the open screenplay ("Night Shift - Story Circle") unless you type a name, and goes in
the Binder's Notes folder. Inside: a line saying where the structure comes from, then a heading for every beat with a
one-line prompt and a bullet to write in. The prompts are InText's own words; rename, merge or skip beats as you like.
Which structures are offered:
- **Feature:** Three-Act Structure, Freytag's Pyramid, Kishōtenketsu, the Fichtean Curve, the Hero's Journey (Vogler's
  screenwriting version, or Campbell's original), Dan Harmon's Story Circle, Dan Wells's Seven-Point Structure, and a Beat
  Sheet after the one in Blake Snyder's *Save the Cat!*.
- **Series:** Sitcom, One-Hour Drama, Pilot and Season Arc first, then the Story Circle and the Seven-Point Structure.
- **Short:** Short Film and Sketch first, then Three-Act Structure, Kishōtenketsu, the Fichtean Curve and the Story Circle.
- A Binder marked **Undefined**, or a loose screenplay, gets them all. (Sitcom, One-Hour Drama, Pilot, Season Arc, Short
  Film and Sketch are common industry shapes; Sketch follows improv's "game of the scene".)

## Pictures

**Pictures**: right-click in a screenplay or a note › **Insert picture here…**. In a screenplay a picture is one line, `[[image: name.png]]`, which is just an
ordinary Fountain note, so other apps politely ignore it. It's shown centered. The file is copied to `.binder/images` and its width
(Small / Medium / Large / Full width, in inches) goes in `.binder/images.json`. Right-click a picture to resize, replace or remove it.
As it's added, a picture is optimized for print (Settings › Saving › Optimize Pictures as They’re Added, on unless you turn it
off): brought down to 1800 px across (300 dots per inch at the widest a picture prints, Full width, 6 inches), photos saved as JPEG,
drawings, screenshots and pictures with transparency kept as PNG, a phone photo turned the right way up and its camera tags
(location included) left out. The original stays as it was, and if the result wouldn't be smaller, or it's an animated GIF,
the picture is copied as it is. A 15 MB photo typically ends up around 200 KB.
PDFs embed pictures centered (JPEG data as is; other formats converted to JPEG, at most 1800 px across), and Yeet Binders
carry them along.

In a **note** (cards included), a picture is an ordinary Markdown one on a line of its own, with the real path to the file:
`![Maya](../.binder/images/maya.png)`. Other Markdown apps can show it too. The words in the square brackets describe the picture
for screen readers; change them to whatever says it best. The line shows as written while the cursor is on it, and as the
picture otherwise. Move the note to another folder or Binder and the picture stays with it.

A note also shows a picture you keep yourself elsewhere in the Binder, by its path from the note (`![Map](maps/town.png)`).
InText never moves, resizes or cleans up those. A picture at a web address stays as text: opening a note never fetches anything
from the internet.

## Saving, backups and going back

**Autosave**: your changes are saved about a second after you stop typing. You will never again lose a scene because your laptop
decided to update itself. I've been there. Never again. A timecoded backup copy is kept too (Settings › Saving says how often).

**Running out of space**: a strip along the bottom of the window says so.

- **Yellow (!)** is a warning: less than 200 MB left where the Binder is, new backups can't be made, or a save failed but InText
  holds a safety copy of your text. The first two can be put away with the ✕, and running low stays quiet in Focus mode.
- **Red (✕)** means storage is full, or a save failed and your latest changes aren't safely kept. Free up some space, or press
  **Save a copy elsewhere…** and put one on another drive (on a phone, **Copy the text**, to paste somewhere else).

InText tries a failed save again every 15 seconds, and the strip goes when one works. A card open beside the screenplay is
looked after the same way. The file itself is never left half-written:
until a save works, it's still your last good one. Copying a Binder, or bringing one in, checks for room before it starts.
Chrome and Edge don't tell web apps how much room is really left, so there you're only told once something can't be saved.

You don't have to. Everything is saved about a second after you stop typing. Save (Ctrl/Cmd+S) just does it right
now. In a plain browser with no storage of its own, Save downloads a copy instead. A file in another format (FDX, Fade In,
Highland…) is opened as a new `.fountain` next to it, so the original is never written over.

### When a file changes somewhere else

A synced folder, a co-writer in a shared Binder, or InText on another device can change a file while you have it open. InText
looks when you come back to its window and every 15 seconds, and asks before saving over a change it finds.

- **You had nothing unsaved:** the new version loads, with a word saying so. The version you had goes to Backups first.
- **You had unsaved changes:** InText merges the two. It knows the version you both started from, so it can tell what each of you
  changed since. Changes in different places all go in, with a word saying so; **See** shows what came in. Your cursor stays
  where it was, and Undo takes back your own typing, not theirs.
- **You both changed the same place:** only that is asked about: **Mine**, **Theirs** or **Both**. "The same place" means the same
  paragraph, speech or title page field, or two new paragraphs in the same spot. If you change how Maya says a line while
  someone else changes the line, you're asked, because putting the two together would make a speech neither of you wrote.
  Cutting or moving a scene the other person changed asks too.
- **Cancel,** and your changes stay unsaved on the Writing Desk; it asks again at the next save. **Choose a whole version…** keeps
  yours, takes theirs, or keeps both, with yours saved as "… (my version …)" beside it.

Both versions go to Backups before a merge. When two people write at once, with nothing to ask about, that's at most every five
minutes for each file, or Backups would fill up in an afternoon.

Notes and cards merge the same way (in a note, each list item counts by itself). So do fonts, text sizes, text colors, character
roles and picture widths; where you both styled the same words differently, yours stays. Writing done offline, or left unsaved in
a crash, is merged too when you restore it. If the file has text above its title page, InText doesn't merge it, and asks for a
whole version.

This isn't live co-writing. InText merges when it saves and finds a change; it doesn't show someone else's typing as it happens.

**Conflict copies.** When two devices save at once, Dropbox, Syncthing, Nextcloud and others keep both, one under a longer name
("Pilot (Pat's conflicted copy …)"). The Binder tab marks it with a yellow **!** and the Binder check lists it. Click the **!**, press
**Compare…** in the check, or choose **Compare with the original…** in its ⋯ menu to see the two together. Then:

- **Merge…** puts the two together. InText looks in Backups for the version both came from. If there isn't one, it keeps whatever
  is in only one of them, and asks where they differ. You see the result before anything is saved.
- **Use the copy…** gives the original the copy's text.
- **Move the copy to the Trash…** keeps the original as it is.

Merge and Use the copy put what the original said in Backups, and the copy in the Trash. It works for the copies Keep both makes,
too. The original has to be beside the copy, under its old name.

### Compare with a backup

**Compare with a backup…** (in the menu, or a backup chosen from **Backups** at the bottom of the Binder tab) shows what changed between the screenplay or note and any of its backups: removed lines
in red, added lines in green, the changed words marked inside a line, and unchanged stretches folded away. It finds the real
changes however much was rewritten in between. Restore this backup puts
that version back, after saving what's there now as a backup of its own. A screenplay's backups also keep how it looked: its
fonts, text sizes and picture widths, with a copy of each picture and installed font it used (stored once however many backups
share it). Restoring brings those back too, putting a picture or font removed from the Binder since back in place. (Picture
widths belong to the Binder, so another screenplay showing the same picture follows. Backups made by early versions of InText have
only their text; restoring one keeps the fonts and sizes you have now.)

## Opening other formats

InText opens Fountain, Final Draft (`.fdx`), Fade In, Highland, Celtx (the desktop app's `.celtx`), Trelby (`.trelby`),
Word (`.docx`), PDF, and screenplays saved as text with spaces for the layout (Celtx's Export to Text, and other apps' text
exports). It goes by what's inside a file, not its name. For a Word file:
- made from a screenwriting template, the paragraph styles ("Scene Heading", "Character", "Dialogue" …) say what each line is;
- typed with indents, how far in each line sits does (character names furthest, then parentheticals, then dialogue);
- typed flat, what each line looks like does: `INT.`/`EXT.` starts a scene, a short line in capitals followed by a line of
  text is a character, and so on.

A short first page ending in a page break becomes the title page. Bold, italic and underline come along. An old Word `.doc`
isn't read: save it as `.docx` first. From the current online Celtx, export Fountain or Final Draft and open that.

A **PDF** is read from where its text sits on the page, measured from the file's own left margin, so US Letter and A4 both
work. Character names sit about two inches in, parentheticals an inch and a half, dialogue an inch, transitions far right.
A first page with no scene on it becomes the title page. Scene numbers, bold and italic, dual dialogue and line breaks you
typed come back. Page numbers, (MORE) and CONTINUED go, and a speech split across a page is one speech again. (CONT'D) goes
too where an app adds it by itself (the same character again in the same scene); InText's own (CONT'D) option puts it back
when you export. What a PDF can't say:
- a scene heading that doesn't start with INT., EXT. and the like ("MONTAGE") comes back as action;
- a paragraph an app split across a page at the end of a sentence comes back as two;
- a scan (a picture of the pages) has no text to read.

InText reads PDFs from screenwriting apps, word processors and browsers itself, offline, with nothing downloaded. For the rest,
such as a PDF locked with a password (even an empty one), turn on **Settings › Saving › Open PDFs with PDF.js**. The first time
you then open a PDF, InText downloads Mozilla's PDF.js (about 2 MB) from jsDelivr and keeps it for next time. Your PDF never
leaves the device. PDF.js runs only if it's exactly the version InText was built for: each file's SHA-256 checksum is built into
InText, and a download that doesn't match is thrown away, never run. If PDF.js can't be downloaded, InText's own reader opens what
it can. A PDF with a password asks for it; the password is used to read the file and isn't kept.

A **text file** laid out with spaces (character names pushed in, maybe dialogue too, page numbers on lines of their own) opens
as a screenplay, with wrapped lines joined again. Any other `.txt` opens as a note, as before.

## Exporting

Everything is under ⋯ › Export…. Each starts from the choices in Settings › Export; a change in the export panel is for that file only.

### PDF

**The PDF is set in Courier Prime**, the same font as the Writing Desk. It's built into the app (in all four styles) and embedded in
every PDF, so a script prints exactly as it looks and reads the same on any computer. Courier Prime has Courier's measurements,
so pages break where they would in standard Courier.

**Watermark** (Export to PDF): your text (CONFIDENTIAL, a reader's name) repeated across every page at 50°, on top of the
script, at 10-15% opacity: faint enough to read through, impossible to crop out. The preview shows it as it will print.

PDF readers show the script's scenes as **bookmarks** in their sidebar, each going to its page, with their numbers when scene
numbers are printed. `#` sections aren't listed: they're your own structure, and never print.

### Final Draft, Word and text

⋯ › Export… › Export to Final Draft (FDX) writes the screenplay as a `.fdx` file for Final Draft, Fade In, Highland, WriterDuet and
the other apps that read it: every screenplay element, scene numbers, dual dialogue, page breaks, bold / italic / underline and the
title page. Sections, synopses, comments, boneyard text, pictures, custom fonts and text sizes stay behind, since Final Draft has
nowhere to put them. On a phone or tablet the file is saved next to the screenplay (`Name.fdx`, or `Name 2.fdx` if that exists).

⋯ › Export… › **Export to Word (.docx)** writes a Word document for the people who read and mark up scripts in Word. Every
element has a paragraph style named for it (Scene Heading, Action, Character, Parenthetical, Dialogue, Transition, Centered,
Lyrics), on the standard page: US Letter, Courier New 12, the PDF's margins and indents, the title page on a page of its own and
page numbers from the second page. Bold, italic, underline, dual dialogue (side by side, in a borderless table), pictures,
(CONT'D) and scene numbers (in both margins) come along, and text colors with Print text colors. Because the styles are named,
the file opens back into InText as the same screenplay. Word lays out its own pages, so they may break a little differently from
the PDF's, and there's no (MORE) at the foot of a page; character names and parentheticals are kept with the dialogue under them.

⋯ › Export… › **Export as Text** writes plain text laid out like the pages, for an email or a text editor: the PDF's own
layout, with character names 22 spaces in, parentheticals 16, dialogue 10 (6 more of each with scene numbers, which sit in
the margin) and transitions flush right, the title page, page
numbers, (MORE), scene numbers and dual dialogue where the PDF has them. Pages are separated by form feeds, the character printers
start a new page at. Bold, italic, colors and pictures can't be written as plain text. It opens back into InText as a screenplay.

### Sides, and a Carbon Copy

⋯ › Export… › **Sides** makes a PDF of only the scenes you tick, for an audition, a table read or a day's shoot. Each scene keeps
the number it has in the whole script (Include scene numbers is on to start), the scene the cursor is in is ticked to start, and
everything else the PDF offers (a watermark with an actor's name, say) is there too. Each scene can start a new page, and the
title page can go in front. It's saved as `Name - Sides.pdf`.

⋯ › Export… › Carbon Copy saves a one-off copy anywhere you like, named `Name date time`. The web app keeps Binders in the
browser's own storage (or on an InText server); in a browser without that storage, there are no Binders: one screenplay lives
in the browser and the start page is skipped.

## Bibles: Binders that belong together

A **Bible** holds several Binders, such as the seasons of a show or the films of a franchise. On the Shelf it's one stack of
covers; open it and the Binder tab's **This Bible** view lists its Binders, its **Cards** (the
whole Bible's Characters grid, and its Scenes) and its **Bible Notes**, notes that belong to the whole Bible rather than one Binder. A breadcrumb at the top of the Binder tab ("Night Owl › Season 2") says where you are; click the
Bible's name for the Bible view.

- **Making one.** Right-click (or long-press) a Binder on the Shelf for **Make a Bible…**, or **Select** to pick several (Shift-click
  picks too), then **Make a Bible…** under the Shelf. The ⋯ beside a Binder in the Binder tab has Make a Bible… as well. Name it (the
  screenplay's title is suggested), check its Binders, and choose what it is. It becomes a folder beside the first Binder, with the
  Binders moved inside. A Binder on another drive is copied in, checked file by file, and only then is the original sent to the
  Trash. In the web app, a folder chosen on your computer can't be moved, so it can't join a Bible.
- **What It Is** (Bible Settings, at the bottom of the Bible view): a **Series** (each Binder a season, numbered in its Binder
  Settings, each screenplay an episode), a **Franchise** (each Binder a film), or **Mixed** (Binders of every kind, each with its own
  label; a Series Binder is called a **Season** there, and its Binder Settings has the season's number). A Binder's own label is only set aside in a Series or a Franchise, and comes back when the Bible is Mixed again. A Series
  also chooses how new episodes are numbered: Season 2's as 201, 202…, or counting on through the whole show. A Series Bible
  becoming anything else asks once about its screenplays' episode titles, like a Series Binder does.
- **Getting around.** The ▾ beside the breadcrumb switches to another Binder in the Bible. In the Characters tab, **This Season /
  Whole Show** (This Binder / Whole Bible outside a Series) lists every character in every Binder, with how many speeches they
  have in each; a name opens their Bible card, and a Binder's count opens that Binder.
- **Adding a Binder to a Bible.** A Binder's right-click menu on the Shelf (or its ⋯ in the Binder tab) has **Move to Bible** and
  **Copy to Bible**. Joining a Bible, or making one, offers to move the Binder's character cards and spelling words up into the
  Bible, shared by all its Binders: cards for the same character merge, each under its own heading, and the Binder keeps a short
  card per character linking up.
- **Taking a Binder out.** Right-click a Binder in the Bible view (or use the ⋯ beside it in the Binder tab) for **Take out of
  Bible**: it moves back beside the Bible, a Binder on its own again. First it offers copies of what it uses from the Bible (its
  characters' Bible cards, the Bible's spelling words, the Bible pictures its screenplays and notes show), so it works the same on its own.
- **Sharing a whole Bible.** **Yeet Bible…** (Bible Settings, or right-click its stack on the Shelf) saves every Binder, note,
  card and picture in one `.yeetbible` file; opening one makes a new Bible from it, in a folder you choose. Backups stay home.
- **Backups and health.** Bible notes are backed up as you write, and a Bible card before its first change each time it's open,
  in the Bible's own backups, kept on the longest schedule among its Binders. The structure audit also looks at the Bible: a
  character with a full card both in a Binder and in the Bible (fixed by moving it up), two seasons with the same number, and
  links in Bible notes that lead nowhere.
- **Deleting a Bible** (Bible Settings, or right-click its stack on the Shelf): **Keep its Binders** moves them back out first, each on
  its own again, and sends just the Bible and its Bible Notes to the Trash; **Delete its Binders too** sends everything, after a
  second question that names every Binder. Nothing is deleted for good. (On a phone, delete a Bible in a file manager app.)
- **On disk** it's a plain folder: `.bible` (what it is), `Bible Notes`, and the Binders, each unchanged inside
  ([docs/FILE-FORMAT.md](FILE-FORMAT.md)).

What a Bible's Binders share (Bible Settings):
- **Spelling words.** A word added to the dictionary in one of its Binders counts in all of them (it's kept in the Bible).
- **Title Page.** The show's Title, Credit, Contact and Copyright, filled in by New Screenplay in any of its Binders. In a Series,
  New Screenplay also suggests the next Episode number: Season 2's next one (201, 202…), or the next through the whole show.
- **Color Key.** What each of the eight colors means in this Bible, shown wherever you pick a color ("Red — Maya's storyline").
- **Character cards.** A character can have a card in the Bible (its `Characters` folder) for what lasts about them, while each
  Binder's own card is that season's part. A character's card opens on this season's part, with **Bible Card** one tap away in the
  card's title bar (and **This Season** back); a Bible card says how many seasons share it. A character without a Bible card gets
  **Promote to Bible…** there instead: the card's text moves up to the Bible card (under its own heading, if the Bible already has
  one), and the Binder keeps a short card for this season that links to it. A backup of the Binder's card is kept first.
- **Pictures.** In a Bible, right-click › **Insert picture here** offers a file (kept in this Binder, or **kept in the Bible**, for
  all its Binders) and the Bible's pictures. A screenplay or note finds a picture in its Binder first, then in the Bible. A Bible
  Note's or Bible card's own pictures are always kept in the Bible, and promoting a card takes its pictures up with it.
- **Export.** A watermark and Print Text Colors for every PDF from the Bible's Binders (Bible Settings › Export), in place of what
  Settings › Export says.

## Sharing with other InText people

**Yeet Binder** (⋯ › Export… › Yeet Binder) is a single `.yeetbin` file, which is really just a zip. It carries one screenplay
with everything InText adds to it (its older name was InText Pack, `.intextpack`; those still open):

    Sunset Nights.fountain   the screenplay exactly as it is on disk: any app (or anyone who unzips it) still gets a plain Fountain file
    intext.json              fonts used (by source), the styled ranges (fonts and text sizes), the pictures' widths, the Binder dictionary words
    images/                  the pictures the screenplay shows (they always travel with it)
    fonts/                   font files, only if you check "Include font files installed from files"

- Fonts travel as **references**: a Fontsource id or a Google Fonts family. The other person's InText downloads them from the
  publisher, so nobody has to email font files around. Fonts you installed by hand show up as unavailable unless you chose to include
  them.
- Opening a Yeet Binder (Open…) adds it to the Binder as a **new** screenplay next to the one you have open. Nothing is ever replaced. Styling
  attaches by font name, so if a font couldn't be fetched (you're offline), it just shows up once it's installed. Pictures come
  into the Binder's pictures, reusing one that's already there byte for byte, and never replacing a different one with the
  same name. The sender's dictionary words are offered to you, never slipped in.

**Shared Binders** (a Binder inside Dropbox, iCloud Drive, Syncthing, a network drive...) just work, because a Binder is only files.
No accounts, no servers, no "collaboration seats":

- If a screenplay or note changes on disk while you have unsaved edits, InText merges the two and asks only about what you both
  changed (see above). With nothing unsaved, it quietly reloads and lets you know.
- If the open screenplay or note is deleted, renamed or moved on disk (someone else, the Finder, a sync service), InText never
  writes it back on its own: it asks whether to save it again where it was, or close it (its text is kept in Backups first).
- That check runs when the window gets focus back, and every 15 seconds.
- The Binder dictionary is merged on save, so two people adding words don't wipe each other out. Your own dictionary, recent
  Binders, theme, accent color and the rest of Settings are per user and live outside the Binder.
- Backups are timecoded files in `.binder/backups`, so two people's backups never overwrite each other.

## Settings

**Settings** (⋯ › Settings…, or Settings… on the start page, under the Shelf) is one panel with nine tabs: **Theme** (theme, accent color, the Colors switches, background picture, location for Daylight), **Page**
(fonts, title page, scene numbers), **View** (Show Force Flags, Today, full screen, collapse/expand), **Shortcuts** (every shortcut,
each one changeable), **Saving** (how often a backup copy is kept: every 5, 10, 15, 30, 45 minutes or an hour; 30 unless
you choose; your writing itself is always saved a second after you stop typing; Optimize Pictures as They’re Added, on
unless you turn it off; and Open PDFs with PDF.js, off unless you turn it on), **Spelling** (checking on or off, and three
tabs: **Your Dictionary**, which counts in every Binder; **This Binder’s Dictionary**; and the **Global Dictionary**, for other languages), **Export** (what every PDF, and Word, text and Sides export, starts with: CONT'D, scene numbers, breaking lines across pages,
printing text colors, a watermark; Export to PDF can change them for one PDF), **Profile** (who's writing: your name and initials, pen names, comment
colors, and the profiles on this device; see [Profiles](#profiles)) and **Updates** (the installed app: the update schedule, Update Manually,
Scan for Updates or Automatic Updates; a skipped version or one you went back to; Check for Updates…; on Android, handing
updates to Obtainium, see [ANDROID.md](../ANDROID.md)). Settings that belong to one Binder are in Binder Settings (the gear at the bottom of the
Binder tab). Help (⋯ ›
Help…, or F1) explains how InText works, and has Report a problem and the full guide.

### Shortcuts and getting around

If a shortcut isn't where your fingers want it: **⋯ › Settings… › Shortcuts** lists every one of them (save,
open, undo, redo, find, full screen, Focus mode, element cycling, Enter and Shift+Enter, Back, Forward, Reload and the rest) and
lets you change or clear any of them. Click one, press the keys, done. If two actions end up on the same keys, both are marked in
red until you change one. Redo is Ctrl+Shift+Z (⇧⌘Z on a Mac), not Ctrl+Y.

**Getting around** (desktop and web): **Alt+←** goes back to the screen you had before (a screenplay, a note, a card grid,
the start page), **Alt+→** forward again, as in a browser (on a Mac, **⌘[** and **⌘]**, so Option+←/→ still move by word).
Jumping to a scene from the Infodrawer is a step too, so Back returns to the spot you jumped from. On Android, the phone's
Back button does the same, after first closing whatever menu or panel is open; in the web app, so does the browser's Back
button (it leaves InText only when there's nothing left to go back to). Each screenplay and note opens where you left it:
the cursor and the part you were looking at, remembered on this device.
In a screenplay, **Alt+↑** collapses every scene to its heading and **Alt+↓** expands them all again (in notes, which have no
scenes, they still move a line up or down). In a text box (Find, the title page, a comment) the keys do what they normally do
there. **Reload** (read the document you're on again from disk, and rescan the Binder's files; if nothing changed, nothing is
replaced, so undo and the cursor stay) and **On Your Shelf** (opens it in the Infodrawer) once had Alt+↑ and Alt+↓; they
have no keys now unless you give them some. Everything here can be changed in Settings › Shortcuts, which marks two actions
given the same keys. (In notes, Tab and Shift+Tab indent and outdent, so ⌘[ and ⌘] are only Back and Forward.)

**One panel at a time.** Panels and questions that come up on their own (a title page to fix, the Old Drafts offer, an
update) wait their turn and open one after another, never on top of what you're reading; one you open from inside a panel
still opens over it.

### Spelling

Your dictionary lives in the app's configuration folder (one per user) and counts in every Binder; each Binder's dictionary
lives in `.binder/dictionary.json`. Settings… › Spelling has each in a tab of its own (add or remove words there) and turns
checking on or off.

**Other languages** (Settings › Spelling › **Global Dictionary**): the list comes from
[wooorm/dictionaries](https://github.com/wooorm/dictionaries), the open-source collection of Hunspell dictionaries InText's
English comes from (about 90 languages and regional variants). Find one and press **Get**: its two files are downloaded from
npm through jsDelivr and kept in the app's configuration folder (`dictionaries/`), on this device. A word is spelled right if
English or any language you've turned on knows it, and suggestions come from all of them, so a line of French or Spanish in a
screenplay isn't covered in underlines. Each language can be turned off, or removed (it asks, and its files go to the Trash).
Each dictionary keeps its own license, shown beside it (many are GPL, LGPL or MPL): InText doesn't ship them, it fetches the
one you ask for. Words with accents (café, niño) are checked whole.
Each language loads and checks words in a background worker of its own (`src/spellworker.js`), so even a huge one never holds
up typing: while Polish (one of the big ones) loaded, the page's longest pause was 43 ms. Until a language is ready, its words
are underlined as they would be without it, and the list says it's loading; turning one off ends its worker and gives its
memory back. Some dictionaries are still heavy for the spellchecker InText uses (nspell): every language in the collection
was loaded on a modest 2-core computer to find out (English: 0.1 s, 12 MB). The large ones (French, Polish, Czech,
Ukrainian, Russian and a dozen more: 1.5 to 8 seconds and 100 to 360 MB each time InText starts) have a note under them
saying so; Korean loads quickly but checks each word slowly. The very large ones, which didn't finish loading in 45 seconds
(Italian, Portuguese, Catalan, Hungarian, Hebrew, Latin and others, 18 in all), have a stronger note and ask before
downloading: they use a lot of memory and may never finish loading.

### Profiles

A profile is who's writing, with their settings. ⋯ › Settings… › **Profile** has its **Name** and **Initials** (which sign
your comments), your pen names, the colors of the people who sign comments, and the list of profiles on this device; the start page says **Writing as …** (click it to switch). A device can hold several: a shared
computer, or a pen name.

- **Pen Names** are the names you put on the Author line of title pages; mark one **Default**. The list is edited in place:
  type over a name, × removes one, **Add Pen Name** adds one. The default fills New Screenplay's Author, and so its Copyright; your other pen names are offered under the Author
  box as you click or type in it (↑ ↓ and Enter, or click or tap), in New Screenplay and in the title page panel in the header.
  In the title page panel, a copyright line that still names the old author follows the new one, keeping its year; a
  screenplay with no copyright line doesn't get one. Type a name that isn't one of your pen names and **Add "…" to my pen
  names** appears under the box: checked, the name joins the list (not as the default) when you create the screenplay, or when
  the title page panel closes. The Author New Screenplay used to remember became your first pen name.
- **Co-authors.** The **+** beside Author adds a co-author line under it. Each co-author line has its own **&** or **and**
  (the word written before that name), a **+** for another line below it and a **×** to remove it. The title page's Author line
  then names everyone: `Author: Paul Moore & Jane Roe and Kit Marlowe` (in WGA credits, & means a writing team and "and"
  writers who worked separately). Copyright follows the whole line. The title page panel in the header splits an Author line
  like that back into lines, so it can be changed there. Since every name has a box of its own, a name with "and" or & in it
  stays one name: InText remembers the list for that screenplay (in its `.binder` styles file) for as long as the file's Author
  line still matches, and company names (Productions, Pictures, Inc., & Sons …) are kept whole even without it. Co-authors are
  never offered as pen names. A new line starts with the & or "and" you chose last.
- **Signed comments.** The initials of your Writing As name (Settings › Profile) sign the comments you add, whatever your pen names, `[[PM: like this]]`, so co-writers in a shared Binder can
  see whose note is whose. Right-click › Add comment, Ctrl+Alt+M (⌘⌥M on a Mac, changeable in Settings › Shortcuts), or type
  `[[` in a screenplay: each opens the comment's card with "Comment" selected to type over. In notes the comment is
  `<!-- PM: like this -->`. The initials start from your name (Paul Moore, PM) and can be anything up to six letters,
  digits, dots or hyphens. With no initials, comments aren't signed. A card left with only its signature is removed like an
  empty one, and `image: …` typed into a new card makes a picture line, which isn't signed.
- **Comment colors.** Each person who signs comments gets a color from their initials: their cards, the lines to the text and
  the flags are in it, the same in every screenplay and on every device, so in a shared Binder you can tell whose notes are whose
  at a glance. Unsigned comments stay plain. **Comment Colors** (Settings › Profile) lists you and everyone who signs a comment
  in the open screenplay; choose a different color for anyone, or Auto. Your choices are kept on this device.
- **What a profile carries:** the theme, accent color and background picture (with its blur); the title page, scene numbers,
  force flags, Show Colors and Color-Blind Mode switches; export and picture options; keyboard shortcuts; spelling on or off; how often backups are made;
  the words in Your Dictionary; your pen names; and the Credit and Contact New Screenplay fills in. Not carried: things that belong to
  the device or to what's open (the Shelf, recent files, window and panel positions, updates, Location, folds), and anything
  kept in a Binder, which travels with the Binder.
- **Switching** saves the current profile's settings, puts the other profile's in their place, and reloads InText, back
  where you were.
- **New Profile…** asks for a name and starts with the settings in use now, with no title page details of its own yet.
- **Export…** saves a profile as one `.intextprofile` file; **Import Profile…** on another device adds it (or replaces the
  profile it came from, if that's already there, when you choose to) and offers to switch to it. No account and no server:
  the file goes however you like (email, a USB stick, a synced folder).
- **Delete…** is for a profile not in use. It asks first, then moves the profile's file to the Trash, from where Import
  Profile can bring it back.

Profiles live in the app's configuration folder, `profiles/<id>.intextprofile`, one file each (the format is in
[docs/FILE-FORMAT.md](FILE-FORMAT.md)).

### Background picture

⋯ › Settings… › Theme › **Background** puts a picture behind the page, in place of the plain backdrop around it (the page itself stays
paper-colored, so the words always sit on the page). **Find a CC0 Picture…** searches [Openverse](https://openverse.org), an open
search engine for openly licensed pictures, for wide pictures whose owners marked them CC0 (no rights reserved, so any use is
fine, credit or not); **Upload a Picture…** uses one of your own (PNG, JPEG, GIF or WebP; your file isn't touched). Either way InText
keeps a screen-sized JPEG copy on this device, in the app's configuration folder (`backgrounds/`), and Settings shows where it came
from under the preview. It belongs to your profile, so it goes along when you export one (see Profiles). A new picture replaces that copy; **No Picture** goes back to the plain backdrop. **Blur** (Off to 40 px) softens the
picture, so a busy photo can sit quietly behind the words. Openverse is asked without an account (the same way openverse.org asks),
only for CC0 pictures, and the previews and the picture both come through Openverse's own image service, so `api.openverse.org`
is the only address InText talks to for it. On a phone the page fills the screen, so a background shows mostly in landscape and
on tablets.

### Location

The Daylight theme turns dark at sunset and light at sunrise, so it needs to know roughly where you are. ⋯ › Settings… › Theme › Location offers three
ways: **Time Zone** (the default: a typical spot in your time zone, worked out on your computer, nothing asked or sent), **Automatic**
(your system's location service, after asking your permission) and **Manual** (type your city, state or province, and country;
InText looks it up once with the free Open-Meteo place search, sending only the city's name). Whatever you choose stays on your
computer, rounded to about 10 km.

### Colors and accessibility

**Colors.** Settings › Theme › **Colors** has two switches:
- **Color-Blind Mode** gives each of the eight colors a symbol of its own (● ▲ ■ ◆ ★ ▼ ○ ✚), shown wherever a color marks
  something: beside a scene's bar, on its row in the Scenes tab and its sticky notes in the Characters tab, on cards, on signed
  comments, and in the color menus and Settings. It also moves the colors to a palette built from Okabe and Ito's, the one
  designed for color blindness, tuned for InText by simulating protanopia, deuteranopia and tritanopia: the closest pair of
  colors in bars, outlines and text went from almost indistinguishable to clearly apart, while staying 4.5:1 or better on the
  page. Card colors can only differ so much as pale tints, which is why the symbols are there. (Text colors keep the palette,
  but have no symbol.)
- **Show Colors** off sets aside every color you've given cards, scenes, comment signers and text, leaving only the accent
  color. Nothing is forgotten: switch it back on and they're all there. Color menus say colors are off while they are.

Both belong to your profile. Everything works from the keyboard: ⋯ and the right-click menu (the Menu key or Shift+F10 opens it at the caret) move with the arrow
keys, dialogs keep the focus inside until they close and then hand it back, and so do the start page and the open Infodrawer
(Tab goes round them, never to the screenplay behind). Every scene, character and file in the Infodrawer can be reached with
Tab and opened with Enter (←/→ switch the Infodrawer's tabs). On a touch screen, a dialog only puts the caret in a text box
(bringing up the keyboard) when typing is what it's for. Screen readers get names for every button, real tabs and
menus, and messages read out as they appear. The light theme's text colors meet WCAG AA contrast, and "Reduce motion" in your
system settings turns off InText's animations.

### Updates

On the desktop (Android is in [ANDROID.md](../ANDROID.md), and the web app updates itself), Settings › Updates › **Update Schedule**
has three choices:
- **Update Manually**: InText never looks by itself. **Check for Updates…** (in the same tab) is the only way.
- **Scan for Updates** (the default): about 8 seconds after launch, and once a day, InText checks for the latest published
  release. If there's a newer version, it *asks*. "Install and restart" saves your work, downloads, verifies, installs and
  restarts. "Later" skips that version: you're asked again when the next one comes out (Settings › Updates can offer the
  skipped one again; Check for Updates… always lists it). Android's "Not now" works the same way.
- **Automatic Updates**: it checks just as often, and once you've been away (no typing, clicking or scrolling) for 30 minutes
  it downloads the new version and installs it: your work is saved first, and InText reopens where you were and says it was
  updated. Choosing this is your permission to update without asking; choosing either of the others takes it back, and an update
  that was waiting is then not installed. (On Android, which never lets an app install itself, it downloads the new version
  after 30 idle minutes and Android asks you to install it.)

**Early Versions** (off unless you turn it on, on this device) also offers versions still being tried out, marked "early version".
They may have problems, so keep your backups on. When one turns out fine, everyone gets that same version. Turn it off and InText
stays on the version it has until a newer one is out for everyone, or go back with Check for Updates….

If you go back to an earlier version with Check for Updates…, InText stays on it: neither schedule updates it by itself until
you choose a version again or press **Update It Again** in Settings › Updates. Every update is verified against InText's signing
key before it's installed, whichever schedule you choose. An automatic update waits while any panel is open, and a computer
waking from sleep counts as you coming back.

## When something is wrong

### What InText checks and repairs by itself

- `src/boot.js` is the only script the page loads at first. It draws the start page and your Shelf right away, then loads the rest
  of the app (`main.js`) in the background. If you click a start page button before that's done, it shows "Starting…" and runs the moment
  the app is ready. No staring at a spinner.
- Every launch, InText also quietly looks through your home folder (and iCloud Drive on macOS) for Binders and adds them to "On Your
  Shelf". It skips hidden folders, system and app data (Library, AppData), media folders and build output, doesn't follow symbolic
  links, and gives up after 12 levels, 250,000 folders or 20 seconds (`find_binders` in `src-tauri/src/lib.rs`). Binders it finds are
  added to the app's file access, which is remembered.
- **Safety limits** (`src/limits.js`): sizes no real writing comes near, so reaching one means a mistake, caught before
  anything is read into memory. A screenplay or note over 20 MB (about 19,000 pages; a two-hour feature is about 125 KB), a
  picture or font over 50 MB, or any other file opened over 100 MB is refused with a plain message, and so is a zipped file (a
  Yeet Binder or Yeet Bible, or a Highland, Fade In or Celtx file) that would unpack to more than 400 MB or 20,000 files,
  checked before anything in it is unpacked. A folder with more than
  20,000 screenplays and notes or 5,000 folders (a home folder or a whole drive) stops and asks whether it's the folder you
  meant; "Open what was found" opens it anyway. Folders such as `node_modules`, full of text files that are never writing,
  aren't looked into.
- Every launch, the Shelf is also checked: a Binder whose `.binder` folder is gone, or a loose screenplay that no longer exists, is
  dropped from "On Your Shelf". Anything it can't check (say, access to that folder was revoked) is left alone.
- The Infodrawer's Binder tab has its own **On Your Shelf** view (every Binder, each opening in place, with a Bible as one row and its Binders inside), ending in **Create Binder…**,
  the same as the start page's.
- Every time a Binder opens, its `.binder` folder gets a checkup and any repairs it needs: unreadable JSON files are rebuilt
  (dictionary words are rescued from a broken file), a file sitting where a folder belongs (or the reverse) is fixed, invalid entries
  in `fonts.json`, `images.json` and the styling files are dropped, and styling left over from deleted screenplays and notes is cleared. **Nothing is
  deleted.** Every damaged item is moved to `.binder/repaired` with a timestamp, and a message tells you what was fixed.

### Report a problem

Help › Get help › Report a problem… opens a new GitHub issue in your browser with a short form and the details that help: InText's version, your
system, and the last few error messages (paths shortened so your user name isn't in them). Nothing is sent until you submit it.
