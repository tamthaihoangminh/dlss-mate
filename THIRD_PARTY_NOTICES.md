# Third-party notices

DLSS Mate is a small program of its own. It depends on the work below, and is grateful for it.

DLSS Mate is not affiliated with NVIDIA. DLSS is a trademark of NVIDIA Corporation.
"ReShade" is a project of crosire. "RenoDX" is a project of its own community.

## 1. Components that DLSS Mate downloads when you install a game

None of these is included in DLSS Mate or in its installer. Each is downloaded from its
publisher the first time it is needed, and checked against the SHA-256 pinned in
[`resources/components.json`](resources/components.json) before any of it is used.

| Component | Version | Publisher | Source | Licence |
| --- | --- | --- | --- | --- |
| ReShade, with add-on support | 6.8.0 | crosire and contributors | <https://reshade.me/> | BSD-3-Clause |
| NVIDIA Streamline | 2.14.16 | NVIDIA Corporation | <https://github.com/NVIDIA-RTX/Streamline/releases/tag/v2.14.16> | MIT, Copyright (c) 2023 NVIDIA Corporation |
| RenoDX DLSS add-on | SF 26.1025.0009 | RenoDX community, distributed by the RHI project | <https://github.com/RankFTW/rhi-repo/releases/tag/renodx-dlss-SF-26.1025.0009> | MIT (RenoDX project) |

Notes on these:

- **ReShade and the add-on are not digitally signed.** For them, DLSS Mate's guarantee is
  the pinned hash and nothing more. The app says so on its Settings page.
- **The NVIDIA Streamline files are signed by NVIDIA Corporation**, and DLSS Mate asks
  Windows to confirm that signature for every one of them before it is used.
- NVIDIA's Streamline archive also contains third-party notices of its own
  (`3rd-party-licenses.md`) and separate licence texts for some of its parts. Those apply to
  NVIDIA's software, not to DLSS Mate.
- The add-on's archive carries no licence file. The RenoDX project publishes its source under
  the MIT licence.

## 2. Screenshots of a game in the page

The welcome page shows three views of Red Dead Redemption 2, each twice: with DLSS 5 switched
off, and switched on. They are screenshots taken in the game by the maker of DLSS Mate on
3 December 2026, in its photo mode, with the camera held still and DLSS 5 switched off for one
picture and on for the other.

What ships is six pictures in `src/renderer/src/assets/`: `rdr2-station-off.jpg`,
`rdr2-station-on.jpg`, `rdr2-street-off.jpg`, `rdr2-street-on.jpg`, `rdr2-church-off.jpg` and
`rdr2-church-on.jpg`. Each is cut to the wide shape of the picture on the page and saved as a
JPEG, 1920 by 840 from the 1920 by 1080 of the picture inside a 1920 by 1200 screenshot, the rest
of which is black. Nothing else was changed: no colour, no sharpness, no retouching.

Red Dead Redemption 2 is a game by Rockstar Games, and its art belongs to Rockstar Games.

## 3. The DLSS 5 file

DLSS Mate never downloads the DLSS 5 file (`nvngx_dlssnr.dll`) and never includes it.
NVIDIA ships it inside games and does not offer it on its own. DLSS Mate accepts a copy only
when Windows confirms a valid signature of NVIDIA Corporation on it, and keeps a copy of that
file in its own data folder. It remains NVIDIA's software under NVIDIA's terms.

## 4. Software built into DLSS Mate

These are open-source libraries that the app is built from. Their full licence texts are in
the source packages of each project.

| Library | Used for | Licence |
| --- | --- | --- |
| [Electron](https://github.com/electron/electron) 45.4.1 | The runtime the app runs on. Ships with Chromium, under BSD-style licences. | MIT |
| [React](https://github.com/react/react) and React DOM 19.3 | The interface. | MIT |
| [Radix UI primitives](https://github.com/radix-ui/primitives) 1.x | Dialog, select, switch, slot. | MIT |
| [Zod](https://github.com/colinhacks/zod) 4.6 | Checking every request against its rule. | MIT |
| [Zustand](https://github.com/pmndrs/zustand) 5.1 | The interface's state. | MIT |
| [lucide](https://github.com/lucide-icons/lucide) 1.79 | The icons. | ISC |
| [clsx](https://github.com/lukeed/clsx) 2.1, [tailwind-merge](https://github.com/dcastil/tailwind-merge) 3.7 | Class names. | MIT |
| [class-variance-authority](https://github.com/joe-bell/cva) 0.7 | Button variants. | Apache-2.0 |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) 4.3 | Styling, at build time. | MIT |
| [Geist](https://github.com/vercel/geist-font) and [Geist Mono](https://github.com/vercel/geist-font) by Vercel, in the [Fontsource](https://github.com/fontsource/font-files) variable build 5.3 | The two typefaces, shipped with the app. | SIL Open Font License 1.1 |

## 5. Tools used to build and check DLSS Mate

Not part of the app: [electron-vite](https://github.com/alex8088/electron-vite),
[Vite](https://github.com/vitejs/vite), [electron-builder](https://github.com/electron-userland/electron-builder),
[TypeScript](https://github.com/microsoft/TypeScript) (Apache-2.0), [Vitest](https://github.com/vitest-dev/vitest),
[ESLint](https://github.com/eslint/eslint) and typescript-eslint. All MIT unless noted.
