import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FILES_CHANGED_TEXT, FOLDER_MISSING_TEXT, NEEDS_PROGRAM_TEXT, type Installation } from "../src/shared/types";
import type { FoundFile } from "../src/main/core/fsx";
import {
  buildGameView,
  detectAntiCheat,
  detectDlss,
  findExeCandidates,
  gameIdFor,
  inspectDisk,
  rankExeCandidates,
  withGuessedExe,
} from "../src/main/core/games";
import { sha256Buffer, sha256File } from "../src/main/core/hash";

function found(name: string, parentDir: string, bytes: number): FoundFile {
  return { name, parentDir, path: join(parentDir, name), bytes };
}

describe("guessing which program is the game", () => {
  it("puts the real game before its launcher and helper programs", () => {
    const dir = "C:\\Games\\My Game";
    const ranked = rankExeCandidates(
      [
        found("Launcher.exe", dir, 1_000_000),
        found("MyGame.exe", dir, 3_000_000),
        found("MyGame-Win64-Shipping.exe", join(dir, "Binaries", "Win64"), 5_000_000),
        found("crash_reporter.exe", dir, 4_000_000),
        found("UE4PrereqSetup_x64.exe", dir, 4_000_000),
      ],
      "My Game",
    );
    expect(ranked.map((file) => file.name)).toEqual(["MyGame-Win64-Shipping.exe", "MyGame.exe", "crash_reporter.exe", "UE4PrereqSetup_x64.exe", "Launcher.exe"]);
  });

  it("prefers the program named after the game over a bigger helper", () => {
    const dir = "C:\\Games\\ABZU";
    expect(rankExeCandidates([found("abzu.exe", dir, 2_000_000), found("helper.exe", dir, 9_000_000)], "ABZU")[0]?.name).toBe("abzu.exe");
  });
});

describe("looking at a game folder", () => {
  let root: string;
  let game: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-games-"));
    game = join(root, "BeamNG.drive");
    await mkdir(join(game, "Bin64"), { recursive: true });
    await mkdir(join(game, "redist"));
    await mkdir(join(game, ".hidden"));
    await writeFile(join(game, "Bin64", "BeamNG.drive.exe"), Buffer.alloc(600 * 1024));
    await writeFile(join(game, "redist", "vcredist_x64.exe"), Buffer.alloc(2_000_000));
    await writeFile(join(game, "tiny.exe"), Buffer.alloc(100 * 1024));
    await writeFile(join(game, ".hidden", "hidden.exe"), Buffer.alloc(2_000_000));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("finds the programs that could be the game, big enough and not in a redistributable folder", async () => {
    expect((await findExeCandidates(game, "BeamNG.drive")).map((file) => file.name)).toEqual(["BeamNG.drive.exe"]);
    expect(await findExeCandidates(join(root, "not-there"), "x")).toEqual([]);
  });

  it("names the anti-cheat systems it can see", async () => {
    await mkdir(join(game, "EasyAntiCheat"));
    await writeFile(join(game, "EasyAntiCheat", "easyanticheat_x64.dll"), "x");
    await mkdir(join(game, "BattlEye"));
    await writeFile(join(game, "BattlEye", "BEService.exe"), "x");
    await writeFile(join(game, "Bin64", "nvngx_dlss.dll"), "x");
    expect(await detectAntiCheat(game)).toEqual(["BattlEye", "EasyAntiCheat"]);
  });

  it("sees whether a game brings DLSS of its own", async () => {
    expect(await detectDlss(join(game, "Bin64"))).toBe(false);
    await writeFile(join(game, "Bin64", "nvngx_dlss.dll"), "x");
    expect(await detectDlss(join(game, "Bin64"))).toBe(true);
    expect(await detectDlss(game)).toBe(false);
  });

  it("tells our files from someone else's by their content, not their name", async () => {
    const ours = Buffer.from("the file DLSS Mate installs");
    const theirs = Buffer.from("another ReShade");
    await writeFile(join(game, "Bin64", "dxgi.dll"), ours);
    await writeFile(join(game, "Bin64", "sl.dlss.dll"), theirs);
    const expected = [
      { name: "dxgi.dll", sha256: sha256Buffer(ours) },
      { name: "sl.dlss.dll", sha256: sha256Buffer(ours) },
      { name: "sl.interposer.dll", sha256: sha256Buffer(ours) },
    ];
    expect(await inspectDisk(join(game, "Bin64"), expected)).toEqual({ ours: ["dxgi.dll"], foreign: ["sl.dlss.dll"] });
  });

  it("gives a game an id that stays the same, whatever the case of its folder", () => {
    expect(gameIdFor("steam", "284160")).toBe("steam-284160");
    expect(gameIdFor("manual", "C:\\Games\\BeamNG.drive")).toBe(gameIdFor("manual", "c:\\games\\beamng.drive"));
    expect(gameIdFor("manual", "C:\\Games\\BeamNG.drive")).toMatch(/^manual-[0-9a-f]{16}$/);
    expect(gameIdFor("manual", "C:\\Games\\Other")).not.toBe(gameIdFor("manual", "C:\\Games\\BeamNG.drive"));
  });

  it("fills in a guessed program, and leaves it empty when there is none", async () => {
    const base = { id: "g", name: "BeamNG.drive", source: "manual" as const, installDir: game, exeDir: "", exeName: "" };
    expect(await withGuessedExe(base)).toMatchObject({ exeDir: join(game, "Bin64"), exeName: "BeamNG.drive.exe" });
    // A program the user chose by hand is kept.
    const chosen = await withGuessedExe({ ...base, exeDir: game, exeName: "tiny.exe" });
    expect(chosen).toMatchObject({ exeDir: game, exeName: "tiny.exe" });
    expect(await withGuessedExe({ ...base, installDir: join(root, "gone") })).toMatchObject({ exeDir: "", exeName: "" });
  });

  it("shows a game as installed, detected, updatable, or needing attention, from what is on disk", async () => {
    const bin64 = join(game, "Bin64");
    const record = { id: "g", name: "BeamNG.drive", source: "manual" as const, installDir: game, exeDir: bin64, exeName: "BeamNG.drive.exe" };
    const pinned = sha256Buffer(Buffer.from("pinned"));
    const wanted = [
      { name: "dxgi.dll", sha256: pinned },
      { name: "nvngx_dlssnr.dll", sha256: sha256Buffer(Buffer.from("renderer")) },
    ];
    const hashOf = (path: string) => sha256File(path);
    const view = (installations: Record<string, Installation> = {}, current = wanted) => buildGameView(record, installations, current, hashOf);

    const fresh = await view();
    expect(fresh).toMatchObject({ status: "not-installed", outdated: [], managed: false, hasDlss: false });

    // A game that brings DLSS of its own is shown as such, so the page can say which hook method is used.
    await writeFile(join(bin64, "nvngx_dlss.dll"), "x");
    expect((await view()).hasDlss).toBe(true);

    // A library of another version on its own is no reason to call a game updatable.
    await writeFile(join(bin64, "dxgi.dll"), "someone else's");
    expect(await view()).toMatchObject({ status: "not-installed", outdated: [] });

    // With the add-on and the DLSS 5 file there, it is a DLSS 5 install nobody manages yet.
    await writeFile(join(bin64, "renodx-dlss.addon64"), "addon");
    await writeFile(join(bin64, "nvngx_dlssnr.dll"), "renderer");
    expect(await view()).toMatchObject({ status: "update", outdated: ["dxgi.dll"] });
    await writeFile(join(bin64, "dxgi.dll"), "pinned");
    expect(await view()).toMatchObject({ status: "detected", outdated: [] });

    // For a game it manages, the record says what is there, and nothing is read from disk.
    const installation: Installation = {
      gameId: "g",
      exeDir: bin64,
      hookMode: "upscaled",
      installedAt: "2026-11-24T12:00:00.000Z",
      files: [{ name: "dxgi.dll", component: "reshade", sha256: pinned, bytes: 6, kind: "binary" }],
      componentVersions: {},
      history: [],
      acknowledgedAntiCheat: false,
    };
    expect(await view({ g: installation })).toMatchObject({ status: "installed", managed: true, outdated: [] });
    expect(await view({ g: { ...installation, lastVerifyOk: true } })).toMatchObject({ status: "verified" });
    expect(await view({ g: { ...installation, lastVerifyOk: false } })).toMatchObject({ status: "attention", statusText: FILES_CHANGED_TEXT });
    await rm(join(bin64, "dxgi.dll"));
    expect(await view({ g: installation })).toMatchObject({ status: "installed" });

    // A newer DLSS 5 file, or a newer add-on, makes the game updatable without looking at the disk.
    const newer = [{ name: "dxgi.dll", sha256: sha256Buffer(Buffer.from("a newer add-on")) }];
    expect(await view({ g: installation }, newer)).toMatchObject({ status: "update", outdated: ["dxgi.dll"] });

    expect((await buildGameView({ ...record, exeDir: "", exeName: "" }, {}, wanted, hashOf)).statusText).toBe(NEEDS_PROGRAM_TEXT);
    expect((await buildGameView({ ...record, installDir: join(root, "gone") }, {}, wanted, hashOf)).statusText).toBe(FOLDER_MISSING_TEXT);
  });
});
