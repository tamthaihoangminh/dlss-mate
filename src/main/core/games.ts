import { createHash } from "node:crypto";
import { basename, dirname, join, normalize } from "node:path";
import { FILES_CHANGED_TEXT, FOLDER_MISSING_TEXT, NEEDS_PROGRAM_TEXT, type Detection, type GameRecord, type GameStatus, type GameView, type Installation } from "@shared/types";
import { findFiles, isDirectory, isFile, pathExists, type FoundFile } from "./fsx";
import { sha256File, type Digest } from "./hash";

/** Folders that never hold the game itself. Skipping them keeps a scan fast on large games. */
const SKIPPED_DIRS =
  /^(?:redist|_commonredist|commonredist|directx|directx_jun2010|vcredist|prerequisites|installer|\.redist|_rust|locales|movies|videos|screenshots|logs?|saves?|cache|cef|editor|content|paks)$/i;

/** Names of helper programs that ship with games and are never the game. */
const NOT_THE_GAME =
  /launcher|redist|vcredist|dxsetup|dotnet|crash|handler|helper|report|unins\d*|setup|install|prereq|swiftshader|ffmpeg|tool|server|updater|patch|repair|diagnostic|benchmark|config|bootstrap|cefsharp|compiler|dxil|dxc|vulkan/i;

const MIN_GAME_BYTES = 512 * 1024;

const ANTI_CHEAT_LABELS: { pattern: RegExp; label: string }[] = [
  { pattern: /easyanticheat|easyanti-cheat/i, label: "EasyAntiCheat" },
  { pattern: /battleye|beservice/i, label: "BattlEye" },
  { pattern: /gameguard|nprotect/i, label: "nProtect GameGuard" },
  { pattern: /xigncode/i, label: "XIGNCODE" },
  { pattern: /xtrap/i, label: "Xtrap" },
  { pattern: /punkbuster|pbsetup/i, label: "PunkBuster" },
  { pattern: /denuvo/i, label: "Denuvo" },
  { pattern: /equ8/i, label: "EQU8" },
  { pattern: /ace[-_ ]?base/i, label: "ACE" },
  { pattern: /anti[-_ ]?cheat/i, label: "An anti-cheat system" },
];

const DLSS_FILE_NAMES = ["nvngx_dlss.dll", "nvngx.dll", "nvngx_dlssg.dll", "nvngx_dlssd.dll", "sl.interposer.dll", "sl.dlss.dll"];

/** A stable id for a game: Steam games by app id, all others by their folder. */
export function gameIdFor(source: GameRecord["source"], key: string): string {
  if (source === "steam") return `steam-${key}`;
  const digest = createHash("sha256").update(normalize(key).toLowerCase()).digest("hex").slice(0, 16);
  return `manual-${digest}`;
}

/** Orders executable candidates so the real game comes first.
 *
 * Name matters more than size: anything that looks like a launcher or a helper drops to the
 * end, an executable named after the game or ending in "Shipping" moves up. */
export function rankExeCandidates(files: FoundFile[], gameName: string): FoundFile[] {
  const words = gameName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
  const scored = files.map((file) => {
    const stem = file.name.toLowerCase().replace(/\.exe$/, "");
    const folders = file.parentDir.split(/[\\/]/);
    let score = Math.sqrt(file.bytes);
    if (NOT_THE_GAME.test(stem)) score -= 2000;
    if (words.some((word) => stem.includes(word))) score += 1500;
    if (stem.endsWith("shipping")) score += 500;
    if (folders.some((folder) => /win64|x64|bin64|binaries/i.test(folder))) score += 100;
    return { file, score };
  });
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.file);
}

/** Finds the executable candidates of an installed game, best guess first. */
export async function findExeCandidates(installDir: string, gameName: string, limit = 5): Promise<FoundFile[]> {
  if (!(await isDirectory(installDir))) return [];
  const executables = await findFiles(installDir, /\.exe$/i, { maxDepth: 4, ignoreDirs: SKIPPED_DIRS });
  const largeEnough = executables.filter((file) => file.bytes >= MIN_GAME_BYTES);
  return rankExeCandidates(largeEnough, gameName).slice(0, limit);
}

/** Names the anti-cheat systems it can see in the game folder.
 * It cannot see a system that lives outside the folder, such as a kernel driver. */
export async function detectAntiCheat(installDir: string): Promise<string[]> {
  const files = await findFiles(installDir, /./, { maxDepth: 4, ignoreDirs: SKIPPED_DIRS, statFiles: false });
  const labels = new Set<string>();
  for (const file of files) {
    // The first name that fits is the one used, so "EasyAntiCheat" is not also "an anti-cheat system".
    for (const { pattern, label } of ANTI_CHEAT_LABELS) {
      if (pattern.test(file.name)) {
        labels.add(label);
        break;
      }
    }
  }
  return [...labels].sort();
}

/** True when the game folder already holds NVIDIA's DLSS, which lets DLSS 5 use the better hook. */
export async function detectDlss(exeDir: string): Promise<boolean> {
  for (const name of DLSS_FILE_NAMES) {
    if (await isFile(join(exeDir, name))) return true;
  }
  return false;
}

export interface DiskPresence {
  /** Files with one of our names that are present and match the pinned hash. */
  ours: string[];
  /** Files with one of our names that are present but differ from the pinned hash. */
  foreign: string[];
}

/** Looks at the game folder for the file names DLSS Mate uses and tells ours from someone else's. */
export async function inspectDisk(exeDir: string, expected: { name: string; sha256: string }[]): Promise<DiskPresence> {
  const result: DiskPresence = { ours: [], foreign: [] };
  for (const item of expected) {
    const path = join(exeDir, item.name);
    if (!(await isFile(path))) continue;
    const digest = await sha256File(path);
    if (digest?.sha256 === item.sha256) result.ours.push(item.name);
    else result.foreign.push(item.name);
  }
  return result;
}

export async function buildDetection(
  game: GameRecord,
  exeDir: string,
  expected: { name: string; sha256: string }[],
): Promise<Detection> {
  if (!(await isDirectory(exeDir))) {
    return { exeCandidates: [], hasDlss: false, antiCheat: [], foreignFiles: [], ourFilesPresent: [] };
  }
  const candidates = await findExeCandidates(game.installDir, game.name);
  const [hasDlss, antiCheat, disk] = await Promise.all([detectDlss(exeDir), detectAntiCheat(game.installDir), inspectDisk(exeDir, expected)]);
  return {
    exeCandidates: candidates.map((file) => file.path),
    hasDlss,
    antiCheat,
    foreignFiles: disk.foreign,
    ourFilesPresent: disk.ours,
  };
}

const STATUS_TEXT: Record<GameStatus, string> = {
  "not-installed": "No DLSS 5",
  detected: "DLSS 5 is already in this game",
  installed: "DLSS 5 installed",
  verified: "DLSS 5 installed and checked",
  update: "Update available",
  attention: "Needs attention",
};

export function statusText(status: GameStatus): string {
  return STATUS_TEXT[status];
}

/** A file DLSS Mate would put in a game folder now, with the hash it should have. */
export interface WantedFile {
  name: string;
  sha256: string;
}

/** Decides what the Games list shows for one game, from what is saved and what is on disk.
 *
 * `wanted` is what DLSS Mate would put there now. `hashOf` reads a file's hash, and may answer
 * from a cache: the list only uses it to tell whether a game it does not manage yet is current. */
export async function buildGameView(
  game: GameRecord,
  installations: Record<string, Installation>,
  wanted: WantedFile[],
  hashOf: (path: string) => Promise<Digest | null>,
): Promise<GameView> {
  const managed = game.id in installations;
  if (!(await isDirectory(game.installDir))) {
    return { ...game, status: "attention", statusText: FOLDER_MISSING_TEXT, hasDlss: false, managed, outdated: [] };
  }
  if (!game.exeDir || !(await isDirectory(game.exeDir)) || !(await isFile(join(game.exeDir, game.exeName)))) {
    return { ...game, status: "attention", statusText: NEEDS_PROGRAM_TEXT, hasDlss: false, managed, outdated: [] };
  }
  const base: GameView = {
    ...game,
    status: "not-installed",
    statusText: STATUS_TEXT["not-installed"],
    hasDlss: await detectDlss(game.exeDir),
    managed,
    outdated: [],
  };
  const installation = installations[game.id];
  if (installation) {
    if (installation.lastVerifyOk === false) return { ...base, status: "attention", statusText: FILES_CHANGED_TEXT };
    // For a game it manages, the record says what is there. Files that are not the wanted
    // versions any more can be brought up to date with one click.
    const outdated = wanted.filter(
      (item) => installation.files.some((file) => file.name === item.name && file.kind === "binary" && file.sha256 !== item.sha256),
    );
    if (outdated.length > 0) return { ...base, outdated: outdated.map((item) => item.name), status: "update", statusText: STATUS_TEXT.update };
    return { ...base, status: installation.lastVerifyOk ? "verified" : "installed", statusText: STATUS_TEXT[installation.lastVerifyOk ? "verified" : "installed"] };
  }

  const addon = await isFile(join(game.exeDir, "renodx-dlss.addon64"));
  const renderer = await isFile(join(game.exeDir, "nvngx_dlssnr.dll"));
  if (!(addon && renderer)) return base;
  const outdated: string[] = [];
  for (const item of wanted) {
    const digest = await hashOf(join(game.exeDir, item.name));
    if (digest && digest.sha256 !== item.sha256) outdated.push(item.name);
  }
  return outdated.length > 0 ? { ...base, outdated, status: "update", statusText: STATUS_TEXT.update } : { ...base, status: "detected", statusText: STATUS_TEXT.detected };
}

/** Fills in the executable guess for a game that has none yet. */
export async function withGuessedExe(game: GameRecord): Promise<GameRecord> {
  if (game.exeDir && (await pathExists(join(game.exeDir, game.exeName)))) return game;
  const [best] = await findExeCandidates(game.installDir, game.name, 1);
  if (!best) return { ...game, exeDir: "", exeName: "" };
  return { ...game, exeDir: dirname(best.path), exeName: basename(best.path) };
}
