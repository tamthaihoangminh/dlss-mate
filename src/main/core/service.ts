import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, readFile, rename, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, normalize, relative } from "node:path";
import type {
  ApplyResult,
  BatchReport,
  Catalog,
  Check,
  ComponentState,
  Detection,
  DlssCandidate,
  DlssFileRecord,
  GameRecord,
  HistoryEntry,
  HookMode,
  InstallPlan,
  Installation,
  PlannedFile,
  NewerDlssFile,
  PrepareReport,
  Progress,
  ReleaseReport,
  RemoveReport,
  RevertReport,
  Snapshot,
  Theme,
  GameIcon,
  VerifyReport,
} from "@shared/types";
import { COMPONENT_KEYS, catalogOutputs, type CatalogOutput } from "./catalog";
import { applyChanges, putBack, type BackupStore, type ChangeTarget } from "./changes";
import type { Components } from "./components";
import { AppError, toFailure } from "./errors";
import { ensureDirectory, findFiles, isDirectory, isFile, isWritableDirectory, writeFileAtomically } from "./fsx";
import { buildDetection, buildGameView, findExeCandidates, gameIdFor, withGuessedExe, type WantedFile } from "./games";
import { sha256File, type Digest } from "./hash";
import { programIcon } from "./icon";
import { removeInstallation, settingsDigest, verifyInstallation } from "./installer";
import { findRunningProcessesUnder } from "./processGuard";
import type { PowerShellRunner } from "./powershell";
import { isSignedBy, UNKNOWN_SIGNATURE, type SignatureReader } from "./signature";
import type { StateStore } from "./state";
import { findSteamFolder, readSteamGames } from "./steam";
import { compareVersions, newest } from "./versions";

export const SETTINGS_FILE = "ReShade.ini";

/** How many changes are remembered for one game. The first is always kept, because it says
 * what was in the folder before DLSS Mate came; of the rest, the most recent few. */
const HISTORY_LENGTH = 5;

/** Files other graphics add-ons use to load themselves. Their presence is worth a warning. */
const OTHER_PROXY_NAMES = ["d3d9.dll", "d3d11.dll", "d3d12.dll", "opengl32.dll", "ReShade32.dll", "ReShade64.dll"];

export interface ServiceDeps {
  catalog: Catalog;
  state: StateStore;
  components: Components;
  signatures: SignatureReader;
  backups: BackupStore;
  run: PowerShellRunner;
  /** Where DLSS Mate keeps its own files. */
  dataDir: string;
  progress: (progress: Progress) => void;
  openPath: (path: string) => Promise<void>;
  now?: () => Date;
}

/** A settings file with only what is needed for a good first start. The look settings are left
 * to the add-on's own defaults. What is written here:
 * - the add-on to load, and the Home key for its overlay;
 * - the hook method, 2 for a game with DLSS of its own and 3 for one without;
 * - the exposure override switched off, whose default buries the image in noise. */
export function renderSettings(hookMode: HookMode): string {
  const stage = hookMode === "upscaled" ? 2 : 3;
  return [
    "[ADDON]",
    "LoadFromDllMain=renodx-dlss.addon64",
    "",
    "[INPUT]",
    "KeyOverlay=36,0,0,0",
    "",
    "[RENODX-DLSS]",
    `DirectNeuralRenderingHookStage=${stage}`,
    "DirectNeuralRenderingDiffuseWhiteOverride=0",
    "DirectNeuralRenderingEncoding=0",
    "DirectNeuralRenderingReuseDlssUpscalingResources=1",
    "DirectNeuralRenderingUiCorrectionMode=0",
    "DLSSAutoExposure=0",
    "DLSSQualityMode=0",
    "OptionsMode=0",
    "",
    "[RENODX-DLSS-preset1]",
    "DirectNeuralRenderingExposureMode=0",
    "",
    "[RENODX-DLSS-preset3]",
    "DirectNeuralRenderingExposureMode=0",
    "",
  ].join("\n");
}

/** Points a settings file at the hook method a game needs, whatever it was set to before. */
export function withHookMode(settings: string, hookMode: HookMode): string {
  const line = `DirectNeuralRenderingHookStage=${hookMode === "upscaled" ? 2 : 3}`;
  if (/^DirectNeuralRenderingHookStage=.*$/m.test(settings)) {
    return settings.replace(/^DirectNeuralRenderingHookStage=.*$/m, line);
  }
  if (/^\[RENODX-DLSS\]\r?$/m.test(settings)) {
    return settings.replace(/^(\[RENODX-DLSS\]\r?)$/m, `$1\n${line}`);
  }
  const separator = settings.endsWith("\n") ? "" : "\n";
  return `${settings}${separator}\n[RENODX-DLSS]\n${line}\n`;
}

function folderKey(path: string): string {
  return normalize(path).toLowerCase();
}

function isInside(folder: string, path: string): boolean {
  const rel = relative(folder, path);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function tidyVersion(version: string | null): string {
  return (version ?? "").replace(/\.0$/, "");
}

function plural(count: number, word: string): string {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

function gameNameFor(games: GameRecord[], path: string): string {
  const match = games
    .filter((game) => isInside(game.installDir, path))
    .sort((a, b) => b.installDir.length - a.installDir.length)[0];
  return match?.name ?? basename(dirname(path));
}

/** Runs a few tasks at a time, in order, so a large games list does not hammer the disk. */
async function mapLimit<T, R>(items: T[], limit: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let index = next; index < items.length; index = next) {
      next += 1;
      const item = items[index];
      if (item !== undefined) results[index] = await task(item, index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** The whole of what DLSS Mate does, composed from the pieces next to it. */
export class DlssMateService {
  private readonly now: () => Date;
  private readonly run: PowerShellRunner;
  /** Hashes read for the list, kept while a file keeps its size and modification time. */
  private readonly digests = new Map<string, Promise<Digest | null>>();

  constructor(private readonly deps: ServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.run = deps.run;
  }

  private get catalog(): Catalog {
    return this.deps.catalog;
  }

  private get state(): StateStore {
    return this.deps.state;
  }

  private get outputs(): CatalogOutput[] {
    return catalogOutputs(this.catalog);
  }

  private get rendererName(): string {
    return this.catalog.dlssFile.output;
  }

  /** What DLSS Mate would put in a game folder now, each file with the hash it should have. */
  private wanted(): WantedFile[] {
    const wanted: WantedFile[] = this.outputs.map((output) => ({ name: output.name, sha256: output.sha256 }));
    const dlss = this.state.current.dlssFile;
    if (dlss) wanted.push({ name: this.rendererName, sha256: dlss.sha256 });
    return wanted;
  }

  async snapshot(): Promise<Snapshot> {
    const state = this.state.current;
    const wanted = this.wanted();
    const games = await mapLimit(state.games, 8, (game) => buildGameView(game, state.installations, wanted, (path) => this.digestCached(path)));
    return { state, games };
  }

  async setTheme(theme: Theme): Promise<void> {
    await this.state.update((draft) => {
      draft.settings.theme = theme;
    });
  }

  /** Notes that the welcome page was seen, so it does not show again on the next start. */
  async setSeenWelcome(): Promise<void> {
    await this.state.update((draft) => {
      draft.settings.seenWelcome = true;
    });
  }

  /** Notes that the person agreed to the Terms of Service and the Privacy Policy as they were on
   * those dates, so they are not shown again on the next start unless a date changes. */
  async acceptTerms(version: string): Promise<void> {
    await this.state.update((draft) => {
      draft.settings.termsAccepted = version;
    });
  }

  /** Finds the games of every Steam library and keeps the ones that were added by hand. */
  async scanLibrary(): Promise<Snapshot> {
    const before = this.state.current;
    const steam = await findSteamFolder(this.run);
    const installed = steam ? await readSteamGames(steam) : [];
    const records = await mapLimit(installed, 4, async (entry, index) => {
      this.deps.progress({ kind: "scan", label: entry.name, current: index + 1, total: installed.length });
      const previous = before.games.find((game) => game.id === gameIdFor("steam", entry.appId));
      return withGuessedExe({
        id: gameIdFor("steam", entry.appId),
        name: entry.name,
        source: "steam",
        installDir: entry.installDir,
        steamAppId: entry.appId,
        exeDir: previous?.exeDir ?? "",
        exeName: previous?.exeName ?? "",
      });
    });
    const steamGames = new Map(records.map((record) => [folderKey(record.installDir), record]));
    const manual = before.games.filter((game) => game.source === "manual" && !steamGames.has(folderKey(game.installDir)));
    const games = [...records, ...manual].sort((a, b) => a.name.localeCompare(b.name));
    await this.state.update((draft) => {
      for (const game of draft.games) {
        if (game.source !== "manual") continue;
        const steamGame = steamGames.get(folderKey(game.installDir));
        // A game added by hand that Steam lists now is the same game under its Steam name:
        // it keeps its installation. Every other hand-added game stays exactly as it is.
        if (!steamGame) continue;
        const installation = draft.installations[game.id];
        if (installation && !draft.installations[steamGame.id]) {
          draft.installations[steamGame.id] = { ...installation, gameId: steamGame.id };
        }
        delete draft.installations[game.id];
      }
      draft.games = games;
    });
    return this.snapshot();
  }

  /** Adds a game by its folder, when Steam does not list it. */
  async addManualGame(installDir: string): Promise<Snapshot> {
    if (!(await isDirectory(installDir))) throw new AppError("folder-missing", "This folder does not exist.");
    const id = gameIdFor("manual", installDir);
    if (this.state.current.games.some((game) => game.id === id)) return this.snapshot();
    const name = basename(installDir.trim()) || "Game";
    const [best] = await findExeCandidates(installDir, name, 1);
    const record: GameRecord = {
      id,
      name,
      source: "manual",
      installDir,
      exeDir: best ? dirname(best.path) : "",
      exeName: best?.name ?? "",
    };
    await this.state.update((draft) => {
      draft.games.push(record);
      draft.games.sort((a, b) => a.name.localeCompare(b.name));
    });
    return this.snapshot();
  }

  async forgetGame(gameId: string): Promise<Snapshot> {
    this.requireGame(gameId);
    if (gameId in this.state.current.installations) {
      throw new AppError("game-managed", "Remove DLSS 5 from this game before removing it from the list.");
    }
    await this.state.update((draft) => {
      draft.games = draft.games.filter((entry) => entry.id !== gameId);
    });
    return this.snapshot();
  }

  /** Points the game at its real executable after the user confirms or corrects the guess. */
  async setExecutable(gameId: string, exePath: string): Promise<Snapshot> {
    const game = this.requireGame(gameId);
    if (!/\.exe$/i.test(exePath) || !(await isFile(exePath))) {
      throw new AppError("executable-missing", "This file is not a program.");
    }
    if (!isInside(game.installDir, exePath)) {
      throw new AppError("executable-outside", "Choose a program inside the game's own folder.");
    }
    const installation = this.state.current.installations[game.id];
    if (installation && folderKey(installation.exeDir) !== folderKey(dirname(exePath))) {
      throw new AppError("game-managed", "Remove DLSS 5 from this game before choosing a program in another folder.");
    }
    await this.state.update((draft) => {
      const entry = draft.games.find((item) => item.id === gameId);
      if (entry) {
        entry.exeDir = dirname(exePath);
        entry.exeName = basename(exePath);
      }
    });
    return this.snapshot();
  }

  /** The icon the game's program carries, as a picture the window can show. The file is only read:
   * nothing from the program is loaded or run. Null when it has no icon or cannot be read. */
  async icon(gameId: string): Promise<GameIcon | null> {
    const game = this.requireGame(gameId);
    const icon = await programIcon(join(game.exeDir, game.exeName));
    return icon === null ? null : { ico: `data:image/x-icon;base64,${icon.toString("base64")}` };
  }

  async detect(gameId: string): Promise<Detection> {
    const game = this.requireGame(gameId);
    return buildDetection(game, game.exeDir, this.outputs);
  }

  /** Works out everything an install or an update would do, and everything that speaks for
   * looking twice first. Changes nothing. */
  async plan(gameId: string): Promise<InstallPlan> {
    const game = this.requireGame(gameId);
    const state = this.state.current;
    const outputs = this.outputs;
    const rendererName = this.rendererName;
    const exeDir = game.exeDir;
    const checks: Check[] = [];
    const installation = state.installations[game.id];

    const finish = async (hookMode: HookMode, files: PlannedFile[], replaces: string[] = [], dlssSource: "library" | "game" | null = null, takeover = false): Promise<InstallPlan> => ({
      gameId,
      exeDir,
      hookMode,
      files,
      checks,
      replaces,
      dlssSource,
      takeover,
      needsAntiCheatAck: checks.some((check) => check.id === "anti-cheat" && check.status === "warning"),
      blocked: checks.some((check) => check.status === "blocked"),
      // Nothing is in the way and nothing needs a decision, so this can go ahead with one click.
      oneClick: checks.every((check) => check.status === "ok"),
      downloads: await this.deps.components.pendingDownloads(),
    });

    if (!exeDir || !(await isDirectory(game.installDir)) || !(await isDirectory(exeDir)) || !(await isFile(join(exeDir, game.exeName)))) {
      checks.push({ id: "folder", status: "blocked", message: "The game's program was not found. Choose it first." });
      return finish("present", []);
    }
    checks.push({ id: "folder", status: "ok", message: `The files go into ${exeDir}` });

    const running = await findRunningProcessesUnder(game.installDir, this.run);
    checks.push(
      running.length
        ? { id: "running", status: "blocked", message: `Close ${unique(running.map((process) => process.name)).join(", ")} first.` }
        : { id: "running", status: "ok", message: "The game is closed." },
    );

    // The DLSS 5 file: the one DLSS Mate keeps, or, while none is kept, the one this game has.
    let dlssSource: "library" | "game" | null = null;
    let dlssDigest: string | null = null;
    const library = state.dlssFile;
    const rendererPath = join(exeDir, rendererName);
    const inFolder = await this.digestCached(rendererPath);
    if (library && (await isFile(library.path))) {
      const stored = await sha256File(library.path);
      if (stored?.sha256 !== library.sha256) {
        checks.push({ id: "dlss-file", status: "blocked", message: "The copy of the DLSS 5 file kept by DLSS Mate has changed. Choose the file again." });
      } else {
        dlssSource = "library";
        dlssDigest = library.sha256;
        checks.push({ id: "dlss-file", status: "ok", message: `The DLSS 5 file is ready: version ${library.version || "unknown"}, from ${library.sourceLabel}. Windows confirmed it comes from NVIDIA.` });
      }
    } else if (inFolder) {
      const { ok, info } = await this.deps.signatures.check(rendererPath, this.catalog.dlssFile.signer);
      if (!ok) {
        checks.push({ id: "dlss-file", status: "blocked", message: "Windows could not confirm that the DLSS 5 file in this game comes from NVIDIA. Choose another one on the DLSS 5 file page." });
      } else {
        dlssSource = "game";
        dlssDigest = inFolder.sha256;
        checks.push({
          id: "dlss-file",
          status: "ok",
          message: `This game already has the DLSS 5 file: version ${tidyVersion(info.version) || "unknown"}. Windows confirmed it comes from NVIDIA. DLSS Mate keeps a copy for its other installs.`,
        });
      }
    } else {
      checks.push({ id: "dlss-file", status: "blocked", message: "There is no DLSS 5 file yet. Choose one on the DLSS 5 file page first." });
    }

    checks.push(
      (await isWritableDirectory(exeDir))
        ? { id: "writable", status: "ok", message: "Files can be written to this folder." }
        : { id: "writable", status: "blocked", message: "This folder is write-protected. Start DLSS Mate as administrator." },
    );

    // What is in the folder now, compared with what DLSS Mate would put there.
    const wanted = new Map<string, string>(outputs.map((output) => [output.name, output.sha256]));
    if (dlssDigest) wanted.set(rendererName, dlssDigest);
    const present = new Map<string, Digest>();
    for (const name of wanted.keys()) {
      const digest = await this.digestCached(join(exeDir, name));
      if (digest) present.set(name, digest);
    }
    const replaces: string[] = [];
    for (const [name, sha256] of wanted) {
      const digest = present.get(name);
      if (digest && digest.sha256 !== sha256) replaces.push(name);
    }
    const addonName = this.catalog.components.addon.files[0]?.output ?? "renodx-dlss.addon64";
    const dlss5IsThere = (await isFile(join(exeDir, addonName))) && (await isFile(rendererPath));

    if (installation && replaces.length === 0) {
      checks.push({ id: "current", status: "blocked", message: "Everything DLSS Mate installs is already there and up to date." });
    }
    checks.push(
      replaces.length === 0
        ? { id: "conflicts", status: "ok", message: "No file is in the way." }
        : dlss5IsThere
          ? { id: "conflicts", status: "ok", message: `${plural(replaces.length, "file")} ${replaces.length === 1 ? "is" : "are"} replaced, and a copy of ${replaces.length === 1 ? "it" : "each"} is kept: ${replaces.join(", ")}.` }
          : {
              id: "conflicts",
              status: "warning",
              message: `DLSS Mate puts aside ${plural(replaces.length, "file")} that ${replaces.length === 1 ? "is" : "are"} in the folder now and keeps a copy of ${replaces.length === 1 ? "it" : "each"}: ${replaces.join(", ")}. Remove puts ${replaces.length === 1 ? "it" : "them"} back.`,
            },
    );

    const detection = await buildDetection(game, exeDir, outputs);
    const others: string[] = [];
    for (const name of OTHER_PROXY_NAMES) {
      if ((await isFile(join(exeDir, name)))) others.push(name);
    }
    if (others.length) {
      checks.push({ id: "other-addons", status: "warning", message: `Another graphics add-on seems to be installed here (${others.join(", ")}). Two of them rarely work together.` });
    }

    if (detection.antiCheat.length > 0) {
      checks.push(
        installation?.acknowledgedAntiCheat
          ? { id: "anti-cheat", status: "ok", message: `This game uses ${detection.antiCheat.join(", ")}. You confirmed that DLSS 5 is used offline only here.` }
          : {
              id: "anti-cheat",
              status: "warning",
              message: `This game uses ${detection.antiCheat.join(", ")}. Use DLSS 5 offline only: playing online with changed files can get your account banned.`,
            },
      );
    } else {
      // Said out loud, because a careful person wants to know that DLSS Mate looked.
      // A system can live outside the game's folder, so this is no promise.
      checks.push({ id: "anti-cheat", status: "ok", message: "No anti-cheat system was found in the game's folder. One can live outside it, so in a game you know has one, play offline." });
    }

    const mode: HookMode = detection.hasDlss ? "upscaled" : "present";
    checks.push(
      detection.hasDlss
        ? { id: "hook", status: "ok", message: "This game has DLSS of its own, which lets DLSS 5 see how everything in the picture moves. Keep the game's upscaling set to DLSS." }
        : {
            id: "hook",
            status: "warning",
            message:
              "This game has no DLSS of its own (DLSS is NVIDIA's upscaling, which DLSS 5 uses to see how everything moves), so DLSS 5 redraws the finished picture instead. That works, but it is a newer and less tested way. If you are unsure, choose Cancel: nothing changes.",
          },
    );

    const settingsExist = await isFile(join(exeDir, SETTINGS_FILE));
    const profile = settingsExist ? null : await this.readProfile(game.id);
    checks.push(
      settingsExist
        ? { id: "settings", status: "ok", message: "The settings file already in this folder is kept. Only its hook method is set for this game." }
        : profile !== null
          ? { id: "settings", status: "ok", message: "The settings you chose for this game last time are used again." }
          : { id: "settings", status: "ok", message: "A settings file is created that switches DLSS 5 on." },
    );

    const files: PlannedFile[] = outputs.map((output) => ({
      name: output.name,
      component: output.component,
      sha256: output.sha256,
      signer: output.signer,
      action: present.get(output.name)?.sha256 === output.sha256 ? "keep" : "write",
    }));
    files.push({
      name: rendererName,
      component: "dlss",
      sha256: dlssDigest ?? "",
      signer: this.catalog.dlssFile.signer,
      action: inFolder?.sha256 === dlssDigest ? "keep" : "write",
    });
    return finish(mode, files, replaces, dlssSource, dlss5IsThere);
  }

  /** Installs DLSS 5 in a game, or brings it up to date. With `confirm` false it stops and
 * asks first when anything needs a decision; then the plan comes back for the window to show.
 * Every file that is replaced is copied to the backup before anything is written. */
  async apply(gameId: string, confirm: boolean, acknowledgeAntiCheat: boolean): Promise<ApplyResult> {
    const game = this.requireGame(gameId);
    const plan = await this.plan(gameId);
    const blocked = plan.checks.filter((check) => check.status === "blocked");
    if (blocked.length > 0) {
      // Asked for with one click, this opens the window that lists what is missing and the way
      // to fix it, instead of showing an error. Confirmed from that window, it cannot go ahead.
      if (!confirm) return { kind: "confirm", plan };
      throw new AppError("install-blocked", blocked[0]?.message ?? "Nothing was changed.", blocked.map((check) => check.message).join("\n"));
    }
    if (!confirm && !plan.oneClick) return { kind: "confirm", plan };
    if (plan.needsAntiCheatAck && !acknowledgeAntiCheat) {
      throw new AppError("install-acknowledge", "This game uses an anti-cheat system. Confirm that you will use DLSS 5 offline only.");
    }
    const before = this.state.current.installations[game.id];

    // May download components, which can take a long time the first time.
    await this.deps.components.ensureAll();
    const library = this.state.current.dlssFile;

    const byName = new Map(this.outputs.map((output) => [output.name, output]));
    const targets: ChangeTarget[] = [];
    for (const file of plan.files) {
      if (file.action === "keep") continue;
      if (file.component === "dlss") {
        // While no file is kept yet, the one the game already has is what gets recorded.
        const source = plan.dlssSource === "game" ? join(plan.exeDir, file.name) : library?.path;
        if (!source) throw new AppError("dlss-file-missing", "Add the DLSS 5 file on the DLSS 5 file page first.");
        targets.push({ name: file.name, sha256: file.sha256, source });
        continue;
      }
      const output = byName.get(file.name);
      if (!output) throw new AppError("plan-invalid", "The plan names a file DLSS Mate does not know.");
      targets.push({ name: output.name, sha256: output.sha256, source: await this.deps.components.sourceOf(output) });
    }
    let settings: string | null = null;
    const settingsPath = join(plan.exeDir, SETTINGS_FILE);
    const existingSettings = await readFile(settingsPath, "utf8").catch(() => null);
    if (existingSettings !== null) {
      // A settings file that was there before is the user's. It is kept, apart from the one
      // line that has to match the hook method of this install, so DLSS 5 is switched on.
      const adjusted = withHookMode(existingSettings, plan.hookMode);
      if (adjusted !== existingSettings) await writeFileAtomically(settingsPath, adjusted);
    } else {
      const saved = await this.readProfile(game.id);
      settings = saved === null ? renderSettings(plan.hookMode) : withHookMode(saved, plan.hookMode);
      targets.push({ name: SETTINGS_FILE, sha256: settingsDigest(settings), content: settings });
    }

    await this.assertGameClosed(game);
    const written = await applyChanges(plan.exeDir, targets, this.deps.backups, (current, total, label) => {
      this.deps.progress({ kind: "install", label, current, total });
    });

    // The record says what DLSS Mate takes responsibility for, with the hash of each file.
    const files: Installation["files"] = [];
    for (const planned of plan.files) {
      const info = await stat(join(plan.exeDir, planned.name)).catch(() => null);
      if (!info) throw new AppError("install-incomplete", `${planned.name} is missing right after the install.`);
      files.push({ name: planned.name, component: planned.component, sha256: planned.sha256, bytes: info.size, kind: "binary" });
    }
    const settingsFile = before?.files.find((file) => file.kind === "settings") ?? null;
    // A settings file that came with a DLSS 5 install someone else made belongs to that
    // install, and is taken out with it. One from a plain ReShade setup is the user's and is
    // not recorded. One DLSS Mate wrote itself is already among the files it just placed.
    const settingsOfInstall = !before && plan.takeover && settings === null ? await readFile(settingsPath, "utf8").catch(() => null) : null;
    if (settings !== null) {
      files.push({ name: SETTINGS_FILE, component: "settings", sha256: settingsDigest(settings), bytes: Buffer.byteLength(settings), kind: "settings" });
    } else if (settingsOfInstall !== null) {
      files.push({ name: SETTINGS_FILE, component: "settings", sha256: settingsDigest(settingsOfInstall), bytes: Buffer.byteLength(settingsOfInstall), kind: "settings" });
    } else if (settingsFile) {
      files.push(settingsFile);
    }

    const entry: HistoryEntry = {
      id: randomUUID(),
      at: this.now().toISOString(),
      action: before ? "update" : "install",
      takeover: !before && plan.takeover,
      updated: !before && plan.takeover ? written.filter((change) => change.from !== null).length : 0,
      dlssVersion: written.some((change) => change.target.name === this.rendererName) ? (library?.version || null) : null,
      changes: [
        // When DLSS 5 was already there, made by someone else, and DLSS Mate first takes the
        // game on, its own files (ReShade, the add-on, the DLSS 5 file) belong to that install
        // and are taken out with it later. A library the game itself ships is never DLSS 5's,
        // and is always put back. Later changes keep what they replace, so they can be undone.
        ...written.map((change) => ({
          name: change.target.name,
          from: !before && plan.takeover && this.belongsToDlss5(change.target.name) ? null : change.from,
          to: change.target.sha256,
        })),
        // Files that were already the wanted ones count as taken on from now, with nothing displaced.
        ...(before
          ? []
          : plan.files.filter((file) => file.action === "keep").map((file) => ({ name: file.name, from: null, to: file.sha256 }))),
        ...(settingsOfInstall !== null ? [{ name: SETTINGS_FILE, from: null, to: settingsDigest(settingsOfInstall) }] : []),
      ],
    };
    const history = trimHistory([...(before?.history ?? []), entry]);
    const installation: Installation = {
      gameId,
      exeDir: plan.exeDir,
      hookMode: plan.hookMode,
      installedAt: before?.installedAt ?? this.now().toISOString(),
      files,
      componentVersions: this.componentVersions(),
      history,
      acknowledgedAntiCheat: (before?.acknowledgedAntiCheat ?? false) || acknowledgeAntiCheat,
      // Every file was checked as it was placed, and the files that stayed had matched before that,
      // so the game counts as checked from this moment on.
      lastVerifiedAt: this.now().toISOString(),
      lastVerifyOk: true,
    };
    await this.state.update((draft) => {
      draft.installations[gameId] = installation;
    });

    // A DLSS 5 file that was only in this game becomes the one every install uses.
    if (plan.dlssSource === "game") {
      await this.setDlssFile(join(plan.exeDir, this.rendererName)).catch(() => undefined);
    }
    await this.pruneBackups();

    return {
      kind: "done",
      report: {
        gameId,
        action: entry.action,
        added: written.filter((change) => change.from === null).map((change) => change.target.name),
        replaced: written.filter((change) => change.from !== null).map((change) => change.target.name),
        dlssVersion: entry.dlssVersion,
        takeover: entry.takeover,
      },
    };
  }

  /** Undoes the last change made to a game: what was replaced is put back from the backup,
 * and what was added is taken out. A file that changed since is left alone. */
  async revert(gameId: string): Promise<RevertReport> {
    const installation = this.requireInstallation(gameId);
    const game = this.requireGame(gameId);
    await this.assertGameClosed(game);
    const entry = installation.history.at(-1);
    if (!entry) throw new AppError("nothing-to-restore", "There is no earlier version to restore.");

    const report: RevertReport = { gameId, restored: [], removed: [], leftAlone: [] };
    for (const change of entry.changes) {
      const path = join(installation.exeDir, change.name);
      const digest = await sha256File(path);
      // A file that is no longer what DLSS Mate wrote belongs to someone else now.
      if (digest && digest.sha256 !== change.to) {
        report.leftAlone.push(change.name);
        continue;
      }
      if (change.from === null) {
        if (digest) {
          if (change.name === SETTINGS_FILE) await this.writeProfile(gameId, await readFile(path, "utf8").catch(() => renderSettings("upscaled")));
          await unlink(path);
        }
        report.removed.push(change.name);
        continue;
      }
      const kept = this.deps.backups.path(change.from, change.name);
      if (!(await this.deps.backups.has(change.from, change.name))) {
        report.leftAlone.push(change.name);
        continue;
      }
      await putBack(kept, change.from, path);
      report.restored.push(change.name);
    }

    const history = installation.history.slice(0, -1);
    const files = await this.filesFromHistory(history, installation.files, installation.exeDir);
    await this.state.update((draft) => {
      if (history.length === 0) {
        // The change that was undone was the install itself, so the game is not managed any more.
        delete draft.installations[gameId];
      } else {
        draft.installations[gameId] = { ...installation, history, files, lastVerifiedAt: undefined, lastVerifyOk: undefined };
      }
    });
    await this.pruneBackups();
    return report;
  }

  /** Brings every game that has an update up to date, one after the other. A game that needs
 * a decision is left alone and named, so nothing is ever done without the user knowing. */
  async updateAll(dlssPath?: string): Promise<BatchReport> {
    if (dlssPath) await this.setDlssFile(dlssPath);
    const report: BatchReport = { updated: [], skipped: [], dlssVersion: this.state.current.dlssFile?.version || null };
    const outdated = (await this.snapshot()).games.filter((game) => game.status === "update");
    for (const game of outdated) {
      const plan = await this.plan(game.id);
      const blocked = plan.checks.find((check) => check.status === "blocked");
      if (blocked) {
        report.skipped.push({ name: game.name, reason: blocked.message });
        continue;
      }
      const decisions = plan.checks.filter((check) => check.status === "warning");
      if (decisions.length > 0) {
        report.skipped.push({ name: game.name, reason: `It needs a decision first: ${decisions[0]?.message ?? ""}` });
        continue;
      }
      try {
        await this.apply(game.id, true, false);
        report.updated.push(game.name);
      } catch (error) {
        report.skipped.push({ name: game.name, reason: toFailure(error).message });
      }
    }
    return report;
  }

  /** Stops taking care of a game. Nothing in the game folder is touched, so a game that had
   * DLSS 5 before DLSS Mate came keeps it exactly as it was. */
  async release(gameId: string): Promise<ReleaseReport> {
    this.requireInstallation(gameId);
    await this.state.update((draft) => {
      delete draft.installations[gameId];
    });
    await this.pruneBackups();
    return { gameId };
  }

  async verify(gameId: string): Promise<VerifyReport> {
    const installation = this.requireInstallation(gameId);
    const files = await verifyInstallation(installation.exeDir, installation);
    const ok = files.every((file) => file.status === "ok");
    const checkedAt = this.now().toISOString();
    await this.state.update((draft) => {
      const entry = draft.installations[gameId];
      if (entry) {
        entry.lastVerifiedAt = checkedAt;
        entry.lastVerifyOk = ok;
      }
    });
    return { gameId, ok, checkedAt, files };
  }

  /** Takes DLSS 5 out of a game. Files that were there before DLSS Mate came are put back. */
  async remove(gameId: string): Promise<RemoveReport> {
    const installation = this.requireInstallation(gameId);
    const game = this.requireGame(gameId);
    await this.assertGameClosed(game);
    const outcome = await removeInstallation(installation.exeDir, installation, this.deps.backups);
    if (outcome.settingsBackup !== null) await this.writeProfile(gameId, outcome.settingsBackup);
    await this.state.update((draft) => {
      delete draft.installations[gameId];
    });
    await this.pruneBackups();
    return { gameId, removed: outcome.removed, restored: outcome.restored, keptChanged: outcome.keptChanged, missing: outcome.missing };
  }

  async componentStates(): Promise<ComponentState[]> {
    return this.deps.components.status();
  }

  async ensureComponents(): Promise<ComponentState[]> {
    await this.deps.components.ensureAll();
    return this.deps.components.status();
  }

  /** Searches the folders of the given games for the DLSS 5 file and checks every find. */
  async scanForDlssFile(gameIds: string[]): Promise<DlssCandidate[]> {
    const games = this.state.current.games.filter((game) => gameIds.includes(game.id));
    const found = await mapLimit(games, 3, async (game, index) => {
      this.deps.progress({ kind: "scan", label: game.name, current: index + 1, total: games.length });
      if (!(await isDirectory(game.installDir))) return [];
      const files = await findFiles(game.installDir, /^nvngx_dlssnr\.dll$/i, { maxDepth: 5 });
      return files.map((file) => ({ path: file.path, gameName: game.name }));
    });
    return this.describeDlssFiles(found.flat());
  }

  /** Looks through the games DLSS Mate does not manage for a DLSS 5 file that is newer than the chosen one. */
  async findNewer(): Promise<NewerDlssFile> {
    const current = this.state.current.dlssFile;
    const games = this.state.current.games.filter((game) => !(game.id in this.state.current.installations));
    const found = await this.scanForDlssFile(games.map((game) => game.id));
    const best = newest(
      found.filter((candidate) => candidate.signature.ok && candidate.sha256 !== null),
      (candidate) => candidate.version,
    );
    if (!best?.version) return { newer: null };
    if (current?.version && compareVersions(best.version, current.version) <= 0) return { newer: null };
    if (current && best.sha256 === current.sha256) return { newer: null };
    return { newer: best };
  }

  async inspectDlssFile(path: string): Promise<DlssCandidate> {
    if (!(await isFile(path))) throw new AppError("dlss-file-missing", "This file does not exist.");
    const [candidate] = await this.describeDlssFiles([{ path, gameName: gameNameFor(this.state.current.games, path) }]);
    if (!candidate) throw new AppError("dlss-file-missing", "This file could not be read.");
    return candidate;
  }

  /** Gets the app ready after a start, in the background: it chooses a DLSS 5 file when none
 * is chosen, fetches the components so the first install does not have to wait for them,
 * and looks for a DLSS 5 file that is newer than the chosen one. */
  async prepare(): Promise<PrepareReport> {
    const result: PrepareReport = { snapshot: await this.snapshot(), dlssFile: null, newer: null, problem: null };
    if (!this.state.current.dlssFile) {
      // Look where it usually is: right next to a game's program.
      const unmanaged = this.state.current.games.filter((game) => !(game.id in this.state.current.installations) && game.exeDir);
      const found: { path: string; gameName: string }[] = [];
      for (const game of unmanaged) {
        const path = join(game.exeDir, this.rendererName);
        if (await isFile(path)) found.push({ path, gameName: game.name });
      }
      const best = newest(
        (await this.describeDlssFiles(found)).filter((candidate) => candidate.signature.ok),
        (candidate) => candidate.version,
      );
      if (best?.version) {
        await this.setDlssFile(best.path);
        result.dlssFile = { version: best.version, from: best.gameName };
      }
    }
    try {
      await this.deps.components.ensureAll();
    } catch (error) {
      result.problem = toFailure(error).message;
    }
    result.newer = this.state.current.dlssFile ? (await this.findNewer()).newer : null;
    result.snapshot = await this.snapshot();
    return result;
  }

  /** The folder where DLSS Mate keeps its own files on this computer. */
  dataFolder(): string {
    return this.deps.dataDir;
  }

  async backupsUsage(): Promise<{ files: number; bytes: number }> {
    return this.deps.backups.usage();
  }

  /** Takes a DLSS 5 file into DLSS Mate's own library after checking NVIDIA's signature on it. */
  async setDlssFile(path: string): Promise<Snapshot> {
    if (!(await isFile(path))) throw new AppError("dlss-file-missing", "This file does not exist.");
    const { ok, info } = await this.deps.signatures.check(path, this.catalog.dlssFile.signer);
    if (!ok) {
      throw new AppError("dlss-not-nvidia", "This file is not signed by NVIDIA, so DLSS Mate will not use it.", info.message ?? undefined);
    }
    const size = (await stat(path)).size;
    const digest = await sha256File(path, (bytes) => {
      this.deps.progress({ kind: "verify", label: "Checking the DLSS 5 file", current: bytes, total: size });
    });
    if (!digest) throw new AppError("dlss-file-missing", "This file could not be read.");

    const folder = join(this.deps.dataDir, "library", digest.sha256);
    const target = join(folder, this.rendererName);
    const kept = await sha256File(target);
    if (!kept || kept.sha256 !== digest.sha256) {
      await ensureDirectory(folder);
      const temporary = `${target}.dlssmate-new`;
      await unlink(temporary).catch(() => undefined);
      await copyFile(path, temporary, constants.COPYFILE_EXCL);
      const copy = await sha256File(temporary);
      if (!copy || copy.sha256 !== digest.sha256) {
        await unlink(temporary).catch(() => undefined);
        throw new AppError("dlss-copy", "The DLSS 5 file could not be copied intact.");
      }
      await unlink(target).catch(() => undefined);
      await rename(temporary, target);
    }
    const record: DlssFileRecord = {
      path: target,
      originalPath: path,
      sourceLabel: gameNameFor(this.state.current.games, path),
      version: tidyVersion(info.version),
      sha256: digest.sha256,
      bytes: digest.bytes,
      addedAt: this.now().toISOString(),
    };
    await this.state.update((draft) => {
      draft.dlssFile = record;
    });
    return this.snapshot();
  }

  /** Forgets the DLSS 5 file and removes the copy DLSS Mate made of it. */
  async clearDlssFile(): Promise<Snapshot> {
    const record = this.state.current.dlssFile;
    if (record && isInside(join(this.deps.dataDir, "library"), record.path)) {
      await unlink(record.path).catch(() => undefined);
      await rmdir(dirname(record.path)).catch(() => undefined);
    }
    await this.state.update((draft) => {
      draft.dlssFile = null;
    });
    return this.snapshot();
  }

  /** Opens a folder in Explorer, but only one DLSS Mate knows about. */
  async openFolder(path: string): Promise<void> {
    const known = [this.deps.dataDir, ...this.state.current.games.flatMap((game) => [game.installDir, game.exeDir])].filter((item) => item.length > 0);
    if (!known.some((item) => folderKey(item) === folderKey(path))) throw new AppError("path-unknown", "This folder is not known to DLSS Mate.");
    await this.deps.openPath(path);
  }

  /** Hashes a file for the list, and answers from memory while the file stays the same. */
  private async digestCached(path: string): Promise<Digest | null> {
    let info;
    try {
      info = await stat(path);
    } catch {
      return null;
    }
    if (!info.isFile()) return null;
    const key = `${path}|${info.size}|${info.mtimeMs}`;
    let pending = this.digests.get(key);
    if (!pending) {
      pending = sha256File(path);
      this.digests.set(key, pending);
      pending.catch(() => this.digests.delete(key));
    }
    return pending;
  }

  /** The files DLSS Mate takes responsibility for, worked out from a change history:
   * for each file, the hash the latest change left it with. */
  private async filesFromHistory(history: HistoryEntry[], known: Installation["files"], exeDir: string): Promise<Installation["files"]> {
    const hashes = new Map<string, string>();
    for (const entry of history) {
      for (const change of entry.changes) hashes.set(change.name, change.to ?? "");
    }
    const files: Installation["files"] = [];
    for (const [name, sha256] of hashes) {
      const before = known.find((file) => file.name === name) ?? null;
      files.push({
        name,
        component: before?.component ?? this.componentOf(name),
        sha256,
        bytes: (await stat(join(exeDir, name)).catch(() => null))?.size ?? before?.bytes ?? 0,
        kind: name === SETTINGS_FILE ? "settings" : "binary",
      });
    }
    return files;
  }

  /** True for the files that make DLSS 5 what it is: ReShade, the add-on and the DLSS 5 file.
   * The NVIDIA Streamline libraries are not among them, because games ship those themselves. */
  private belongsToDlss5(name: string): boolean {
    if (name === this.rendererName) return true;
    return this.outputs.some((output) => output.component !== "streamline" && output.name === name);
  }

  private componentOf(name: string): string {
    return this.outputs.find((output) => output.name === name)?.component ?? (name === this.rendererName ? "dlss" : "settings");
  }

  private componentVersions(): Record<string, string> {
    return Object.fromEntries(COMPONENT_KEYS.map((key) => [key, this.catalog.components[key].version]));
  }

  private async pruneBackups(): Promise<void> {
    const referenced = new Set<string>();
    for (const installation of Object.values(this.state.current.installations)) {
      for (const entry of installation.history) {
        for (const change of entry.changes) {
          if (change.from) referenced.add(change.from);
        }
      }
    }
    await this.deps.backups.prune(referenced);
  }

  private requireGame(gameId: string): GameRecord {
    const game = this.state.current.games.find((entry) => entry.id === gameId);
    if (!game) throw new AppError("game-unknown", "This game is not in the list anymore. Look for games again.");
    return game;
  }

  private requireInstallation(gameId: string): Installation {
    const installation = this.state.current.installations[gameId];
    if (!installation) throw new AppError("not-installed", "DLSS Mate has not installed this game.");
    return installation;
  }

  private async assertGameClosed(game: GameRecord): Promise<void> {
    const running = await findRunningProcessesUnder(game.installDir, this.run);
    if (running.length) {
      throw new AppError("game-running", `Close ${unique(running.map((process) => process.name)).join(", ")} first.`);
    }
  }

  private async describeDlssFiles(found: { path: string; gameName: string }[]): Promise<DlssCandidate[]> {
    const signatures = await this.deps.signatures.readMany(found.map((item) => item.path));
    const candidates: DlssCandidate[] = [];
    for (const [index, item] of found.entries()) {
      const info = signatures.get(item.path) ?? UNKNOWN_SIGNATURE;
      const digest = await sha256File(item.path);
      candidates.push({
        path: item.path,
        gameName: item.gameName,
        version: tidyVersion(info.version),
        bytes: digest?.bytes ?? 0,
        sha256: digest?.sha256 ?? null,
        signature: { ...info, ok: isSignedBy(info, this.catalog.dlssFile.signer) },
      });
      this.deps.progress({ kind: "verify", label: item.gameName, current: index + 1, total: found.length });
    }
    return candidates;
  }

  private profilePath(gameId: string): string {
    return join(this.deps.dataDir, "profiles", gameId, SETTINGS_FILE);
  }

  private async readProfile(gameId: string): Promise<string | null> {
    return readFile(this.profilePath(gameId), "utf8").catch(() => null);
  }

  /** Keeps a game's settings for the next install, as they were. */
  private async writeProfile(gameId: string, settings: string): Promise<void> {
    const path = this.profilePath(gameId);
    await ensureDirectory(dirname(path));
    await writeFile(path, settings, "utf8");
  }
}

/** Keeps the first entry, which says what was there before DLSS Mate, and the most recent few. */
function trimHistory(history: HistoryEntry[]): HistoryEntry[] {
  if (history.length <= HISTORY_LENGTH) return history;
  return [history[0] as HistoryEntry, ...history.slice(-(HISTORY_LENGTH - 1))];
}
