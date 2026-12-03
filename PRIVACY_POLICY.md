# Privacy Policy

Last updated: 3 December 2026. It applies to DLSS Mate 0.3.15 and to every version after it,
unless a later version comes with another policy.

## The short version

**DLSS Mate collects no information about you and sends none.** There is no account, no telemetry,
no usage statistics, no crash reports, no advertisements and no tracking of any kind. Everything
it learns about your computer stays on your computer, in one folder that you can open, read and
delete.

The only time it connects to the internet is to download three sets of files from the people and
the company that make them.

The rest of this page says exactly what it reads, what it keeps and what leaves your computer, so
that you do not have to take this on trust. The code is public at
<https://github.com/tamthaihoangminh/dlss-mate>, and each statement below can be checked in it.
How DLSS Mate may be used is in the [Terms of Service](TERMS_OF_SERVICE.md).

Nothing in the first list below is read before you agree to this page and to the Terms of Service,
which DLSS Mate asks for the first time it starts.

## 1. What it reads on your computer

DLSS Mate reads only what it needs. It does not open your documents, your saves, your browser data
or anything outside the places listed here.

| What is read | Why |
| --- | --- |
| Where Steam is installed: one entry of the Windows registry, `HKCU\Software\Valve\Steam`, then the usual Program Files folders | To find your Steam libraries |
| Steam's list of libraries, `steamapps\libraryfolders.vdf`, and each installed game's `appmanifest_*.acf`: its name and its folder | To list your games |
| In a game's folder: the names of the files in it, up to four folders deep, and the SHA-256 fingerprint of the files DLSS Mate places or would replace | To find the game's real program, and to know what is in the folder |
| A game's program file, read as plain bytes | To show the game's icon. Nothing from the file is loaded or run |
| The names of the graphics cards in the computer | To say whether the card is one DLSS 5 is made for |
| Which programs are running. DLSS Mate keeps only those started from inside a game's folder, with their name and path | So that a game's files are never changed while the game runs |
| Windows' verdict on the digital signature of a file | To confirm that NVIDIA's files come from NVIDIA |
| A folder or a file that you choose yourself in a Windows window | To add a game by hand, or to choose a DLSS 5 file |
| DLSS Mate's own files, in the folder described below | Its settings, its records and its downloads |

This is in `src/main/core/`: `steam.ts`, `games.ts`, `icon.ts`, `graphicsCard.ts`,
`processGuard.ts` and `signature.ts`.

## 2. What it keeps on your computer

Everything is in one folder: `%APPDATA%\DLSS Mate`. The **Open folder** button on the Settings
page opens it.

| What | What it holds |
| --- | --- |
| `state.json` | Your settings: the theme, and whether the welcome page was seen. The list of your games, with the path to each. For each game DLSS Mate looks after, the files it placed with their fingerprints, and a history of the changes with dates. Which DLSS 5 file is in use, and in which game it was found |
| `downloads\` and `components\` | The downloaded archives of ReShade, NVIDIA Streamline and the RenoDX add-on, and the files taken out of them |
| `library\` | A copy of the DLSS 5 file in use |
| `profiles\` | The settings chosen for each game |
| `backups\` | A copy of every file DLSS Mate replaced in a game, so that the game can be put back |
| `logs\main.log` | A plain-text log of what the app did: actions, file paths and error codes. Never the contents of a file. Never sent anywhere. It starts again once it has grown past 2 MB |
| The other files in the folder | Working files of Electron, the framework the app is built on: caches and settings of its built-in browser engine. The page loads nothing from outside the app, so they hold nothing from the internet |

None of this is encrypted, and none of it leaves the folder unless you copy it yourself.

The log is the one thing you may choose to share: when you report a problem, the README asks for
it. Look at it first. It holds the paths of your games, which include your Windows user name, and
nothing else about you.

## 3. What leaves your computer

Downloads, and nothing else. When DLSS Mate first needs its files, it downloads:

| From | What |
| --- | --- |
| <https://reshade.me/> | ReShade 6.8.0, with add-on support |
| <https://github.com/NVIDIA-RTX/Streamline> | NVIDIA Streamline 2.14.16 |
| <https://github.com/RankFTW/rhi-repo> | The RenoDX DLSS add-on, SF.261025.0009 |

The exact addresses are in `resources/components.json`. Each download goes over HTTPS, follows at
most five redirects, and is checked against a SHA-256 fingerprint fixed in the app before any of
it is used.

As with any download, the server that answers sees the request: the file asked for, and your IP
address. Nothing else is sent. No name, no list of games, no identifier: DLSS Mate has no
identifier to send, because it never makes one.

Two more things, said plainly:

- **Windows may go online to check a signature.** When DLSS Mate asks Windows whether a file is
  signed by NVIDIA, Windows does the check, and Windows may ask the organisation that issued the
  certificate whether it is still valid. Windows does that for any signed file. The question is
  about the certificate, and nothing of yours is in it.
- **A link opens in your browser only when you click it.** The site then sees what it would see if
  you had typed its address yourself. DLSS Mate opens links to four sites only: github.com,
  reshade.me, www.nvidia.com and developer.nvidia.com.

## 4. What it never does

- It has no account and no sign-in.
- It has no telemetry, no usage statistics and no analytics.
- It sends no crash reports.
- It does not check for updates.
- It shows no advertisements, sets no cookies and tracks nothing.
- It uploads nothing. Not a file, not a fingerprint, not a name.

The project treats "anything that would make the app send data somewhere" as a security problem.
If you ever see DLSS Mate make a request that this page does not describe, please report it the
private way [SECURITY.md](SECURITY.md) describes.

## 5. How to check this for yourself

- `src/main/core/download.ts` is the only place in the app that makes a request, and it is used
  for the three downloads above and nothing else.
- The page cannot reach the network at all: every request it tries is refused unless it is for the
  app's own files.
- `npm run check:package -- --live` starts the finished app and confirms that not one byte comes
  in from outside, and that the page can reach nothing. Anyone can run it.

## 6. Other software inside a game

Once the files are in a game's folder, ReShade, the RenoDX add-on, NVIDIA Streamline and the DLSS
5 file run inside the game. NVIDIA and other people make them. This policy does not cover them.
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) says what each one is and where it comes from,
with a link to its maker.

## 7. Deleting everything

1. Use *Remove* on each game. That puts the games back.
2. Uninstall DLSS Mate. Its data folder stays, with the copies of replaced files.
3. Delete `%APPDATA%\DLSS Mate` yourself, when you are sure you will not need those copies.

After that, nothing of DLSS Mate is left on your computer.

## 8. Changes

If a version ever reads, keeps or sends anything else, this page will say so and the date at the
top will change. The version of this page that was published when you downloaded the app applies
to that copy. The history of the file on GitHub shows every earlier version.

## 9. Open code, written with AI

The whole source code is public, so every statement above can be checked in it. Much of the code,
and many of the words on this page, were written with the help of an AI model, GLM-5.4 from Z.ai.
The maintainer guided that work, ran the tests and tried the result on a real computer. Code
written this way can hold mistakes. That is one more reason the code is there for anyone to read,
and to change for themselves when they find a mistake.

## 10. Questions

DLSS Mate is a hobby project and is not maintained, so there is nobody to ask. The README at
<https://github.com/tamthaihoangminh/dlss-mate> says what the app does and what it never does, and
the code is there to read.
