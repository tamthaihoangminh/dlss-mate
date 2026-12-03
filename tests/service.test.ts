import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApplyResult, ChangeReport, Installation, InstallPlan } from "../src/shared/types";
import { COMPONENT_KEYS } from "../src/main/core/catalog";
import { gameIdFor } from "../src/main/core/games";
import { AppError } from "../src/main/core/errors";
import { isFile } from "../src/main/core/fsx";
import { sha256File } from "../src/main/core/hash";
import { renderSettings, SETTINGS_FILE, withHookMode } from "../src/main/core/service";
import { createHarness, type Harness } from "./helpers/fakes";

const BINARIES = ["dxgi.dll", "sl.common.dll", "sl.dlss.dll", "renodx-dlss.addon64", "nvngx_dlssnr.dll"];
const RENDERER = "nvngx_dlssnr.dll";

async function code(action: () => Promise<unknown>): Promise<string> {
  try {
    await action();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return "no error";
}

async function sha256(path: string): Promise<string | null> {
  return (await sha256File(path))?.sha256 ?? null;
}

function gameOf(h: Harness, gameId: string) {
  const game = h.state.current.games.find((item) => item.id === gameId);
  if (!game) throw new Error("The game is not in the list.");
  return game;
}

function installationOf(h: Harness, gameId: string): Installation {
  const installation = h.state.current.installations[gameId];
  if (!installation) throw new Error("DLSS Mate does not manage this game.");
  return installation;
}

async function statusOf(h: Harness, gameId: string): Promise<string> {
  return (await h.service.snapshot()).games.find((game) => game.id === gameId)?.status ?? "missing";
}

/** The change was made. If the app asked first instead, that is a failure of the test. */
async function done(result: ApplyResult): Promise<ChangeReport> {
  if (result.kind !== "done") {
    throw new Error(`The app asked first: ${result.plan.checks.filter((check) => check.status !== "ok").map((check) => check.message).join(" | ")}`);
  }
  return result.report;
}

/** The app asked first, as the test expects it to. */
function asked(result: ApplyResult): InstallPlan {
  if (result.kind !== "confirm") throw new Error("The app went ahead without asking.");
  return result.plan;
}

/** Puts the exact files DLSS Mate would into a game by hand, as if someone else had. */
async function placePinned(h: Harness, gameId: string, dlssPath?: string): Promise<void> {
  const game = gameOf(h, gameId);
  await h.components.ensureAll();
  for (const key of COMPONENT_KEYS) {
    for (const file of h.catalog.components[key].files) {
      const source = await h.components.sourceOf({ component: key, name: file.output, sha256: file.sha256, signer: file.signer });
      await writeFile(join(game.exeDir, file.output), await readFile(source));
    }
  }
  if (dlssPath) await writeFile(join(game.exeDir, RENDERER), await readFile(dlssPath));
}

describe("the whole of DLSS Mate, in a temporary folder", () => {
  let h: Harness;
  const apply = (gameId: string, confirm = false, acknowledgeAntiCheat = false) => h.service.apply(gameId, confirm, acknowledgeAntiCheat);

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("adds a game by its folder and guesses its program", async () => {
    const game = await h.makeGame("Alpha", true);
    expect(game).toMatchObject({ name: "Alpha", source: "manual", exeName: "Alpha.exe", exeDir: join(h.root, "games", "Alpha", "Bin64") });
    expect((await h.service.snapshot()).games[0]).toMatchObject({ status: "not-installed", hasDlss: true, outdated: [] });
    await expect(h.service.addManualGame(join(h.root, "nowhere"))).rejects.toMatchObject({ code: "folder-missing" });
  });

  it("plans without changing anything, and needs no decision when nothing is in the way", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    const plan = await h.service.plan(game.id);
    expect(plan).toMatchObject({ gameId: game.id, hookMode: "upscaled", blocked: false, oneClick: true, needsAntiCheatAck: false, replaces: [], dlssSource: "library", takeover: false });
    expect(plan.files.map((file) => file.name)).toEqual(BINARIES);
    expect(plan.downloads.map((item) => item.label)).toEqual(["ReShade test", "Streamline test", "RenoDX test"]);
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll"]);
  });

  it("will not install until the DLSS 5 file is there", async () => {
    const game = await h.makeGame("Alpha", true);
    const plan = await h.service.plan(game.id);
    expect(plan.blocked).toBe(true);
    expect(plan.checks.find((check) => check.id === "dlss-file")).toMatchObject({ status: "blocked" });
    // One click opens the window that says what is missing, and never changes anything.
    expect(await h.service.apply(game.id, false, false)).toMatchObject({ kind: "confirm" });
    expect(await code(() => apply(game.id, true))).toBe("install-blocked");
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll"]);
  });

  it("uses the DLSS 5 file a game already has when none is kept yet", async () => {
    const game = await h.makeGame("Alpha", true);
    const own = await h.makeDlssFile(game.exeDir);
    const plan = await h.service.plan(game.id);
    expect(plan).toMatchObject({ blocked: false, oneClick: true, dlssSource: "game" });
    expect(plan.checks.find((check) => check.id === "dlss-file")?.message).toContain("This game already has the DLSS 5 file");
    const report = await done(await apply(game.id));
    expect(report.added).toEqual([...BINARIES.filter((name) => name !== RENDERER), SETTINGS_FILE]);
    // It becomes the file every install uses from now on.
    expect(h.state.current.dlssFile).toMatchObject({ originalPath: own, sourceLabel: "Alpha", version: "310.9.16" });
    expect(await sha256(join(game.exeDir, RENDERER))).toBe(h.state.current.dlssFile?.sha256);
  });

  it("installs with one click, writes safe settings, and records what was there before", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    const report = await done(await apply(game.id));
    expect(report).toMatchObject({ action: "install", added: [...BINARIES, SETTINGS_FILE], replaced: [], dlssVersion: "310.9.16" });

    const installation = installationOf(h, game.id);
    expect(installation.files.map((file) => file.name)).toEqual([...BINARIES, SETTINGS_FILE]);
    expect(installation.history).toHaveLength(1);
    expect(installation.history[0]).toMatchObject({ action: "install", dlssVersion: "310.9.16" });
    // Nothing was there before, so there is nothing to put back.
    expect(installation.history[0]?.changes.every((change) => change.from === null && change.to !== null)).toBe(true);
    expect(await h.service.backupsUsage()).toEqual({ files: 0, bytes: 0 });

    expect(await sha256(join(game.exeDir, "dxgi.dll"))).toBe(h.catalog.components.reshade.files[0]?.sha256);
    expect(await sha256(join(game.exeDir, "sl.dlss.dll"))).toBe(h.catalog.components.streamline.files[1]?.sha256);
    expect(await sha256(join(game.exeDir, RENDERER))).toBe(h.state.current.dlssFile?.sha256);
    expect((await readdir(game.exeDir)).sort()).toEqual(["Alpha.exe", "ReShade.ini", "nvngx_dlss.dll", ...BINARIES].sort());

    const settings = await readFile(join(game.exeDir, SETTINGS_FILE), "utf8");
    expect(settings).toContain("LoadFromDllMain=renodx-dlss.addon64");
    expect(settings).toContain("DirectNeuralRenderingHookStage=2");
    expect(settings.match(/DirectNeuralRenderingExposureMode=0/g)).toHaveLength(2);

    expect(await statusOf(h, game.id)).toBe("verified");
    expect(installationOf(h, game.id)).toMatchObject({ lastVerifyOk: true });
    expect((await h.service.verify(game.id)).ok).toBe(true);
    expect(await statusOf(h, game.id)).toBe("verified");
  });

  it("asks once before using the experimental mode in a game without DLSS", async () => {
    const game = await h.makeGame("Beta", false);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    const plan = asked(await apply(game.id));
    expect(plan.hookMode).toBe("present");
    expect(plan.checks.find((check) => check.id === "hook")).toMatchObject({ status: "warning" });
    await done(await apply(game.id, true));
    expect(await readFile(join(game.exeDir, SETTINGS_FILE), "utf8")).toContain("DirectNeuralRenderingHookStage=3");
  });

  it("asks before touching the game's own files, keeps a copy of them, and puts them back on Remove", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    const own = Buffer.from("the game's own older Streamline library");
    await writeFile(join(game.exeDir, "sl.common.dll"), own);

    const plan = await h.service.plan(game.id);
    expect(plan).toMatchObject({ blocked: false, oneClick: false, replaces: ["sl.common.dll"] });
    expect(plan.checks.find((check) => check.id === "conflicts")?.message).toContain("puts aside 1 file");
    expect(asked(await apply(game.id)).gameId).toBe(game.id);
    expect((await readFile(join(game.exeDir, "sl.common.dll"))).equals(own)).toBe(true);

    const report = await done(await apply(game.id, true));
    expect(report.replaced).toEqual(["sl.common.dll"]);
    expect(await h.service.backupsUsage()).toEqual({ files: 1, bytes: own.length });

    const removed = await h.service.remove(game.id);
    expect(removed.restored).toEqual(["sl.common.dll"]);
    expect(removed.removed).toHaveLength(5);
    expect((await readFile(join(game.exeDir, "sl.common.dll"))).equals(own)).toBe(true);
    expect((await readdir(game.exeDir)).sort()).toEqual(["Alpha.exe", "nvngx_dlss.dll", "sl.common.dll"].sort());
    expect(await h.service.backupsUsage()).toEqual({ files: 0, bytes: 0 });
  });

  it("keeps a settings file from a plain ReShade setup, and puts that ReShade back on Remove", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    const theirs = Buffer.from("another ReShade");
    const settings = "[GENERAL]\nPresetPath=.\\\\MyPreset.ini\n\n[RENODX-DLSS]\nDirectNeuralRenderingHookStage=0\n";
    await writeFile(join(game.exeDir, "dxgi.dll"), theirs);
    await writeFile(join(game.exeDir, SETTINGS_FILE), settings);

    const plan = asked(await apply(game.id));
    expect(plan.replaces).toEqual(["dxgi.dll"]);
    expect(plan.takeover).toBe(false);
    await done(await apply(game.id, true));
    expect(await readFile(join(game.exeDir, SETTINGS_FILE), "utf8")).toBe(settings.replace("HookStage=0", "HookStage=2"));
    expect(installationOf(h, game.id).files.map((file) => file.name)).not.toContain(SETTINGS_FILE);

    const removed = await h.service.remove(game.id);
    expect(removed.restored).toEqual(["dxgi.dll"]);
    expect((await readFile(join(game.exeDir, "dxgi.dll"))).equals(theirs)).toBe(true);
    expect(await readFile(join(game.exeDir, SETTINGS_FILE), "utf8")).toBe(settings.replace("HookStage=0", "HookStage=2"));
  });

  it("takes over a DLSS 5 install that was made by hand without asking, and takes it all out again", async () => {
    const game = await h.makeGame("Alpha", true);
    const own = await h.makeDlssFile(game.exeDir);
    const settings = "[RENODX-DLSS]\nDirectNeuralRenderingHookStage=2\n";
    await writeFile(join(game.exeDir, SETTINGS_FILE), settings);
    await placePinned(h, game.id, own);

    expect(await statusOf(h, game.id)).toBe("detected");
    expect((await h.service.plan(game.id))).toMatchObject({ oneClick: true, takeover: true, replaces: [] });
    const report = await done(await apply(game.id));
    expect(report).toMatchObject({ action: "install", takeover: true, added: [], replaced: [] });
    expect(installationOf(h, game.id).history[0]).toMatchObject({ takeover: true, updated: 0 });
    expect(installationOf(h, game.id).files.map((file) => file.name)).toEqual([...BINARIES, SETTINGS_FILE]);
    // Every file is named once: the five that were there, and the settings file that came with them.
    expect(installationOf(h, game.id).history[0]?.changes).toHaveLength(6);
    expect((await h.service.verify(game.id)).ok).toBe(true);

    const removed = await h.service.remove(game.id);
    expect(removed.removed.sort()).toEqual([...BINARIES, SETTINGS_FILE].sort());
    expect(removed.restored).toEqual([]);
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll"]);
    expect(await readFile(join(h.dataDir, "profiles", game.id, SETTINGS_FILE), "utf8")).toBe(settings);
  });

  it("stops looking after a game without touching a file in its folder", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await done(await apply(game.id));
    const before = (await readdir(game.exeDir)).sort();

    expect(await h.service.release(game.id)).toEqual({ gameId: game.id });
    expect(h.state.current.installations[game.id]).toBeUndefined();
    expect((await readdir(game.exeDir)).sort()).toEqual(before);
    // DLSS 5 is still in the game and current, so DLSS Mate can take it over again.
    expect(await statusOf(h, game.id)).toBe("detected");
    await expect(h.service.release(game.id)).rejects.toThrow();
  });

  it("updates a hand-made install that has older files, and puts back only what was the game's own", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await placePinned(h, game.id, await h.makeDlssFile(join(h.root, "hand-made"), "310.9.10"));
    const older = Buffer.from("an older add-on, put there by hand");
    // A library the game shipped itself, of another version than the pinned one.
    const own = Buffer.from("the game's own older Streamline library");
    await writeFile(join(game.exeDir, "sl.common.dll"), own);
    await writeFile(join(game.exeDir, "renodx-dlss.addon64"), older);

    const view = (await h.service.snapshot()).games[0];
    expect(view).toMatchObject({ status: "update", outdated: ["sl.common.dll", "renodx-dlss.addon64", RENDERER] });
    const report = await done(await apply(game.id));
    expect(report.replaced.sort()).toEqual(["sl.common.dll", "renodx-dlss.addon64", RENDERER].sort());
    expect(installationOf(h, game.id).history[0]).toMatchObject({ takeover: true, updated: 3 });
    expect(await sha256(join(game.exeDir, "renodx-dlss.addon64"))).toBe(h.catalog.components.addon.files[0]?.sha256);
    // The DLSS 5 files of that install are gone for good once they are replaced. The game's own library is kept.
    expect(await h.service.backupsUsage()).toEqual({ files: 1, bytes: own.length });

    const removed = await h.service.remove(game.id);
    expect(removed.restored).toEqual(["sl.common.dll"]);
    expect(removed.removed.sort()).toEqual([...BINARIES.filter((name) => name !== "sl.common.dll"), SETTINGS_FILE].sort());
    expect((await readFile(join(game.exeDir, "sl.common.dll"))).equals(own)).toBe(true);
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll", "sl.common.dll"]);
  });

  it("updates a game to a newer DLSS 5 file, keeps the old one, and puts it back on Restore", async () => {
    const game = await h.makeGame("Alpha", true);
    const older = await h.makeDlssFile(join(h.root, "older"), "310.9.16");
    await h.service.setDlssFile(older);
    await done(await apply(game.id));
    const olderHash = await sha256(older);

    const newer = await h.makeDlssFile(join(h.root, "newer"), "310.9.20");
    await h.service.setDlssFile(newer);
    expect(await statusOf(h, game.id)).toBe("update");
    expect((await h.service.snapshot()).games[0]?.outdated).toEqual([RENDERER]);

    const report = await done(await apply(game.id));
    expect(report).toMatchObject({ action: "update", added: [], replaced: [RENDERER], dlssVersion: "310.9.20" });
    expect(await sha256(join(game.exeDir, RENDERER))).toBe(await sha256(newer));
    expect(await h.service.backupsUsage()).toMatchObject({ files: 1 });
    expect(await isFile(join(h.dataDir, "backups", olderHash ?? "none", RENDERER))).toBe(true);
    expect(installationOf(h, game.id).history.map((entry) => [entry.action, entry.dlssVersion])).toEqual([
      ["install", "310.9.16"],
      ["update", "310.9.20"],
    ]);
    expect(await statusOf(h, game.id)).toBe("verified");

    const reverted = await h.service.revert(game.id);
    expect(reverted).toEqual({ gameId: game.id, restored: [RENDERER], removed: [], leftAlone: [] });
    expect(await sha256(join(game.exeDir, RENDERER))).toBe(olderHash);
    expect(installationOf(h, game.id).history).toHaveLength(1);
    // The old version is in its place again, so the copy of it is not needed any more.
    expect(await h.service.backupsUsage()).toEqual({ files: 0, bytes: 0 });
    expect(await statusOf(h, game.id)).toBe("update");
    expect((await h.service.verify(game.id)).ok).toBe(true);
  });

  it("leaves a file alone on Restore when it changed since, and says so", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "older"), "310.9.16"));
    await done(await apply(game.id));
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "newer"), "310.9.20"));
    await done(await apply(game.id));
    await writeFile(join(game.exeDir, RENDERER), "changed by someone");

    const reverted = await h.service.revert(game.id);
    expect(reverted).toMatchObject({ restored: [], leftAlone: [RENDERER] });
    expect(await readFile(join(game.exeDir, RENDERER), "utf8")).toBe("changed by someone");
  });

  it("undoes an install itself when it is the only change, which is the same as Remove", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await done(await apply(game.id));
    const report = await h.service.revert(game.id);
    expect(report.removed.sort()).toEqual([...BINARIES, SETTINGS_FILE].sort());
    expect(h.state.current.installations).toEqual({});
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll"]);
    expect(await code(() => h.service.revert(game.id))).toBe("not-installed");
  });

  it("refuses while the game is running, and says which program to close", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    h.windows.running = [join(game.exeDir, "Alpha.exe")];
    const plan = await h.service.plan(game.id);
    expect(plan.blocked).toBe(true);
    expect(plan.checks.find((check) => check.id === "running")).toMatchObject({ status: "blocked", message: "Close Game first." });
    h.windows.running = [];
    await done(await apply(game.id));
    h.windows.running = [join(game.exeDir, "Alpha.exe")];
    expect(await code(() => h.service.remove(game.id))).toBe("game-running");
    expect(await code(() => h.service.revert(game.id))).toBe("game-running");
  });

  it("asks once about an anti-cheat system, remembers the answer, and never answers for the user", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "older"), "310.9.16"));
    await mkdir(join(game.installDir, "EasyAntiCheat"));
    await writeFile(join(game.installDir, "EasyAntiCheat", "easyanticheat_x64.dll"), "x");

    const plan = asked(await apply(game.id));
    expect(plan).toMatchObject({ needsAntiCheatAck: true, blocked: false });
    expect(plan.checks.find((check) => check.id === "anti-cheat")?.message).toContain("EasyAntiCheat");
    expect(await code(() => apply(game.id, true))).toBe("install-acknowledge");
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll"]);
    await done(await apply(game.id, true, true));
    expect(installationOf(h, game.id).acknowledgedAntiCheat).toBe(true);

    // The next change needs no answer any more.
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "newer"), "310.9.20"));
    expect((await h.service.plan(game.id))).toMatchObject({ needsAntiCheatAck: false, oneClick: true });
    await done(await apply(game.id));
  });

  it("brings every game up to date in one go, and names the ones that need a decision", async () => {
    const alpha = await h.makeGame("Alpha", true);
    const beta = await h.makeGame("Beta", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "older"), "310.9.16"));
    await done(await apply(alpha.id));
    await done(await apply(beta.id));
    await writeFile(join(beta.exeDir, "d3d11.dll"), "another add-on");

    // Everything is current, so there is nothing to do.
    expect(await h.service.updateAll()).toMatchObject({ updated: [], skipped: [], dlssVersion: "310.9.16" });

    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "newer"), "310.9.20"));
    const report = await h.service.updateAll();
    expect(report).toMatchObject({ updated: ["Alpha"], dlssVersion: "310.9.20" });
    expect(report.skipped.map((item) => item.name)).toEqual(["Beta"]);
    expect(report.skipped[0]?.reason).toMatch(/Another graphics add-on/);
    expect(await statusOf(h, alpha.id)).toBe("verified");
    // Beta was left as it was, so it still has its update waiting.
    expect(await statusOf(h, beta.id)).toBe("update");
  });

  it("updates every game at once when a newer DLSS 5 file is found in another game", async () => {
    const alpha = await h.makeGame("Alpha", true);
    const beta = await h.makeGame("Beta", false);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "older"), "310.9.16"));
    await done(await apply(alpha.id));
    // Someone installed a game that ships a newer DLSS 5. DLSS Mate does not manage that game.
    const shipped = await h.makeDlssFile(beta.exeDir, "310.9.20");

    const found = await h.service.findNewer();
    expect(found.newer).toMatchObject({ path: shipped, version: "310.9.20", gameName: "Beta" });

    const report = await h.service.updateAll(shipped);
    expect(report).toMatchObject({ updated: ["Alpha"], skipped: [], dlssVersion: "310.9.20" });
    expect(h.state.current.dlssFile).toMatchObject({ version: "310.9.20", sourceLabel: "Beta" });
    expect(await sha256(join(alpha.exeDir, RENDERER))).toBe(await sha256(shipped));
    // Nothing newer than what is chosen now.
    expect(await h.service.findNewer()).toEqual({ newer: null });
  });

  it("gets ready on start: chooses a DLSS 5 file, fetches the components, and looks for a newer one", async () => {
    const alpha = await h.makeGame("Alpha", true);
    const beta = await h.makeGame("Beta", false);
    const chosen = await h.makeDlssFile(alpha.exeDir, "310.9.16");

    const first = await h.service.prepare();
    expect(first).toMatchObject({ dlssFile: { version: "310.9.16", from: "Alpha" }, newer: null, problem: null });
    expect(first.snapshot.state.dlssFile).toMatchObject({ originalPath: chosen, version: "310.9.16" });
    expect((await h.components.status()).every((component) => component.ready)).toBe(true);
    expect((await h.service.plan(alpha.id))).toMatchObject({ blocked: false, dlssSource: "library" });

    await done(await apply(alpha.id));
    const shipped = await h.makeDlssFile(beta.exeDir, "310.9.20");
    const second = await h.service.prepare();
    expect(second).toMatchObject({ dlssFile: null, problem: null });
    expect(second.newer).toMatchObject({ path: shipped, version: "310.9.20" });
  });

  it("still gets a DLSS 5 file ready when the components cannot be fetched, and says why", async () => {
    const alpha = await h.makeGame("Alpha", true);
    await h.makeDlssFile(alpha.exeDir);
    h.network.status = 503;
    const result = await h.service.prepare();
    expect(result.dlssFile).toMatchObject({ version: "310.9.16", from: "Alpha" });
    expect(result.problem).toContain("503");
    h.network.status = 200;
    expect((await h.service.ensureComponents()).every((component) => component.ready)).toBe(true);
  });

  it("takes a DLSS 5 file only when Windows says NVIDIA signed it, and keeps a copy of its own", async () => {
    const source = await h.makeDlssFile(join(h.root, "elsewhere", "Some Game"));
    h.windows.nvidiaBroken = true;
    expect(await code(() => h.service.setDlssFile(source))).toBe("dlss-not-nvidia");
    expect(h.state.current.dlssFile).toBeNull();
    h.windows.nvidiaBroken = false;
    // What Windows said about a file is kept while the file stays the same, so the user picks another one.
    const good = await h.makeDlssFile(join(h.root, "elsewhere", "Second Game"), "310.9.18");

    const snapshot = await h.service.setDlssFile(good);
    const record = h.state.current.dlssFile;
    expect(record).toMatchObject({ originalPath: good, sourceLabel: "Second Game", version: "310.9.18", sha256: await sha256(good) });
    expect(record?.path.startsWith(join(h.dataDir, "library"))).toBe(true);
    expect((await readFile(record?.path ?? "")).equals(await readFile(good))).toBe(true);
    expect(snapshot.state.dlssFile?.version).toBe("310.9.18");

    await h.service.clearDlssFile();
    expect(h.state.current.dlssFile).toBeNull();
    expect(await isFile(record?.path ?? "")).toBe(false);
    expect(await code(() => h.service.setDlssFile(join(h.root, "elsewhere", "missing.dll")))).toBe("dlss-file-missing");
  });

  it("notices when a file changed, and leaves it alone when removing", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await done(await apply(game.id));

    await writeFile(join(game.exeDir, "sl.common.dll"), "replaced by someone");
    const report = await h.service.verify(game.id);
    expect(report.ok).toBe(false);
    expect(report.files.find((file) => file.name === "sl.common.dll")?.status).toBe("changed");
    expect(await statusOf(h, game.id)).toBe("attention");

    const removed = await h.service.remove(game.id);
    expect(removed.keptChanged).toEqual(["sl.common.dll"]);
    expect(removed.removed).toHaveLength(5);
    expect(await readFile(join(game.exeDir, "sl.common.dll"), "utf8")).toBe("replaced by someone");
  });

  it("saves the settings it wrote when removing, and restores them on the next install", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await done(await apply(game.id));

    const tuned = "[RENODX-DLSS]\nDirectNeuralRenderingHookStage=0\n\n[RENODX-DLSS-preset1]\nDirectNeuralRenderingLocalStructureStrength=0.91\n";
    await writeFile(join(game.exeDir, SETTINGS_FILE), tuned);
    await h.service.remove(game.id);
    expect(await readdir(game.exeDir)).toEqual(["Alpha.exe", "nvngx_dlss.dll"]);
    expect(await readFile(join(h.dataDir, "profiles", game.id, SETTINGS_FILE), "utf8")).toBe(tuned);

    expect((await h.service.plan(game.id)).checks.find((check) => check.id === "settings")?.message).toContain("used again");
    await done(await apply(game.id));
    const restored = await readFile(join(game.exeDir, SETTINGS_FILE), "utf8");
    expect(restored).toContain("DirectNeuralRenderingHookStage=2");
    expect(restored).toContain("DirectNeuralRenderingLocalStructureStrength=0.91");
  });

  it("keeps the history short: the first change, and the most recent few", async () => {
    const game = await h.makeGame("Alpha", true);
    for (const version of ["310.1.1", "310.1.2", "310.1.3", "310.1.4", "310.1.5", "310.1.6", "310.1.7"]) {
      await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "v", version), version));
      await done(await apply(game.id));
    }
    const history = installationOf(h, game.id).history.map((entry) => entry.dlssVersion);
    expect(history).toEqual(["310.1.1", "310.1.4", "310.1.5", "310.1.6", "310.1.7"]);
    // Only the versions that can still be put back are kept.
    expect((await h.service.backupsUsage()).files).toBe(4);
    await h.service.revert(game.id);
    expect(await sha256(join(game.exeDir, RENDERER))).toBe(await sha256(join(h.root, "v", "310.1.6", RENDERER)));
  });

  it("discards a component that does not match its hash, and leaves nothing of it", async () => {
    h.network.corrupt = true;
    expect(await code(() => h.components.ensure("addon"))).toBe("download-hash-mismatch");
    expect(await readdir(join(h.dataDir, "downloads"))).toEqual([]);
    expect(await readdir(join(h.dataDir, "components", "addon"))).toEqual([]);
    expect((await h.components.status()).find((item) => item.key === "addon")?.ready).toBe(false);
  });

  it("discards an NVIDIA file that does not pass the signature check", async () => {
    h.windows.nvidiaBroken = true;
    expect(await code(() => h.components.ensure("streamline"))).toBe("component-signature");
    expect(await readdir(join(h.dataDir, "components", "streamline"))).toEqual([]);
    h.windows.nvidiaBroken = false;
    await h.components.ensure("streamline");
    expect((await readdir(join(h.dataDir, "components", "streamline"))).sort()).toEqual(["sl.common.dll", "sl.dlss.dll"]);
  });

  it("does not download again what it already has", async () => {
    await h.components.ensureAll();
    const requests = h.network.requested.length;
    await h.components.ensureAll();
    expect(h.network.requested).toHaveLength(requests);
    expect(requests).toBe(3);
  });

  it("replaces an extracted file that no longer matches, from the archive it kept", async () => {
    await h.components.ensureAll();
    const file = h.catalog.components.addon.files[0];
    if (!file) throw new Error("The test catalogue has no add-on.");
    const extracted = join(h.dataDir, "components", "addon", file.output);
    await writeFile(extracted, "tampered");
    expect((await h.components.status()).find((item) => item.key === "addon")?.ready).toBe(false);
    const source = await h.components.sourceOf({ component: "addon", name: file.output, sha256: file.sha256, signer: file.signer });
    expect(source).toBe(extracted);
    expect(await sha256(extracted)).toBe(file.sha256);
  });

  it("keeps what it knows about a hand-added game when it looks for Steam games again", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await done(await apply(game.id));
    const installation = installationOf(h, game.id);

    // A Steam folder with one library that lists nothing, as on a machine without Steam games.
    const steam = join(h.root, "Steam");
    await mkdir(join(steam, "steamapps"), { recursive: true });
    await writeFile(join(steam, "steamapps", "libraryfolders.vdf"), '"libraryfolders"\n{\n}\n');
    const previous = process.env["ProgramFiles(x86)"];
    process.env["ProgramFiles(x86)"] = h.root;
    try {
      const after = await h.service.scanLibrary();
      expect(after.games.map((item) => [item.name, item.source, item.status])).toEqual([["Alpha", "manual", "verified"]]);
      expect(after.state.installations[game.id]).toEqual(installation);
      expect(await statusOf(h, game.id)).toBe("verified");
    } finally {
      if (previous === undefined) delete process.env["ProgramFiles(x86)"];
      else process.env["ProgramFiles(x86)"] = previous;
    }
  });

  it("moves what it knows to the Steam name when Steam starts listing a hand-added game", async () => {
    const steam = join(h.root, "Steam");
    const installDir = join(steam, "steamapps", "common", "Alpha");
    await mkdir(join(installDir, "Bin64"), { recursive: true });
    await writeFile(join(installDir, "Bin64", "Alpha.exe"), Buffer.alloc(600 * 1024));
    await writeFile(join(installDir, "Bin64", "nvngx_dlss.dll"), "x");
    await h.service.addManualGame(installDir);
    const manual = gameOf(h, gameIdFor("manual", installDir));
    await h.service.setDlssFile(await h.makeDlssFile(join(h.root, "elsewhere")));
    await done(await apply(manual.id));

    await writeFile(join(steam, "steamapps", "libraryfolders.vdf"), `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${steam.replaceAll("\\", "/")}"\n\t\t"apps"\n\t\t{\n\t\t\t"284160"\t\t"1"\n\t\t}\n\t}\n}\n`);
    await writeFile(join(steam, "steamapps", "appmanifest_284160.acf"), '"AppState"\n{\n\t"appid"\t"284160"\n\t"name"\t"Alpha"\n\t"installdir"\t"Alpha"\n}\n');
    const previous = process.env["ProgramFiles(x86)"];
    process.env["ProgramFiles(x86)"] = h.root;
    try {
      const after = await h.service.scanLibrary();
      expect(after.games.map((item) => [item.name, item.source, item.status])).toEqual([["Alpha", "steam", "verified"]]);
      expect(Object.keys(after.state.installations)).toEqual(["steam-284160"]);
      expect(after.state.installations["steam-284160"]?.history).toHaveLength(1);
    } finally {
      if (previous === undefined) delete process.env["ProgramFiles(x86)"];
      else process.env["ProgramFiles(x86)"] = previous;
    }
  });

  it("opens only folders it knows", async () => {
    const game = await h.makeGame("Alpha", true);
    await h.service.openFolder(game.installDir);
    await h.service.openFolder(h.dataDir);
    expect(await code(() => h.service.openFolder(join(h.root, "elsewhere")))).toBe("path-unknown");
  });

  it("lets a program be chosen by hand, as long as it is inside the game folder", async () => {
    const game = await h.makeGame("Alpha", true);
    const snapshot = await h.service.setExecutable(game.id, join(game.exeDir, "Alpha.exe"));
    expect(snapshot.games[0]).toMatchObject({ exeName: "Alpha.exe" });
    expect(await code(() => h.service.setExecutable(game.id, join(h.root, "elsewhere", "other.exe")))).toBe("executable-missing");
    await h.service.forgetGame(game.id);
    expect(h.state.current.games).toEqual([]);
  });
});

describe("the settings file DLSS Mate writes", () => {
  it("switches the hook method of any settings file to the one a game needs", () => {
    expect(withHookMode("DirectNeuralRenderingHookStage=0", "upscaled")).toBe("DirectNeuralRenderingHookStage=2");
    expect(withHookMode("[RENODX-DLSS]\r\nDirectNeuralRenderingHookStage=2", "present")).toBe("[RENODX-DLSS]\r\nDirectNeuralRenderingHookStage=3");
    expect(withHookMode("[RENODX-DLSS]\nOther=1", "present")).toBe("[RENODX-DLSS]\nDirectNeuralRenderingHookStage=3\nOther=1");
    expect(withHookMode("[GENERAL]\nA=1\n", "upscaled")).toContain("[RENODX-DLSS]\nDirectNeuralRenderingHookStage=2");
    expect(renderSettings("present")).not.toContain("HookStage=2");
    expect(renderSettings("upscaled")).not.toMatch(/LocalStructureStrength|Style=/);
  });
});
