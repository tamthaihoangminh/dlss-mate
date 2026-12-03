import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";
import { isDirectory, pathExists } from "./fsx";
import { parseJsonOutput, type PowerShellRunner } from "./powershell";
import { asObject, asString, parseVdf } from "./vdf";

export interface SteamGame {
  appId: string;
  name: string;
  installDir: string;
}

const REDISTRIBUTABLE = /redistributable|steamworks common/i;

const STEAM_PATH_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$p = (Get-ItemProperty -Path 'HKCU:\\Software\\Valve\\Steam').SteamPath
if ($p) { [pscustomobject]@{ path = $p } | ConvertTo-Json -Compress }
`;

/** When this is set, DLSS Mate looks in that one Steam folder and nowhere else. It exists so
 * that a copy used for testing can be kept away from the real games on a computer. */
export const STEAM_FOLDER_VARIABLE = "DLSS_MATE_STEAM_FOLDER";

/** Finds the Steam folder through its own registry entry, then through the usual install locations. */
export async function findSteamFolder(run: PowerShellRunner): Promise<string | null> {
  const fixed = process.env[STEAM_FOLDER_VARIABLE];
  if (fixed) return (await isDirectory(join(fixed, "steamapps"))) ? normalize(fixed) : null;
  const result = await run(STEAM_PATH_SCRIPT, {}, 15_000);
  const fromRegistry = parseJsonOutput<{ path?: unknown }>(result)?.path;
  const candidates: string[] = [];
  if (typeof fromRegistry === "string" && fromRegistry.length > 1) candidates.push(fromRegistry);
  const programFiles86 = process.env["ProgramFiles(x86)"] ?? "";
  const programFiles = process.env["ProgramFiles"] ?? "";
  if (programFiles86) candidates.push(join(programFiles86, "Steam"));
  if (programFiles) candidates.push(join(programFiles, "Steam"));
  for (const candidate of candidates) {
    if (await isDirectory(join(candidate, "steamapps"))) return normalize(candidate);
  }
  return null;
}

/** Lists the installed games of every Steam library on this machine. */
export async function readSteamGames(steamFolder: string): Promise<SteamGame[]> {
  const libraryFile = join(steamFolder, "steamapps", "libraryfolders.vdf");
  if (!(await pathExists(libraryFile))) return [];
  const libraries = asObject(parseVdf(await readFile(libraryFile, "utf8")).libraryfolders);
  if (!libraries) return [];

  const games: SteamGame[] = [];
  for (const value of Object.values(libraries)) {
    const library = asObject(value);
    const libraryPath = library ? asString(library.path) : null;
    const apps = library ? asObject(library.apps) : null;
    if (!library || !libraryPath || !apps) continue;
    const steamApps = join(libraryPath, "steamapps");
    for (const appId of Object.keys(apps)) {
      if (!/^\d+$/.test(appId)) continue;
      let state: ReturnType<typeof asObject>;
      try {
        state = asObject(parseVdf(await readFile(join(steamApps, `appmanifest_${appId}.acf`), "utf8")).AppState);
      } catch {
        state = null;
      }
      if (!state) continue;
      const installdir = asString(state.installdir);
      const name = asString(state.name) ?? `Steam app ${appId}`;
      // Steam puts every game of a library in its "common" folder, under the name in the manifest.
      // Its own helper packages are listed next to the games, but hold no game.
      const installDir = installdir ? join(steamApps, "common", installdir) : null;
      if (!installDir || REDISTRIBUTABLE.test(name) || !(await isDirectory(installDir))) continue;
      games.push({ appId, name, installDir });
    }
  }
  return games.sort((a, b) => a.name.localeCompare(b.name));
}
