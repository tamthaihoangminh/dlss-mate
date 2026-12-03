import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PowerShellRunner } from "../src/main/core/powershell";
import { findSteamFolder, readSteamGames, STEAM_FOLDER_VARIABLE } from "../src/main/core/steam";

const noRegistry: PowerShellRunner = async () => ({ exitCode: 0, stdout: "", stderr: "" });

function manifest(appId: string, name: string, installdir: string): string {
  return ['"AppState"', "{", `\t"appid"\t\t"${appId}"`, `\t"name"\t\t"${name}"`, `\t"installdir"\t\t"${installdir}"`, '\t"UserConfig"', "\t{", '\t\t"steamcontrollertemplateindex"\t"4"', "\t}", "}", ""].join(
    "\r\n",
  );
}

describe("Steam libraries", () => {
  let root: string;
  let steam: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-steam-"));
    steam = join(root, "Steam");
    const apps = join(steam, "steamapps");
    await mkdir(join(apps, "common", "BeamNG.drive"), { recursive: true });
    await mkdir(join(apps, "common", "Steamworks Common Redistributables"), { recursive: true });
    await writeFile(
      join(apps, "libraryfolders.vdf"),
      ['"libraryfolders"', "{", '\t"0"', "\t{", `\t\t"path"\t\t"${steam.replaceAll("\\", "\\\\")}"`, '\t\t"label"\t\t""', '\t\t"apps"', "\t{", '\t\t\t"228980"\t\t"128606066"', '\t\t\t"284160"\t\t"56074473481"', '\t\t\t"10"\t\t"1"', "\t\t}", "\t}", "}", ""].join(
        "\r\n",
      ),
    );
    await writeFile(join(apps, "appmanifest_284160.acf"), manifest("284160", "BeamNG.drive", "BeamNG.drive"));
    await writeFile(join(apps, "appmanifest_228980.acf"), manifest("228980", "Steamworks Common Redistributables", "Steamworks Common Redistributables"));
    await writeFile(join(apps, "appmanifest_10.acf"), manifest("10", "Uninstalled Game", "Uninstalled Game"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("lists a game with the folder it is really in", async () => {
    expect(await readSteamGames(steam)).toEqual([{ appId: "284160", name: "BeamNG.drive", installDir: join(steam, "steamapps", "common", "BeamNG.drive") }]);
  });

  it("leaves out Steam's own helper packages and games that are not there", async () => {
    const games = await readSteamGames(steam);
    expect(games.map((game) => game.appId)).toEqual(["284160"]);
  });

  it("returns nothing when Steam lists no libraries", async () => {
    await rm(join(steam, "steamapps"), { recursive: true, force: true });
    expect(await readSteamGames(steam)).toEqual([]);
  });

  it("finds Steam through its registry entry", async () => {
    const registry: PowerShellRunner = async () => ({ exitCode: 0, stdout: JSON.stringify({ path: steam.replaceAll("\\", "/") }), stderr: "" });
    expect(await findSteamFolder(registry)).toBe(steam);
  });

  it("finds Steam in its usual place when the registry says nothing", async () => {
    const previous = process.env["ProgramFiles(x86)"];
    process.env["ProgramFiles(x86)"] = root;
    try {
      expect(await findSteamFolder(noRegistry)).toBe(steam);
    } finally {
      restore("ProgramFiles(x86)", previous);
    }
  });

  it("looks only where it is told to, when a Steam folder is given", async () => {
    const previous = process.env[STEAM_FOLDER_VARIABLE];
    // The registry points at another folder than the one given.
    const registryPointingSomewhereElse: PowerShellRunner = async () => ({ exitCode: 0, stdout: JSON.stringify({ path: join(root, "elsewhere") }), stderr: "" });
    try {
      process.env[STEAM_FOLDER_VARIABLE] = steam;
      expect(await findSteamFolder(noRegistry)).toBe(steam);
      expect(await findSteamFolder(registryPointingSomewhereElse)).toBe(steam);
      // Given a folder that is no Steam library, it finds no Steam at all, even though one is installed.
      process.env[STEAM_FOLDER_VARIABLE] = join(root, "not-steam");
      expect(await findSteamFolder(registryPointingSomewhereElse)).toBeNull();
    } finally {
      if (previous === undefined) delete process.env[STEAM_FOLDER_VARIABLE];
      else process.env[STEAM_FOLDER_VARIABLE] = previous;
    }
  });

  it("says so when there is no Steam", async () => {
    const previous86 = process.env["ProgramFiles(x86)"];
    const previous = process.env["ProgramFiles"];
    process.env["ProgramFiles(x86)"] = join(root, "nowhere");
    process.env["ProgramFiles"] = join(root, "nowhere");
    try {
      expect(await findSteamFolder(noRegistry)).toBeNull();
    } finally {
      restore("ProgramFiles(x86)", previous86);
      restore("ProgramFiles", previous);
    }
  });
});


function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
