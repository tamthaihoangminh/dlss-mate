# Changelog

All notable changes to DLSS Mate are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.16] - 2026-12-03

### Changed

- The welcome page opens on the church, now a wider view: a wagon and two horses in front of it,
  and the saloon beside it. The station and the main street follow.
- The faint line under the picture that said where the pictures come from is gone. It repeated
  what the sentence above it already says; `THIRD_PARTY_NOTICES.md` has the rest.
- The lock file takes newer versions of the tools that build the installer: `electron-builder`
  26.18.1, `cross-spawn` 7.1.2 and `tar` 7.5.24. That closes the one critical advisory that
  `npm audit` reported. None of these tools ships with the app, so the app itself is as before.

## [0.3.15] - 2026-12-03

### Changed

- The before-and-after picture on the welcome page shows Red Dead Redemption 2 instead of The
  Witcher 3: three views of the game, each with DLSS 5 off on the left of the line and on on the
  right. They are screenshots taken in the game's photo mode with the camera held still, with DLSS
  5 put in by DLSS Mate itself, so the app no longer carries frames of somebody else's video. One
  view is shown at a time, and a row of three under the picture chooses it: the station, the main
  street and the church. The line moves as before and can be dragged.
- The Privacy Policy is dated 3 December 2026. The welcome page has no link to a video any more,
  so DLSS Mate opens links to four sites, not five. As always when a date on a page changes, the
  agreement is asked for again once.

## [0.3.14] - 2026-12-03

### Changed

- The sentence under the title of a card never runs beneath the button of that title again. It
  ends 100 px before the button and takes a second line instead. The sentence of "Files DLSS Mate
  downloads" on the Settings page, which ran beneath "Check the files" since 0.3.11, now stands on
  two lines, and on three at the smallest window. No other sentence is long enough to change.
- The sentence under the title of a card keeps 4 px from the title row, where it kept 8 px, and
  8 px from the line below, as before.

## [0.3.13] - 2026-12-02

### Fixed

- The first paragraph of "Where it comes from" sits 12 px under the line of the header, as far as
  the paragraphs are from each other and as the last one is from the bottom line of the card. It
  sat 4 px under the line, so it hung on to the header. The two bodies of paragraphs on the
  Settings page, "Data folder" and "About", keep one distance in the same way: 8 px under what is
  above them, between the paragraphs and above the bottom line. That is the distance their
  paragraphs already had, so no card there is taller than before.

## [0.3.12] - 2026-11-30

### Fixed

- The three notes under the list of games each stay on one line. The third was set in 13 px with
  the rest of the text in 0.3.10, and since then it wrapped to two lines beside two notes of one
  line. It is shorter now, "With anti-cheat, play offline only.", and the three stand in columns
  only where each has room for its whole line; below that they are stacked.

## [0.3.11] - 2026-11-30

### Changed

- The sentence under the title of a card runs across the whole width again, on a row of its own
  under the title row. In 0.3.9 and 0.3.10 it was stopped 24 px short of the button and took two
  lines, and its second line sat just above the first row of the card. The sentence is never on
  the row of the title, and keeps 8 px from that row and from the line of the card.

## [0.3.10] - 2026-11-30

### Changed

- One type scale for the whole app: five sizes and two weights, each with one job. Everything that
  is read is 13 px in regular weight. Everything that only names something is 12 px in monospace.
  Titles are 18 px, 15 px on the second level, and 44 px for the one headline. Half-bold stays on
  titles and button labels only. Before, there were twelve sizes between 11 and 44 px, and
  half-bold stood on game names, file names, the pages of the side bar and a pill.
- The titles of dialogs are 18 px, as the titles of pages. They were 16 px.
- The line at the top that says what is under way is 520 px wide, so its longest sentence is read
  in full. It was 340 px, and that sentence was cut off.

### Fixed

- In the list of games the path gives way when the list is too narrow for it next to the name and
  the state. At the smallest window it had squeezed the icons and the names out of every row.
- On the page of a game the actions go to a second row at the right when the row is too narrow for
  the name next to them. At the smallest window the name was cut off.

## [0.3.9] - 2026-11-30

### Changed

- The sentence under the title of a card no longer runs beneath the button of that header. When
  there is a button, the sentence ends 24 px before it and takes a second line instead. The
  sentence of "Files DLSS Mate downloads" on the Settings page now has two lines.

## [0.3.8] - 2026-11-30

### Changed

- The sentence under the title of a card keeps 8 px from the title row and 8 px from the line of
  the card. It sat 2 px under the row, so it pressed against the button at the right of that row,
  most of all in "Files DLSS Mate downloads" on the Settings page. The header is as tall as
  before: the room was moved from under the sentence, where 14 px lay unused.

## [0.3.7] - 2026-11-29

### Changed

- The README, the page for anyone who changes the code, the security page, the Terms of Service
  and the Privacy Policy all say that DLSS Mate is a hobby project, built in a few hours by Tam
  with the help of GLM-5.4, and that nobody maintains it. No issues and no pull requests are
  expected, and none are answered or merged.

### Added

- GitHub offers no blank issue for the project. Whoever looks for one is told that the project is
  not maintained, and where the code is. Every pull request starts with the same notice.

## [0.3.6] - 2026-11-29

### Changed

- The hand shows over everything that can be pressed or clicked: buttons, the drop-down and its
  list, the switch, tabs, links, and the rows of the Games list. Before, the arrow showed
  everywhere.

### Fixed

- The screenshot of the Settings page in the README showed a path with a user name in it. The
  screenshots are taken again: four of the real app with the games BeamNG.drive and Red Dead
  Redemption 2, and the Settings page and the consent screen with a made-up path, since those are
  the only two that show one. A screenshot of the consent screen is added.

## [0.3.5] - 2026-11-29

### Added

- The Terms of Service and the Privacy Policy are in the app, read from their files in the
  repository. On the first start DLSS Mate shows them and nothing else until both pages have been
  opened and agreed to, and it asks again when the date on either page changes.
- Until then the main process does nothing but read what it saved, take the agreement and open a
  link. No game folder is looked at, and nothing is downloaded.
- Both pages open from Settings as pages of their own, with a way back.
- The consent screen says in plain words that DLSS Mate collects nothing about you and promises
  just as little, because the code is open for anyone to check.

## [0.3.4] - 2026-11-29

### Added

- A Terms of Service and a Privacy Policy, both in plain words. They say that DLSS Mate is used at
  your own risk, that nobody earns anything from it, that nothing about you is collected or sent,
  and that much of the code was written with the help of an AI model, GLM-5.4 from Z.ai.
- The About part of the Settings page says that DLSS Mate is used at your own risk and collects
  nothing about you, and links to both pages, which open in the browser.

## [0.3.3] - 2026-11-29

### Changed

- A button, a drop-down or a field is as far from the right line of its card as from the line above
  it: 6 px in a header or a row of 40 px, 8 px in a row of the Games list. They ended 16 px from
  the right line, whatever their distance from the line above them.
- The theme that follows Windows is called **System**, and the drop-down is 104 px wide. It was
  called "Follow Windows" and was 160 px wide.
- The button of the banner above the Games list keeps the same distance from the top line and from
  the right line when its sentence takes two lines. The buttons at the foot of a dialog and the
  close button of a message follow the same rule.

## [0.3.2] - 2026-11-29

### Changed

- Every button, field and drop-down is 28 px tall. They were 32 px, which brought the outline of a
  button in a card header within 4 px of the lines above and below it. There are 6 px now.
- The title of a card is in full-strength text, so it stands apart from the description under it.
- The description of a card header is a sentence under the title row, across the whole width. It
  used to share the row with the header's action, and a long one wrapped against the button.
- The lines of a sentence are kept even, so the last one is never a word or two on its own.

## [0.3.1] - 2026-11-29

### Changed

- The theme is chosen from a drop-down at the right of its row, 160 px wide. It stood next to its
  label, 208 px wide.
- Everything at the right of a row ends 16 px from the right line of its cell, as the action of a
  header does. The actions in the Games list were 8 px from it, and the rows of a game's files
  20 px.

### Fixed

- The icon of the app and of its installer was stored almost fully transparent, so a shortcut on
  the Desktop showed only its little arrow. It is drawn properly now, and reads on a dark Desktop
  as on a light one.
- The line under a card's header was two pixels thick wherever rows followed it, on every page. It
  is one pixel, like every other line.

## [0.3.0] - 2026-11-28

### Added

- A welcome page on the first start, which is also the loading screen while the one-time
  download runs: what DLSS 5 is, what DLSS Mate does, and what to do in a game, in plain words.
  It stays reachable as **How it works**.
- A before-and-after picture on that page: one view of The Witcher 3, with DLSS 5 off on one
  side of a line and on on the other. Both frames are real, from a video its maker published
  under Creative Commons Attribution. The line moves on its own and can be dragged.
- Each game is shown with its own icon, read from the game's program file as bytes. Nothing
  from the program is loaded or run.
- DLSS Mate reads the NVIDIA card in the computer and says whether it is from the series DLSS 5
  is made for: on the welcome page, and in the help of a game.
- A closed part under the steps for in the game, "If nothing happens in the game": the card, a
  panel that does not open, a picture that does not change, and the way back.
- **Change program** for a game without DLSS 5 in it, for when the guess picked a starter program
  instead of the game.
- A table of what goes into a game: a game's folder with the four pieces, each with its file,
  what it is for, where it comes from, and its check.
- A look led by its type: the working pages keep the lean structure of the first version,
  set in Geist with Geist Mono for labels, built from one-pixel lines and outlined controls.
  Nothing has a shadow or a glow.
- **Stop looking after it**, for a game that had DLSS 5 before DLSS Mate took over. Every file
  stays where it is.
- A switch to keep a trial copy away from the real games on a computer: `DLSS_MATE_STEAM_FOLDER`.
- Continuous integration, a contribution guide and a security policy.

### Changed

- A take-over says "Checking the files that are already there" while it runs, because it puts
  nothing in place.
- A new message about a game takes the place of the old one, so two messages never disagree.
- **What Take over does** says that there is no Remove until DLSS Mate looks after the game.
- "Managed since" instead of "Looked after since".
- Every button is 32 px tall, the same as the fields and the lists next to it. Buttons in card
  headers and list rows were 28 px.
- The smallest grey text is brighter, the file names in "What goes into a game" have room, a list
  row keeps the path away from the status, and the step numbers are outlined circles, which read
  in the light theme too.
- A game counts as checked from the moment DLSS Mate installs it, because every file is checked
  as it is placed. Its page no longer says "Not checked" after an install.
- The page of a game groups its files by part, with the DLSS 5 file first.
- Messages appear at the bottom right of the window, in the corner, where they cover no
  title and no text.
- Only the game an action is about says so. Before, every game's button read "Installing" while
  one game was being installed.
- One word for one idea: fingerprint, "looks after" a game, "took over" a game. States in plain
  words ("No DLSS 5", "DLSS 5 installed and checked"), and buttons that say what they do
  (Check files, Details, Go to my games, Take off the list).
- The steps for in the game say that DLSS 5 is on already, and how to compare it with Off.
- The window before an install says where the DLSS 5 file comes from, and marks the line that
  needs a decision.
- Looking for a newer DLSS 5 file always answers, also when there is none.
- The app says in its own window while a Windows window for choosing a folder or a file is open.
- The window before an install leads with the decision and says what it means in plain words. The
  checks that passed are one line that opens on request. Cancel says that nothing changed.
- Under the list of games stand the three things a careful person wants to know: nothing is sent
  anywhere, a copy of everything replaced is kept, and to play offline in a game with an
  anti-cheat system. The same warning has its own box on the welcome page.
- The steps for in the game are in the order they happen, and each one explains the words of the
  panel it names.
- The before-and-after picture keeps both sides in view, and names them at its top corners.
- A game that already has DLSS 5 shows the steps for in the game before DLSS Mate takes it over.
- Settings says where its data folder is.
- The security test of the package starts the app on a scratch data folder, away from real data.

### Fixed

- Looking for Steam games made the app forget every game that had been added by hand.
- The first screen could come up blank.
- A progress report stayed on screen after the app got ready.
- A settings file was named twice in the record of a game taken over from a hand-made install.
- A failed copy left its temporary file behind in the game folder.
- *Remove* on a game that already had DLSS 5 promised to put things back, while it took out the
  files that were there before. It says so now, and offers the way that leaves them.
- A take-over was recorded as "15 files added" when nothing had been added.
- The search box showed two clear buttons.
- The window before an install could grow taller than the window, with its buttons out of view.
- A path was cut to the same three letters for every game. It now shows its last three folders.

## [0.2.0] - 2026-11-24

### Added

- One click per game: Install, Take over and Update run from the list. A dialog opens only when
  the game needs a decision.
- Automatic set-up on start: the app finds the DLSS 5 file in a game you own and fetches the
  components in the background.
- Update everything, with a banner when a newer DLSS 5 file turns up in any game.
- A copy of every replaced file is kept. Restore previous puts a game back to how it was before
  the last change, and an update can be undone from its message.
- Remove puts back anything that was there before DLSS Mate, such as the game's own copy of a
  library.
- A history of changes for each game, shown on its page.

[Unreleased]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.16...HEAD
[0.3.16]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.15...v0.3.16
[0.3.15]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.14...v0.3.15
[0.3.14]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.13...v0.3.14
[0.3.13]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.12...v0.3.13
[0.3.12]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.11...v0.3.12
[0.3.11]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.10...v0.3.11
[0.3.10]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.9...v0.3.10
[0.3.9]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.8...v0.3.9
[0.3.8]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.7...v0.3.8
[0.3.7]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.6...v0.3.7
[0.3.6]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.5...v0.3.6
[0.3.5]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.4...v0.3.5
[0.3.4]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.3...v0.3.4
[0.3.3]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/tamthaihoangminh/dlss-mate/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/tamthaihoangminh/dlss-mate/releases/tag/v0.2.0
