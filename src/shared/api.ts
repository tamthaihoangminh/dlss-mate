import type { input } from "zod";
import type { RequestName } from "./channels";
import type { CONTRACTS } from "./contracts";
import type {
  ApplyResult,
  BatchReport,
  ComponentState,
  Detection,
  DlssCandidate,
  GameIcon,
  GraphicsCard,
  InstallPlan,
  IpcResult,
  NewerDlssFile,
  PrepareReport,
  Progress,
  ReleaseReport,
  RemoveReport,
  RevertReport,
  Snapshot,
  VerifyReport,
} from "./types";

/** What a request accepts, in the shape the window sends it. */
export type RequestInput<N extends RequestName> = input<(typeof CONTRACTS)[N]>;

/** What each request gives back when it succeeds. */
export interface RequestResults {
  "app/getState": Snapshot;
  "app/setTheme": void;
  "app/openExternal": void;
  "app/openDataFolder": void;
  "app/prepare": PrepareReport;
  "app/setSeenWelcome": void;
  "app/acceptTerms": void;
  "library/scan": Snapshot;
  "library/addManual": Snapshot;
  "library/forgetGame": Snapshot;
  "library/pickFolder": string | null;
  "library/pickFile": string | null;
  "library/openFolder": void;
  "game/detect": Detection;
  "game/setExe": Snapshot;
  "game/plan": InstallPlan;
  "game/apply": ApplyResult;
  "game/revert": RevertReport;
  "game/release": ReleaseReport;
  "game/updateAll": BatchReport;
  "game/verify": VerifyReport;
  "game/icon": GameIcon | null;
  "game/remove": RemoveReport;
  "components/status": ComponentState[];
  "components/ensure": ComponentState[];
  "dlssFile/scanGames": DlssCandidate[];
  "dlssFile/findNewer": NewerDlssFile;
  "dlssFile/inspect": DlssCandidate;
  "dlssFile/set": Snapshot;
  "dlssFile/clear": Snapshot;
  "backups/usage": { files: number; bytes: number };
  "app/dataFolder": string;
  "app/graphicsCard": GraphicsCard;
}

/** The only object the window is given. It can send the requests above and hear about progress. */
export interface DlssMateApi {
  request<N extends RequestName>(name: N, input: RequestInput<N>): Promise<IpcResult<RequestResults[N]>>;
  onProgress(listener: (progress: Progress) => void): () => void;
  readonly platform: string;
  readonly version: string;
}
