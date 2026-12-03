export type Theme = "dark" | "darker" | "light" | "system";

export type GameSource = "steam" | "manual";

/** A game as it is stored. Anything derived (checks, candidates) is recomputed on demand. */
export interface GameRecord {
  id: string;
  name: string;
  source: GameSource;
  installDir: string;
  steamAppId?: string;
  /** Folder that holds the real game executable. */
  exeDir: string;
  exeName: string;
}

/** "update" means DLSS 5 is there, but not in the versions DLSS Mate would put there now. */
export type GameStatus = "not-installed" | "detected" | "installed" | "verified" | "update" | "attention";

/** What the list says when a game needs something from the user. The page reads these. */
export const NEEDS_PROGRAM_TEXT = "Choose the game's program";
export const FOLDER_MISSING_TEXT = "Game folder not found";
export const FILES_CHANGED_TEXT = "Files changed since DLSS Mate checked them";

export interface GameView extends GameRecord {
  status: GameStatus;
  statusText: string;
  /** The game ships NVIDIA's DLSS, which lets DLSS 5 use the better hook method. */
  hasDlss: boolean;
  managed: boolean;
  /** Files in the folder that are not the versions DLSS Mate would put there now. */
  outdated: string[];
}

export type HookMode = "upscaled" | "present";

export interface CatalogFile {
  entry: string;
  output: string;
  sha256: string;
  signer: string | null;
}

export interface CatalogComponent {
  label: string;
  version: string;
  publisher: string;
  sourcePage: string;
  url: string;
  fileName: string;
  sha256: string;
  bytes: number;
  container: "zip";
  signed?: boolean;
  files: CatalogFile[];
}

export interface Catalog {
  schemaVersion: number;
  notes: string;
  components: {
    reshade: CatalogComponent;
    streamline: CatalogComponent;
    addon: CatalogComponent;
  };
  dlssFile: { output: string; signer: string };
  knownHashes: Record<string, string>;
}

export type ComponentKey = keyof Catalog["components"];

export interface SignatureInfo {
  status: string;
  signer: string | null;
  thumbprint: string | null;
  message: string | null;
  /** The product version written into the file, such as "310.9.16.0". */
  version: string | null;
  ok: boolean;
}

export interface DlssFileRecord {
  /** Copy kept in the app's own data folder. */
  path: string;
  originalPath: string;
  sourceLabel: string;
  version: string;
  sha256: string;
  bytes: number;
  addedAt: string;
}

export interface InstalledFile {
  name: string;
  component: string;
  sha256: string;
  bytes: number;
  /** "settings" files are expected to change when the user tunes things in game. */
  kind: "binary" | "settings";
}

/** One file that was put in place: what was there before (`from`), and what is there now (`to`).
 * A hash in `from` is also the name of the copy of that file in the backup. */
export interface FileChange {
  name: string;
  from: string | null;
  to: string | null;
}

export interface HistoryEntry {
  id: string;
  at: string;
  /** "install" is when DLSS Mate first took the game on, "update" is every change after that. */
  action: "install" | "update";
  /** True when DLSS 5 was already in the folder, put there by someone else. */
  takeover: boolean;
  /** On a take-over: how many files that were already there were replaced, each with a copy kept. */
  updated: number;
  /** The DLSS 5 version that was put in place, when the change touched it. */
  dlssVersion: string | null;
  changes: FileChange[];
}

export interface Installation {
  gameId: string;
  exeDir: string;
  hookMode: HookMode;
  installedAt: string;
  files: InstalledFile[];
  componentVersions: Record<string, string>;
  /** How the folder came to be as it is, oldest first. The first entry says what was there before DLSS Mate. */
  history: HistoryEntry[];
  /** The user confirmed that DLSS 5 will be used offline only in this game. */
  acknowledgedAntiCheat: boolean;
  lastVerifiedAt?: string;
  lastVerifyOk?: boolean;
}

export interface Settings {
  theme: Theme;
  /** True once the welcome page was shown and left. It shows again only when asked for. */
  seenWelcome: boolean;
  /** The dates on the Terms of Service and on the Privacy Policy the person agreed to, as
   * "2026-11-29/2026-12-03". Null until then. When a date on either page changes, the person is
   * asked again. */
  termsAccepted: string | null;
}

export interface AppState {
  version: number;
  games: GameRecord[];
  installations: Record<string, Installation>;
  dlssFile: DlssFileRecord | null;
  settings: Settings;
}

/** Whether the computer's NVIDIA card can run DLSS 5. NVIDIA makes DLSS 5 for the RTX 50 series. */
export type CardVerdict = "ready" | "older" | "unsuitable" | "unknown";

/** The graphics cards of the computer, as far as DLSS 5 cares. */
export interface GraphicsCard {
  /** The NVIDIA card, as Windows names it. Null when there is none, or its name could not be read. */
  name: string | null;
  verdict: CardVerdict;
  /** Every other card, each once. */
  others: string[];
}

/** The icon of a game, as a picture the window can show. */
export interface GameIcon {
  /** An icon file with one picture in it, carried inside the text as data. */
  ico: string;
}

/** Everything the window shows, sent again after every change. */
export interface Snapshot {
  state: AppState;
  games: GameView[];
}

export type CheckStatus = "ok" | "warning" | "blocked";

export interface Check {
  id: string;
  status: CheckStatus;
  message: string;
}

export interface PlannedFile {
  name: string;
  component: string;
  sha256: string;
  signer: string | null;
  /** "write" places it (and keeps a copy of anything it replaces), "keep" leaves an identical file alone. */
  action: "write" | "keep";
}

export interface InstallPlan {
  gameId: string;
  exeDir: string;
  hookMode: HookMode;
  files: PlannedFile[];
  checks: Check[];
  needsAntiCheatAck: boolean;
  blocked: boolean;
  /** Files that are in the folder now and would be replaced. A copy of each is kept first. */
  replaces: string[];
  /** True when DLSS Mate can go ahead without asking: nothing is in the way and nothing needs a decision. */
  oneClick: boolean;
  /** Where the DLSS 5 file comes from: the copy DLSS Mate keeps, or, when none is kept yet, the one this game already has. */
  dlssSource: "library" | "game" | null;
  /** True when DLSS 5 was already in the folder, put there by someone else. Its settings file then belongs to that install. */
  takeover: boolean;
  downloads: { label: string; bytes: number }[];
}

export type ProgressKind = "scan" | "download" | "install" | "verify";

export interface Progress {
  kind: ProgressKind;
  label: string;
  current: number;
  total: number;
}

export interface FileCheck {
  name: string;
  component: string;
  expected: string;
  actual: string | null;
  bytes: number | null;
  status: "ok" | "changed" | "missing";
}

export interface VerifyReport {
  gameId: string;
  ok: boolean;
  checkedAt: string;
  files: FileCheck[];
}

export interface RemoveReport {
  gameId: string;
  removed: string[];
  /** Files that were there before DLSS Mate and that it put back. */
  restored: string[];
  keptChanged: string[];
  missing: string[];
}

export interface ComponentFileState {
  name: string;
  output: string;
  cached: boolean;
  ok: boolean;
  signer: string | null;
}

export interface ComponentState {
  key: string;
  label: string;
  version: string;
  publisher: string;
  sourcePage: string;
  signed: boolean;
  downloaded: boolean;
  ready: boolean;
  files: ComponentFileState[];
}

export interface DlssCandidate {
  path: string;
  gameName: string;
  version: string | null;
  bytes: number;
  sha256: string | null;
  signature: SignatureInfo;
}

export interface Detection {
  exeCandidates: string[];
  hasDlss: boolean;
  antiCheat: string[];
  /** Files with one of our output names that are present but are not ours. */
  foreignFiles: string[];
  ourFilesPresent: string[];
}

/** What one change to a game did. */
export interface ChangeReport {
  gameId: string;
  /** "install" is when DLSS Mate first took the game on, "update" is every change after that. */
  action: "install" | "update";
  /** Files that were not there before. */
  added: string[];
  /** Files that took the place of files that were there. A copy of each old file is kept. */
  replaced: string[];
  dlssVersion: string | null;
  /** True when DLSS 5 was already in the game and DLSS Mate only took over. */
  takeover: boolean;
}

/** The answer to a request to install or update. Either it was done, or the game needs a decision first. */
export type ApplyResult = { kind: "done"; report: ChangeReport } | { kind: "confirm"; plan: InstallPlan };

/** The answer to looking for a newer DLSS 5 file: the file, or null when there is none. */
export interface NewerDlssFile {
  newer: DlssCandidate | null;
}

export interface ReleaseReport {
  gameId: string;
}

export interface RevertReport {
  gameId: string;
  /** Files that were put back from the backup. */
  restored: string[];
  /** Files DLSS Mate had added, which are taken out again. */
  removed: string[];
  /** Files that changed since DLSS Mate last wrote them, and were not touched. */
  leftAlone: string[];
}

export interface BatchReport {
  updated: string[];
  /** Games that were left alone, with the reason in a sentence. */
  skipped: { name: string; reason: string }[];
  dlssVersion: string | null;
}

/** What the app did when it started and got ready in the background. */
export interface PrepareReport {
  snapshot: Snapshot;
  /** The DLSS 5 file the app chose by itself, because none was chosen yet. */
  dlssFile: { version: string; from: string } | null;
  /** A DLSS 5 file newer than the chosen one, found in one of the games. */
  newer: DlssCandidate | null;
  /** Why the components could not be made ready, when they could not. They are fetched again at the next start. */
  problem: string | null;
}

export interface Failure {
  code: string;
  message: string;
  details?: string;
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: Failure };

export interface OpenExternalRequest {
  url: string;
}
