# Security policy

DLSS Mate places files next to games and is meant for people who have reason to be careful
about what they run. It is a hobby project and is not maintained, but if you find a way to make
it do something it should not, please say so, so that it can be written down before it is talked
about in public.

## Reporting a problem

Use the repository's private vulnerability reporting on GitHub ("Security" tab, "Report a
vulnerability"). If that is not available to you, do not describe the problem in public.

Please include what version you looked at, what goes wrong, and how to reproduce it. You can
expect an answer within a week. A fix is not promised: a report helps everyone who reads the
code, and the next release may include a fix.

## What counts

- DLSS Mate placing, replacing or deleting a file in a game folder that it should not touch.
- A file being accepted without the check it is supposed to get: the pinned SHA-256, or, for
  NVIDIA's files, Windows confirming NVIDIA's signature.
- A way for the page to reach the network, the file system outside its own folder, Node, or
  Electron.
- A request that reaches the main process without being checked against its rule.
- Anything that would make the app send data somewhere.

## Out of scope

- The installer being unsigned: that is known and written in the README. It changes when a
  code-signing certificate is bought.
- A game banning an account because files in its folder changed. The app warns about
  anti-cheat systems and asks the user to use DLSS 5 offline only in such games.
- Problems in ReShade, the RenoDX add-on or NVIDIA's files themselves. They are not part of
  this project, and they are only ever downloaded from their publishers.

## Supported versions

None. DLSS Mate is a hobby project and is not maintained. Only the latest release should be run.
