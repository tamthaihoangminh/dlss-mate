<p align="center">
  <img src="build/icon.png" width="112" height="112" alt="The DLSS Mate icon: two overlapping frames and a green dot on a dark tile">
</p>

<h1 align="center">DLSS Mate</h1>

<p align="center"><strong>Put DLSS 5 in your PC games with one click. Every file checked, and a way back.</strong></p>

<p align="center">Free and open source. It collects nothing about you, and it sends nothing. A hobby project, not maintained.</p>

<p align="center">
  <a href="LICENSE">Licence: MIT</a>
  ·
  <a href="CONTRIBUTING.md">Changing the code</a>
  ·
  <a href="SECURITY.md">Security</a>
  ·
  <a href="CHANGELOG.md">Changelog</a>
  ·
  <a href="TERMS_OF_SERVICE.md">Terms</a>
  ·
  <a href="PRIVACY_POLICY.md">Privacy</a>
</p>

![CI](https://github.com/tamthaihoangminh/dlss-mate/actions/workflows/ci.yml/badge.svg)
![Release](https://img.shields.io/github/v/release/tamthaihoangminh/dlss-mate?label=release)

![The welcome page of DLSS Mate: the headline "Put DLSS 5 in your games", and under it a view of a church in Red Dead Redemption 2 twice, with a wagon and horses in front of it, flat and soft with DLSS 5 off on the left of a line and full of detail and colour with DLSS 5 on on the right; under the picture, three choices: Church, Station and Main street](docs/screenshots/welcome.png)

## The problem

DLSS 5 is NVIDIA's neural rendering. It does not sharpen the picture, it redraws it: roads,
trees and skin come out looking closer to real life. It is a big step, and it is not a setting
you can switch on.

NVIDIA ships it inside the games that support it, as a file called `nvngx_dlssnr.dll`. For
every other game, the community found that the file works there too, once four pieces sit next
to the game's program:

- **ReShade**, the overlay you open with the Home key
- the **RenoDX add-on**, which connects that overlay to DLSS 5
- NVIDIA's **Streamline** files
- the **DLSS 5 file** itself

By hand that is an afternoon of hunting down four things from four places, working out which
folder the game's real program is in, placing the files, and fixing a black screen or a
green-and-yellow mess when one of them is wrong. Then you find out there is no clean way back.

DLSS Mate turns it into one click.

![The Games page: BeamNG.drive, which already has DLSS 5, and Red Dead Redemption 2, which DLSS Mate installed and checked, each with its state in words and one button](docs/screenshots/games.png)

## Why it is different

There are good tools that swap the upscaler file of a game (DLSS, FSR, XeSS) for another
version of it, such as [DLSS Swapper](https://github.com/beeradmoore/dlss-swapper). They do
that job well, and DLSS Mate is not a replacement for them. Their own readme says they "do
not allow you to add DLSS to games that don't support it". DLSS 5 is a different job: it needs
four pieces placed together, and it needs to be safe to undo.

| | A DLL swapper | DLSS Mate |
| --- | --- | --- |
| Made for | Changing the upscaler version a game already has | Setting up DLSS 5 neural rendering in a game |
| What it places | One or a few upscaler files | The four pieces DLSS 5 needs, 14 files in all |
| Checks every file against a fingerprint fixed in the app | Not its job | Always |
| Has Windows confirm NVIDIA's signature on NVIDIA's files | Not its job | Always |
| Asks before touching files the game ships with | | Always, and puts them back on Remove |
| Keeps a copy of everything it replaces | The original file | Every file, so Restore and Remove work |
| Updates every game at once when a newer DLSS 5 file turns up | | One click |
| Game stores it looks in | Several | Steam, and folders you add |

If you only want a newer upscaler in a game, use a DLL swapper. If you want DLSS 5 in a game,
use DLSS Mate.

## What it does

- **Gets ready by itself.** It finds your games in every Steam library, finds the DLSS 5 file
  in a game you own, and fetches ReShade, NVIDIA Streamline and the RenoDX add-on from their
  publishers in the background. Every file is checked against a SHA-256 fixed in the app.
- **One click per game.** Choose **Install**, and it is done. A dialog opens only when something
  needs your decision: the game uses an anti-cheat system, it has no DLSS of its own, or files
  of the game itself are in the way.
- **Takes over what is there.** If DLSS 5 is already in a game folder, put there by hand, one
  click makes DLSS Mate responsible for it and brings older files up to date.
- **Updates everything.** When a newer DLSS 5 file turns up in any game, the Games page says so,
  and **Update everything** moves every game to it.
- **A way back.** **Restore previous** puts a game back to how it was before the last change,
  and an update can be undone from its message.
- **Removes cleanly.** *Remove* takes out the files DLSS Mate is responsible for, puts back
  anything that was there before, and keeps your settings for the next time.
- **Says what to do in the game.** No guessing: the Home key, that DLSS 5 is on already, and the
  one setting that must stay off. A closed part under the steps says what to do when nothing
  happens in the game.
- **Knows the card in the computer.** It reads which NVIDIA card is there and says whether it is
  from the series DLSS 5 is made for.
- **Shows each game with its own icon**, read from the game's program file.

![The page of Red Dead Redemption 2: what to do in the game, step by step, and the files in its folder, each checked](docs/screenshots/game.png)

## Getting started

You need Windows 10 or 11 (64-bit), an NVIDIA RTX 50 series card, and a DirectX 11 or
DirectX 12 game. NVIDIA names the RTX 50 series for DLSS 5 on its own page; DLSS Mate reads the
card in your computer and says whether it is one.

Before you run it, please read the [Terms of Service](TERMS_OF_SERVICE.md) and the
[Privacy Policy](PRIVACY_POLICY.md). The short version: you use DLSS Mate at your own risk, and it
collects nothing about you and sends nothing. The first time it starts, DLSS Mate shows both pages
and nothing else until you have opened both and agreed. Before that it does not look at a game
folder and downloads nothing.

![The first screen, before anything else can be used: "Before you start", a line that says DLSS Mate collects nothing about you, and the Terms of Service in a box with a tab for the Privacy Policy; at the bottom "I do not agree" and "Agree and start", which cannot be pressed until both pages were opened](docs/screenshots/consent.png)

1. Download `dlss-mate-<version>-x64-setup.exe` from the [releases](../../releases) page and
   run it. It installs into your own user folder and never asks for administrator rights.
2. Open DLSS Mate. On the first start it fetches its files once, about 280 MB, while a page
   explains what it does. You do not have to wait for it.
3. Choose **Install** next to a game.

The installer is not digitally signed, so Windows shows "Windows protected your PC" the first
time. That is expected for a young open-source project without a code-signing certificate, and
it deserves a second look: compare the file's SHA-256 with the one in the release notes before
you run it.

### The DLSS 5 file

DLSS Mate never downloads the DLSS 5 file and never includes it: NVIDIA does not offer it on
its own. It looks for it in your games when it starts. If it cannot find one, the Games page
says so, and you choose the file from a game you own on the **DLSS 5 file** page. DLSS Mate
accepts it only when Windows confirms a valid signature of NVIDIA Corporation.

![The DLSS 5 file page, showing the file in use, first found in BeamNG.drive, that Windows confirmed comes from NVIDIA](docs/screenshots/dlss-5-file.png)

### In the game

- Start the game.
- Press **Home** to open the add-on panel.
- DLSS 5 is on already. Hook Method is set for you: **Upscaled** if the game has DLSS of its own,
  otherwise **Present**. To see the difference, set it to **Off** for a moment.
- Keep **Use Exposure Value** off. With it on, the image turns into noise.
- For *Upscaled*, keep the game's upscaling or anti-aliasing set to **DLSS**.

### If a game uses an anti-cheat system

DLSS Mate warns you and asks you to confirm. Changed files and online play are a bad mix: use
DLSS 5 offline only in such games, because playing online with changed files can get your
account banned.

## How it keeps you safe

DLSS Mate changes files in games you care about, and the space around DLSS 5 has more than its
share of junk. So nothing is trusted because of its name, and the checks are not claims: each
one below has a test or a script that proves it.

| Promise | How it is kept | How it is checked |
| --- | --- | --- |
| The page cannot reach anything outside the app | It is shown from the app's own private address (`app://dlssmate`), has a strict content security policy, and every request is refused unless it is for the app's own files | `npm run check:package -- --live` starts the packaged app on a scratch data folder, attacks it from its own page and reads the network log |
| Nothing on the page can get at the system | The page has no access to Node or to Electron, and receives one frozen bridge with four members | The same probe |
| Every request to the main process is checked | Each of the 33 requests is checked against its rule before anything is done | The same probe, and `tests/` |
| Nothing is read or downloaded before the Terms of Service and the Privacy Policy are agreed to | Until then the main process answers three requests only: reading what it saved, taking the agreement, and opening a link. The person has to open both pages before *Agree and start* can be pressed, and is asked again when a date on either page changes | The same probe, on a fresh copy that has agreed to nothing; `tests/consent.test.ts`; `tests/markdown.test.ts` checks that both pages are read whole and that their dates are the ones the app saves |
| Downloads are what they claim to be | HTTPS only, a SHA-256 fixed in the app for each archive and for each file inside it, and a size limit while streaming | `tests/download.test.ts`, `tests/zip.test.ts`, `tests/live-archives.test.ts` |
| NVIDIA files really come from NVIDIA | Windows must confirm a valid signature of exactly "NVIDIA Corporation" for the Streamline files and the DLSS 5 file | `tests/signature.test.ts`, against real Windows system files |
| Nothing is lost | Each file is written under a temporary name, checked, and only then moved into place. If anything fails, everything changed so far is put back | `tests/changes.test.ts`, `tests/service.test.ts` |
| Every change can be undone | Before a file is replaced, a copy of it is kept. Restore puts it back, and a file that changed in the meantime is left alone | `tests/service.test.ts` |
| Nothing is done without the user | A game that needs a decision is never changed by a single click or by *Update everything*. An anti-cheat warning is answered by the user, never by the app | `tests/service.test.ts` |
| The app itself cannot be tampered with easily | Eight of Electron's nine hardening switches are set: the app cannot run as plain Node, cannot be debugged from outside, and refuses to run if its archive was changed | `npm run check:package` reads the switches from the finished program |
| No administrator rights | The installer, and the app, run as the person who started them | `npm run check:package` |
| Game programs are only read | The icon of a game is read from its program file as bytes, the way any file is read. Nothing from the program is loaded or run, every place in the file is checked before it is used, and a damaged file only means no icon | `tests/icon.test.ts`, against a program that ships with Windows |

## Honest limits

- **It is a hobby project, and nobody maintains it.** Tam built it in a few hours, with the help
  of a coding assistant, and tried it on one computer with a few real games and a number of
  made-up ones. Expect rough edges. No issues and no pull requests are expected; see
  [A hobby project, and how it is made](#a-hobby-project-and-how-it-is-made).
- **DirectX 11 and DirectX 12 only.** Vulkan-only and DirectX 9 games are not supported.
- **Steam, and folders you add by hand.** Epic, Xbox and Game Pass libraries are not searched.
- **The installer is not signed.** See above.
- **ReShade and the add-on are not signed** by their makers. For those two, the fixed hash is
  the whole guarantee, and the app says so on its Settings page.
- **Someone who can start programs under your Windows account can open the page in developer
  tools.** It takes a special start option, which is how the security test works. It gets them
  nothing new: the page has no powers, and every file is checked in the main process, which
  cannot be attached to a Node debugger.
- **One Electron switch is left at its default.** The ninth, `wasmTrapHandlers`, is newer than
  the packaging tool and cannot be set through it. It is a speed setting for WebAssembly, which
  DLSS Mate does not use.
- **How well DLSS 5 works differs from game to game.** DLSS Mate puts the files in place; it
  cannot make a game look good.
- **Seven advisories in the tools that build the installer.** `npm audit` reports six moderate
  ones in `electron-builder` and one high one in `tar`. They are on the developer's machine, and
  none of that code ships with the app. The only fix offered for the six is a downgrade of
  `electron-builder`, and the fix for `tar` is a newer major version that the packaging tools do
  not accept yet, so both are left as they are.

![The Settings page: the three sets of files DLSS Mate downloads, ReShade, NVIDIA Streamline and the RenoDX add-on, each with its version and "Checked", and the data folder with its address, a line that says nothing is sent anywhere, and "Open folder"](docs/screenshots/settings.png)

## For developers

You need Node.js 22.12 or later, on Windows.

```sh
npm ci
node node_modules/electron/install.js     # fetches the Electron runtime; npm does not do it on its own
npm run dev                               # starts the app with live reloading
```

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Type-checks the main process and the page, strictly |
| `npm run lint` | Lints everything; a warning fails |
| `npm test` | Runs the tests. They need Windows and PowerShell for a few of them |
| `npm run build` | Builds the app into `out/` |
| `npm run preview` | Runs the built app |
| `npm run dist` | Builds the installer into `release/` |
| `npm run check:package` | Checks the built page, the code and the packaged app |
| `npm run check:package -- --live` | The same, then starts the packaged app on a scratch data folder and attacks it from its own page |
| `node scripts/make-icon.mjs` | Draws the app icon from geometric shapes |

### How it is built

```
src/
  shared/        types, the names of all requests, and the rule for each one
  main/          the Electron main process: everything that touches files
    core/        downloading, hashing, archives, signatures, Steam, changes and backups
    appUrl.ts    the app's own address, and what may be served from it
    trust.ts     what the page may load, and what it may ask for
    ipc.ts       the one channel the page talks on
  preload/       the frozen bridge the page is given
  renderer/      the page: React and Tailwind, with one picture and one table that move
resources/
  components.json   the catalogue: where each component comes from, and its hashes
TERMS_OF_SERVICE.md, PRIVACY_POLICY.md   shown in the app before it is used, read from these files
tests/              unit tests, and the whole flow in a temporary folder
scripts/            the audit, the security probe, the icon
docs/UI-GUIDE.md    how the interface is meant to look and read
```

The page never touches a file. It sends a named request, the main process checks it against
its rule, and answers in an envelope that never carries an exception.

### Changing a component version

Everything DLSS Mate places is listed in `resources/components.json`, with the address it comes
from and the SHA-256 of the archive and of every file inside it. To move to a new version, work
out the hashes yourself from the publisher's release, then prove that the reader agrees:

```sh
DLSSMATE_LIVE_ARCHIVES="C:\path\to\the\downloads" npx vitest run tests/live-archives.test.ts
```

### Tests that look at this computer

Two tests are skipped unless you ask for them, because they depend on the machine:

- `DLSSMATE_LIVE=1` runs `tests/live-steam.test.ts`, which reads the Steam library that is
  really installed.
- `DLSSMATE_LIVE_ARCHIVES=<folder>` runs `tests/live-archives.test.ts`, see above.

A copy of the app can also be kept away from the real games, which is how the app is tried out
by people who see it for the first time: start it with `--user-data-dir=<folder>` and set
`DLSS_MATE_STEAM_FOLDER` to a folder of your own.

### Code signing

Set `CSC_LINK` and `CSC_KEY_PASSWORD` in the environment before `npm run dist`, and the app and
the installer are signed with that certificate.

### When something goes wrong

The app writes a plain-text log to `%APPDATA%\DLSS Mate\logs\main.log`. It holds what the app
did, with paths and error codes, and never the contents of a file. Look there first. Nobody asks
for that log, and nobody collects it: if you choose to show it to someone, look at it first to
make sure it holds nothing you would rather keep to yourself.

## A hobby project, and how it is made

Tam built DLSS Mate in a few hours of their own time, with the help of a coding assistant:
GLM-5.4, an AI model from Z.ai. Much of the code, and many of the words in the app and on these
pages, were written by the model. Tam decided what the app should do, guided that work, ran the
tests, and tried the result on a real computer before each release. Code made this way can hold
mistakes that a person alone might not have made, which is one more reason all of it is open to
read.

DLSS Mate is shared as it is. Nobody maintains it, and nobody is asked to. **No issues and no
pull requests are expected, so please do not open any:** they will not be answered, and they will
not be merged. If the app does something you do not want, or not something you do want, the code
is here under the MIT licence. Change it for yourself, or have a coding assistant change it for
you, and read what you get before you run it.

## Licence

[MIT](LICENSE). Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The terms under which DLSS Mate is offered are in [TERMS_OF_SERVICE.md](TERMS_OF_SERVICE.md), and
what it does with your data is in [PRIVACY_POLICY.md](PRIVACY_POLICY.md).

DLSS Mate is not affiliated with NVIDIA. DLSS is a trademark of NVIDIA Corporation.
