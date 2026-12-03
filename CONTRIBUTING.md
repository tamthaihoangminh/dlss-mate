# Changing the code

DLSS Mate is a hobby project and is not maintained. Issues and pull requests are not expected:
none are answered, and none are merged. The code is here under the MIT licence for anyone to
change for themselves, with or without a coding assistant.

This page is for that person. DLSS Mate changes files in other people's games, so the bar is not
only "does it work" but also "can it be trusted". This page says what that means in practice.

## Before you start

- Make your own copy of the code (GitHub calls this a fork), and keep your changes there.
- Security problems are not reported in public. See [SECURITY.md](SECURITY.md).

## Setting up

You need Windows 10 or 11 and Node.js 22.12 or later.

```sh
npm ci
node node_modules/electron/install.js   # fetches the Electron runtime once
npm run dev                             # starts the app and reloads on save
```

## What a change has to pass

Run all of these before you build an installer from your copy. GitHub runs the same checks on
every push to the main branch of the original.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

For a change to packaging, also run `npm run dist` and then `npm run check:package -- --live`,
which starts the packaged app on a scratch data folder and tries a list of things a hostile
page would try.

## Rules of the road

- **Nothing is lost.** Never overwrite, delete or replace a file in a game folder without a
  way to put it back, and without a test that proves it.
- **Nothing is trusted because of its name.** A file is what it claims to be only when its
  SHA-256 matches the one pinned in `resources/components.json`, or, for NVIDIA's files, when
  Windows confirms NVIDIA's signature.
- **The app never decides for the user.** When a game needs a decision, the app asks and
  changes nothing until it is answered.
- **The DLSS 5 file is never downloaded or included.** NVIDIA ships it inside games and does
  not offer it on its own. Do not add a download of it, from anywhere.
- **The page has no powers.** It sends named requests, the main process checks each one against
  its rule, and the page gets no access to Node, to Electron, or to the network. A new request
  needs a rule in `src/shared/contracts.ts`.
- **Say it plainly.** Words in the app are for someone who knows that the graphics card draws
  games, and nothing more. One idea per sentence, no jargon without a short explanation.

## Changing a component version

Everything DLSS Mate places is listed in `resources/components.json`, with where it comes from
and the SHA-256 of the archive and of every file inside it. To move to a new version, work out
the hashes yourself from the publisher's release, then prove that the reader agrees:

```sh
DLSSMATE_LIVE_ARCHIVES="C:\path\to\the\downloads" npx vitest run tests/live-archives.test.ts
```

## Commit messages

A short line in the present tense that says what changed, for example "Keep the record of
games added by hand when Steam is scanned". More lines only when the why is not obvious.
