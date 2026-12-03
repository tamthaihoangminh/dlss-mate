# DLSS Mate interface guide

This guide exists so that DLSS Mate looks and reads the same, whoever adds to it. It describes
what is there now. Where it says "always" or "never", that is a rule.

The page is written in React with Tailwind. The tokens named here are defined once, in
`src/renderer/src/styles/globals.css`, and the small shared parts live in
`src/renderer/src/components/ui/`.

## Principles

1. **Type leads.** A page is held together by its type and by thin lines, not by boxes, fills or
   effects. Nothing has a shadow or a glow, and nothing fades into anything else.
2. **Hairlines, not cards inside cards.** A card is an outlined cell. Its rows are divided by
   one-pixel lines. A figure is a bold value with a small caption under it.
3. **Two kinds of button in view at most:** one filled (`primary`) and one outlined
   (`secondary`). The filled one is the single action that moves things forward.
4. **One green.** It stands for what is tagged, what is fine and what was confirmed. It is never
   used for decoration.
5. **Small monospace capitals name things.** The title of a card, the head of a column, a tag and
   a filter are set in them (`.micro`). What is read as a sentence never is. A title is in full
   strength (`foreground`), so it stands apart from the text under it, which is muted. The whole
   app has five sizes and two weights, each with one job; the table under Type says which.
6. **Few icons.** An icon stands only where it does a job words cannot: closing, going back,
   opening what is folded, one warning, the drag handle of the slider, a link that leaves the
   app, and the four pages in the side bar.
7. **A picture earns its place.** The welcome page has one picture, a view of a real game shown as
   a before and after, and one table that shows a game's folder. Nothing is decoration alone.
8. **Say what will happen.** Before anything is changed, the app says what it found and what it
   is about to do, in plain sentences. A decision leads: the line that needs it comes first.
9. **One click, and a way back.** Everything on the Games page is a single click. A dialog is
   for a decision only. Whatever an update replaced is kept, and the message about it offers
   *Undo*.
10. **Nothing crowds anything else.** A description is never on the row of a title, where the
    action of that row stands. On a row of its own under it, the description runs as far as it
    needs, but never beneath that action: it ends 100 px before it and takes a second line rather
    than come near it. A control
    is as far from the right line of its cell as from the line above it. The lines of a sentence
    are kept even, so the last one is never a word or two on its own. Texts that stand in a row
    keep the same number of lines: one note on two lines beside notes of one line reads as
    uneven. The first paragraph under the line of a header is as far from that line as the
    paragraphs are from each other, and the last is as far from the bottom line of the card. Look
    at every page at the widest and the narrowest window before calling it done, and
    ask of every sentence how near it comes to what is above it and to what is below it, and of
    every short text whether it wraps at all.

## Colour

Three palettes. **Dark** is the default, **Darker** is for OLED and dark rooms, **Light** is
for bright ones, and **System** picks dark or light from the system.

| Token | Dark | Darker | Light | Used for |
| --- | --- | --- | --- | --- |
| `background` | `#0b0b0b` | `#000000` | `#ffffff` | The window |
| `foreground` | `#f3f3f3` | `#f5f5f5` | `#111111` | Text, icons |
| `muted-foreground` | `#9d9d9d` | `#999999` | `#666666` | Secondary text, labels |
| `faint` | `#858585` | `#7c7c7c` | `#737373` | A path under a name, a credit line |
| `surface` | `#101010` | `#0b0b0b` | `#ffffff` | Cards, the list |
| `surface-high` | `#171717` | `#121212` | `#ffffff` | Dialogs, menus, toasts |
| `line` | `#242424` | `#1f1f1f` | `#e5e5e5` | The one-pixel lines: card edges, rows |
| `line-strong` | `#3a3a3a` | `#343434` | `#cfcfcf` | The outline of a control, of a dialog |
| `fill` | white at 6 % | white at 6 % | black at 5 % | The active page in the side bar, a quiet tag |
| `fill-hover` | white at 10 % | white at 10 % | black at 9 % | Hover, the active filter |
| `primary` | `#f3f3f3` | `#f5f5f5` | `#111111` | The one filled button |
| `accent` | `#085436` | `#085436` | `#0b6b3a` | The green tag that names a part of a page |
| `ok` | `#2e9e6a` | `#2e9e6a` | `#0b7a47` | Installed and checked, a file that is OK |
| `ok-tint` | green at 14 % | green at 14 % | `#e9f6ee` | The one tinted pill, on a first start |
| `warn` | `#f5b544` | `#f5b544` | `#b46f00` | Update available, DLSS 5 already in a game, a warning |
| `bad` | `#ff6369` | `#ff6369` | `#d63a3a` | Needs attention, blocked, a missing file |
| `danger` | `#e5484d` | `#e5484d` | `#d33b3b` | The filled Remove button |
| `danger-text` | `#ff7373` | `#ff7373` | `#bf2f2c` | The outlined Remove button |

The primary button is **inverted**: light on dark, dark on light. A status is a plain dot of 7 px
in its colour. It does not glow.

## Type

**Geist** for everything that is read, and **Geist Mono** for what only names something: file
names, paths, fingerprints, and the small capitals of `.micro`. Tabular numbers wherever a
number can change.

| Size | Weight | Use |
| --- | --- | --- |
| 44 px | 500 | The one headline, on the welcome page |
| 18 px | 500 | A title: of a page, of a dialog, of a part of the welcome page, the first heading of a document |
| 15 px | 500 | A title of the second level: a figure of the welcome page ("Finds your games"), the second heading of a document |
| 15 px | 400 | The one paragraph under the headline |
| 13 px | 400 | Everything that is read: text, labels, values, rows, messages, the pages in the side bar |
| 13 px | 500 | Button labels, the name of the app, and a title inside running text: of a message, of an empty state, of a result |
| 12 px | 400, monospace | Everything that only names something: file names, paths, fingerprints, and the small capitals of `.micro` (card titles, tags, filters, the version) |

- Five sizes and two weights, each with one job. (Until 30 November 2026 there were twelve sizes
  between 11 and 44 px and three weights, and half-bold stood on thirty kinds of text, from game
  names to a pill. The user asked for less difference and more consistency.)
- What comes first is shown by colour, not by weight: white next to muted. Half-bold is for titles
  and button labels, and for nothing else.
- Titles are tracked tight: −0.035 em at 44 px, −0.01 em at 18 px.
- File names, paths and fingerprints are in Geist Mono at 12 px and can be selected.
- A long path shows its last three folders (`…\Game\Binaries\Win64`) and shows in full in a
  tooltip.

## Spacing and shape

- The grid is 4 px. Common gaps: 4, 6, 8, 12, 16.
- The page column is 880 px at most, with 32 px at each side and 20 px above.
- A card has 16 px of padding inside, and 12 px between it and the next.
- Text ends 16 px from the right line of its cell. A control is as far from that line as from the
  line above it: 6 px in a header or a row of 40 px, 8 px in a list row of 44 px. (Until 29 November
  2026 a control ended 16 px from the right line, whatever its distance from the line above it, and
  the user found that out of taste. The user was offered equal distances of 16 px instead, with
  taller headers, and chose 6 px.)
- A card header is 40 px tall. With a description, the description is a sentence on a row of its
  own under the title row, 4 px from that row and 8 px from the line below: 66 px for one line,
  20 px more for each further one. Without an action it runs across the whole width, 16 px from
  the right line. With an action it never runs beneath it: it ends 100 px before the action and
  takes a second line instead. It is never on the row of the title. (Settled in steps. On 30
  November 2026: with 2 px under the row, the sentence crowded the button; kept 24 px short of
  the action in 0.3.9 and 0.3.10, it wrapped to two lines, and its second line sat just above the
  first row of the card; across the whole width from 0.3.11, on the user's rule "the description
  can take full width but it never on the same row with the title". On 3 December 2026 the user
  drew a bar about 100 px before the button of "Files DLSS Mate downloads", which its sentence ran
  beneath: "the description never cross the bar i set in red for better taste", and chose the
  sentence on two lines over a shorter one. The same day the user found 8 px under the title too
  far and chose 4 px.) Rows inside a
  card are 40 px; rows of the Games list are 44 px.
- A body of paragraphs in a card keeps one distance: under the line or the row above it, between
  the paragraphs, and above the bottom line of the card. The padding and the gap are the same
  class: `py-3` with `space-y-3` is 12 px, as in *Where it comes from*, and `py-2` with `space-y-2`
  is 8 px, as in the two bodies of the Settings page. (On 2 December 2026 the user circled the 4 px
  under the line of *Where it comes from* in red and its 12 px between the paragraphs and under the
  last one in green: "adjust the red padding to align like the green highlight". The paragraphs of
  the Settings page were 8 px apart, and the gaps to the lines were made 8 px too, so that no card
  there grew.)
- Corners are small: **4 px for buttons and fields, 6 px for cards, 8 px for dialogs, 3 px for
  tags**. Only dots, the switch and the numbers of the steps are round.
- There are no shadows anywhere. A floating surface (a dialog, a menu, a toast) is told apart by
  a one-pixel outline in `line-strong`.

## The window

The window has no frame of its own. Along the top is an empty strip of 44 px that drags the
window, and Windows draws its own minimise, maximise and close buttons at its right end.
Nothing interactive goes into that strip. Its colour always equals `background`.

The sidebar is 208 px wide, with a line at its right. It holds the mark of the app and its name
in the drag strip, four items with an icon each (Games, How it works, DLSS 5 file, Settings) and
the version at the bottom, in the small capitals. The current page is a soft fill.

## Controls

| Height | Text | Use |
| --- | --- | --- |
| 28 px | 13 px | Every button, also in a card header or a list row; every input and drop-down |
| 40 px | 13 px | The one large button of the welcome page |

There is one height for all of them: a button, the list it stands in and the field next to it
make one line. In the 40 px header of a card, a button keeps 6 px between its outline and the
lines above, below and to the right of it. (Buttons in card headers and list rows were 28 px until 28 November
2026, when the user asked for everything to be 32 px. On 29 November 2026 the user asked for one
height again and smaller, because a 32 px outline came within 4 px of the lines of a card header.)

Buttons come in six kinds:

| Kind | Look | Use |
| --- | --- | --- |
| `primary` | Filled with `primary` | The one action that moves things forward |
| `secondary` | Outlined in `line-strong` | Every ordinary action |
| `ghost` | No outline, muted text | Cancel, a secondary action in a header |
| `accent` | Filled with the green | Not used as a button; the green is for tags |
| `danger` | Filled with `danger`, white text | The Remove button in a dialog |
| `danger-text` | Outlined in red, red text | Remove on a page |

Labels are **one verb**, or a verb and what it acts on: Install, Update, Take over, Details,
Remove, Check files, Restore previous, Add game, Choose a file…, Go to my games. An ellipsis
means that a Windows window opens.

The hand shows over everything that can be pressed or clicked: buttons, the drop-down and its
list, the switch, tabs, links, and the rows of the Games list. The arrow shows everywhere else,
also over a control that cannot be used, and the text cursor over a path. One rule in
`globals.css` does this for the whole app, so nothing has to ask for it. (Until 29 November 2026
the arrow showed everywhere, and the user asked for the hand.)

The few icons come from `lucide-react`, at 16 px (principle 6). Focus is shown with a 2 px ring
in `ring` at half strength. There is always a visible focus state.

## Parts

**Status dot.** 7 px, plain, in the colour of its state. Always with the state in words next to it.

**Tag.** A few words in the small capitals, in a rectangle of 3 px corners: outlined and quiet
(`neutral`), filled green (`accent`), or green on the tint (`ok`).

**Status pill.** Round, tinted green, with its dot. It is used once: the state of a first start.

**Card.** An outlined cell in `surface`, 6 px corners. Its title is in the small capitals, in full
strength. The title and the actions share a row of 40 px. A description is a sentence of 13 px on
a row of its own under that row, never on it, and never beneath the action: it ends 100 px before
it. It keeps 4 px from the row and 8 px from the line of the header. An action is 6 px from the
top line of the card and 6 px
from its right line. The header draws the one line under itself, and the first row under it draws
none, so no line is ever two pixels. A body of paragraphs under the header keeps one distance:
under that line, between the paragraphs and above the bottom line of the card.

**Label row.** A muted label of 13 px at the left, and its value after it. Text that is too long
is cut with an ellipsis. A control is the one exception: it stands at the right end of the row
(`FactRow` with `control`), 28 px tall in a row of 40 px, 6 px from every line around it.

**List row.** Hover is `fill` at half strength. A row's own action sits at its right, is 28 px
tall, and always has the same width, so the column of buttons lines up. In a row of 44 px it is
8 px from the lines above, below and to the right of it.

**Filters.** A row of outlined boxes in the small capitals, each with its count. The active one
has `fill-hover` and full-strength text.

**Banner.** One line above the list, only when there is something to do for all games at once:
a newer DLSS 5 file was found, games can be updated, the one-time DLSS 5 file is missing, or
the files could not be downloaded. An outlined line with a dot, a bold lead, a sentence, and one
filled button. There is never more than one. The button stays at the top of the banner, 10 px from
its top line and 10 px from its right line, whether the sentence takes one line or two.


**Empty state.** Inside an outlined cell, centred: a title that says what is missing, a
sentence, and the way forward when there is one.

**Page of text.** The Terms of Service and the Privacy Policy, read from their files in the
repository, so the page in the app is the page on GitHub. Headings and what they name are in full
strength, the sentences are muted, code is a small chip in monospace, a table is rows divided by
hairlines with their names in the small capitals, and a link leaves the app. A small reader turns
the page into the screen (`lib/markdown.ts`). It understands what these two pages are written in
and nothing else, so it cannot do much wrong.

**Skeleton.** Blocks in `fill` that pulse slowly, in the place of rows that are loading.

**Shimmer.** Text that waits, with a slow band of light moving through it. It replaces a
spinner on a button and says what is being done.

**Progress line.** At the top centre of the window, an outlined line that names what is
happening in shimmering text, and shows a thin bar while a file downloads or is copied. It
waits 300 ms before it appears. The same line is a sentence while a Windows window for choosing
a folder or a file is open.

**Dialog.** An outlined panel in `surface-high`, 8 px corners, over a scrim that dims the page.
Its close button sits at the top right, and Escape and the scrim close it too. The title and the
buttons stay where they are: only the middle scrolls. A line that needs a decision comes first,
in a tint of amber or red, and says what it means. The lines that merely passed are one button
that opens them. A hairline divides the footer, which holds a ghost Cancel and the one filled
button, 16 px from the line above them, from the line below and from the right side of the dialog.
Three widths: 440, 540 and 660 px.

**Toast.** At the bottom right of the window, 16 px from the corner and clear of the thin
scrollbar, 380 px wide: an outlined line in `surface-high` with a dot, a title and a full sentence, both of 13 px, and a close button 8 px from the top and from the right side. After an update it also carries **one** action, *Undo*. It
leaves on its own after nine seconds. At most three are shown, the newest lowest, nearest the
corner. (Until 29 November 2026 they stood at the bottom centre; the user wanted them in the
corner, "where they belong".)

## Pictures

**The before-and-after picture** (`components/art/BeforeAfter.tsx`) shows what DLSS 5 does: a
view of Red Dead Redemption 2, twice, from screenshots taken in the game's photo mode with the
camera held still and DLSS 5 switched off and on. On the left of a vertical line it is off: flat
and soft. On the right it is on: detail and colour. Nothing is done to the pictures beyond
cutting them to the shape of the frame, so the difference is the game's. The line starts in the
middle, then moves on its own between 30 % and 70 %, so both sides always stay in view, and it
lingers longer on the side with DLSS 5. It can be dragged. Two tags in the small capitals name
the sides, and a sentence under the picture says what it is, ending in a short second one ("Drag
the line.") that is kept whole, so the sentence breaks only before it. See
`THIRD_PARTY_NOTICES.md`. With "reduce motion" on, the line stands still in the middle.

There are three views, in `components/art/scenes.ts`, in the order the page offers them: a church
with a wagon in front of it, a station and a main street. The first is the one the page opens
on. One is shown at a time, and a row of tabs under the sentence chooses it, in the way of the
filters. The sentence is 670 px at 13 px, so it is one line from a window of 1000 px. Everything
under the picture is 56 px, and at 720 px and at 700 px of height none of it leaves the screen.
A view is changed only when both of its pictures are decoded, so nothing flashes, and its line
starts again from the middle. Nothing under the picture says where the pictures come from: the
sentence names the game, and a second line that said the rest was found redundant and removed.
See `THIRD_PARTY_NOTICES.md` for the rest.

**The icon of a game** (`components/GameIcon.tsx`) is read from the game's own program file and
shown 24 px square: at the left of a list row, and before the name on the game's page. In the list
every game keeps the place, icon or not, so the names line up. On a game's page the place is kept
only when there is an icon. It has a corner of 3 px and nothing drawn around it: it is the game's
own picture, not part of the app's.

**The help under the steps for in the game** is one closed line, "If nothing happens in the
game", in the weight of a label. It is for the person left alone with a game that shows nothing,
and in the way of nobody else. Open, it is four lines with dots: the card in this computer, a
panel that does not open, a picture that does not change, and the way back.

**The table of what goes into a game** (`components/art/PiecesTable.tsx`) shows the thing
itself: a game's folder, with the four pieces in it. Each line names the piece and the file DLSS
Mate places, says what it is for and where it comes from, and shows its check. The ticks draw
themselves, one after the other, when the table comes into view.

## Screens

**Consent.** The first screen of all, and the only one until the person has opened both pages and
agreed. In a column of 760 px: a title, one sentence, and a line in a quiet fill that says in plain
words that DLSS Mate collects nothing about you and promises just as little, because the code is
open for anyone to check. Under it an outlined cell with one tab for the Terms of Service and one
for the Privacy Policy, which scrolls on its own so that the buttons stay in view. At the bottom a
ghost *I do not agree* and the one filled button, *Agree and start*. The filled button is disabled,
with "Have a look at both pages first.", until both tabs have been opened. The screen comes again
when the date on either page changes. Until then the main process answers nothing but reading what
was saved, taking the agreement, and opening a link.

**Welcome page** (*How it works*, and the first start). Left-aligned, in a column of 760 px: on
a first start a status pill with one sentence, then the headline, one paragraph, and one large
button. Under it the picture, a row of three figures divided by lines, and three parts that each
begin with a green tag (The pieces, In the game, Good to know).

**Games.** Title and one sentence, with the search field and *Add game* at its right (or under
it when there is no room). Under it the filters, then the banner when there is one, and the
list. Each row is the name, the end of its path in monospace, the state in words with its dot,
and one action: Install, Take over, Update, Choose, or Details. The path is shown only when the
list is at least 784 px wide; below that it gives way, and the name and the state keep their room.
(Until 30 November 2026 the path never gave way, and at the smallest window it had squeezed the
icons and the names out of every row.) Under the list stand three quiet
notes for the careful person, each on one line, always: nothing is sent anywhere, a copy of
everything replaced is kept, and with anti-cheat to play offline only. They stand in three
columns when there are 760 px for them, and are stacked under each other below that. (In 0.3.10
and 0.3.11 the third note wrapped to two lines beside two notes of one line, and the user found
it ugly. Texts that stand in a row keep the same number of lines.)

**Game.** A way back (*Games*), the name with its dot and state on one line, the end of its
path, and the actions at the right: Open folder, Restore previous, Remove, Install, Take over,
Update, or Choose program. When the row is too narrow for the name next to the actions, the
actions go to a second row at the right; the name is never cut. Under it, in this order: *In the
game* (only when DLSS 5 is in, or
already there), *What Install does* or *What Take over does* (only before), *Files in the game
folder*, *Changes*, and *Details*.

**In the game** is six short rows in the order things happen.

**Files in the game folder** are grouped by part. A part with one file is one row: the file
name, the part, its size, and its state. The DLSS 5 file comes first, with its part in green. A
part with several files, NVIDIA Streamline, is one row that opens to show them, and opens by
itself when something in it is not right. The settings file is "Yours to edit".

**Changes.** One row per change, newest first, in few words. *Restore previous* is offered as
soon as there is a second change. For a game that was taken over, *Stop looking after it* is
here too.

**DLSS 5 file.** Title, one sentence, then a row of three: *Look for a newer one*, *Find the
file in my games* and *Choose a file…*. Then *In use* when a file is set, the answer to the
last search, and always *Where it comes from*.

**Settings.** Appearance, Files DLSS Mate downloads, Data folder (with where it is, and how much
the copies of replaced files hold), About. The theme is chosen from a drop-down at the right of
its row, 104 px wide. The choices are Dark, Darker, Light and System. About says that DLSS Mate is
used at your own risk and collects nothing about you, with links to the Terms of Service and to
the Privacy Policy. Both open as pages of their own, with a way back to Settings.

## Words

- Full sentences, short ones. The subject is "DLSS Mate" or "the game", never "we".
- No exclamation marks, and no em dashes or en dashes.
- A message has a **title** and a **full sentence**.
- One idea, one word. A file is checked against its **fingerprint**. A signature is "Windows
  confirmed it comes from NVIDIA". DLSS Mate **looks after** a game; it **took over** a game
  that already had DLSS 5.
- The states of a game: *No DLSS 5*, *DLSS 5 is already in this game*, *DLSS 5 installed*, *DLSS
  5 installed and checked*, *Update available*, *Needs attention*.
- Say what a word means the first time it is named.
- A warning that can cost something (an account, a friend's files) never looks like the lines
  around it.
- Be plain about limits.

## Motion

Things appear in 140 to 200 ms with an ease-out curve. Dialogs fade and settle, toasts rise
8 px from the bottom. The only continuous movement is the line of the picture; the ticks of the
table draw once. With "reduce motion" switched on in Windows, everything appears at once and the
line stands still.
