import { create } from "zustand";
import type { DlssCandidate, GraphicsCard, InstallPlan, Snapshot, VerifyReport } from "@shared/types";
import { describe, isSnapshot, request } from "./api";
import type { DocumentKey } from "./documents";
import type { Tone } from "./status";

export type Route =
  | { kind: "games" }
  | { kind: "game"; gameId: string }
  | { kind: "howItWorks" }
  | { kind: "dlssFile" }
  | { kind: "settings" }
  | { kind: "document"; document: DocumentKey };

export type DialogState =
  | { kind: "install"; gameId: string; plan: InstallPlan }
  | { kind: "remove"; gameId: string }
  | { kind: "release"; gameId: string }
  | { kind: "exe"; gameId: string }
  | { kind: "forgetGame"; gameId: string }
  | { kind: "forgetDlssFile" };

export interface ToastItem {
  id: number;
  /** What the message is about, such as a game. A new message about the same thing takes the
   * place of the old one, so two messages never contradict each other. */
  key?: string;
  tone: Tone;
  title: string;
  message: string;
  /** One thing the person may want to do right after, such as undoing an update. */
  action?: { label: string; run: () => void };
}

/** The game an action is about, when it is about every game at once. */
export const EVERY_GAME = "*";

interface Store {
  snapshot: Snapshot | null;
  route: Route;
  dialog: DialogState | null;
  toasts: ToastItem[];
  progress: { kind: string; label: string; current: number; total: number } | null;
  /** What is running right now, as a word for a button: "Installing". One action runs at a time. */
  busy: string | null;
  /** The game the running action is about, so that only that game's buttons say so. */
  busyGameId: string | null;
  /** Which Windows window is open and waiting for an answer: one to choose a folder or a file. */
  picking: "folder" | "file" | null;
  /** The last check of each game's files, by game id. */
  verify: Record<string, VerifyReport>;
  /** A DLSS 5 file newer than the chosen one, found in one of the games. */
  newer: DlssCandidate | null;
  /** True once the app has got ready after this start: looked for games and fetched the components. */
  ready: boolean;
  /** Why the components could not be made ready, when they could not. */
  problem: string | null;
  /** True while the welcome page is shown because this is the first start. */
  welcome: boolean;
  /** Whether the Terms of Service and the Privacy Policy have been agreed to as they are now.
   * "waiting" until what was saved has been read. Until it is "given", the app shows nothing else
   * and does nothing else. */
  consent: "waiting" | "needed" | "given";
  /** The graphics cards of this computer, once they are known. */
  card: GraphicsCard | null;
  /** The icon of each game as a picture the window can show, by game id. Empty for a game whose
   * icon is not read yet or that has none. */
  icons: Record<string, string>;
  /** The program file each icon was read from, so that a new program gets a new icon. */
  iconOf: Record<string, string>;
  navigate: (route: Route) => void;
  openDialog: (dialog: DialogState) => void;
  closeDialog: () => void;
  apply: (snapshot: Snapshot) => void;
  toast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: number) => void;
  /** Runs one request at a time, shows its failure as a toast, and takes over a new snapshot.
   * `gameId` names the game the request is about, for the buttons of that game. */
  run: <T>(label: string, action: () => Promise<T>, after?: (result: T) => Promise<void> | void, gameId?: string) => Promise<T | null>;
}

let nextToastId = 1;

/** The program file an icon belongs to. */
const programOf = (game: { exeDir: string; exeName: string }): string => `${game.exeDir}\\${game.exeName}`;

/** The games whose icon is being read right now, so that it is asked for once. */
const iconRequests = new Set<string>();

/** Gets the icon of each game that has none yet. It is read from the game's own program file, as
 * bytes: nothing from the program is loaded or run. */
export function loadIcons(gameIds: readonly string[]): void {
  for (const gameId of gameIds) {
    const { icons, snapshot } = useStore.getState();
    const game = snapshot?.games.find((item) => item.id === gameId);
    if (!game || gameId in icons || iconRequests.has(gameId)) continue;
    iconRequests.add(gameId);
    const key = programOf(game);
    useStore.setState((state) => ({ icons: { ...state.icons, [gameId]: "" }, iconOf: { ...state.iconOf, [gameId]: key } }));
    request("game/icon", { gameId }).then(
      // Only the one kind of picture this app makes is accepted, and not a long one.
      (result) => {
        const ico = result?.ico ?? "";
        const picture = ico.startsWith("data:image/x-icon;base64,") && ico.length < 1_500_000 ? ico : "";
        useStore.setState((state) => ({ icons: { ...state.icons, [gameId]: picture } }));
      },
      () => useStore.setState((state) => ({ icons: { ...state.icons, [gameId]: "" } })),
    );
  }
}

export const useStore = create<Store>()((set, get) => ({
  snapshot: null,
  route: { kind: "games" },
  dialog: null,
  toasts: [],
  progress: null,
  busy: null,
  busyGameId: null,
  picking: null,
  verify: {},
  newer: null,
  ready: false,
  problem: null,
  welcome: false,
  consent: "waiting",
  card: null,
  icons: {},
  iconOf: {},

  // Leaving a page always ends the first-start welcome, whatever page is gone to.
  navigate: (route) => set({ route, dialog: null, welcome: false }),
  openDialog: (dialog) => set({ dialog }),
  closeDialog: () => set({ dialog: null }),
  apply: (snapshot) => {
    // A game whose program was chosen anew gets its icon read again.
    const stale = (get().snapshot?.games ?? []).filter((game) => get().iconOf[game.id] !== undefined && get().iconOf[game.id] !== programOf(game));
    if (stale.length === 0) {
      set({ snapshot });
      return;
    }
    const icons = { ...get().icons };
    const iconOf = { ...get().iconOf };
    for (const game of stale) {
      delete icons[game.id];
      delete iconOf[game.id];
      iconRequests.delete(game.id);
    }
    set({ snapshot, icons, iconOf });
  },

  toast: (toast) => {
    const id = nextToastId;
    nextToastId += 1;
    const sameThing = (item: ToastItem): boolean => toast.key !== undefined && item.key === toast.key;
    set((state) => ({ toasts: [...state.toasts.filter((item) => !sameThing(item)), { ...toast, id }].slice(-3) }));
    window.setTimeout(() => get().dismissToast(id), 9000);
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),

  run: async (label, action, after, gameId) => {
    if (get().busy !== null) return null;
    set({ busy: label, busyGameId: gameId ?? null });
    try {
      const result = await action();
      if (isSnapshot(result)) set({ snapshot: result });
      await after?.(result);
      return result;
    } catch (error) {
      get().toast({ tone: "bad", title: "That did not work", message: describe(error) });
      return null;
    } finally {
      set({ busy: null, busyGameId: null, progress: null });
    }
  },
}));

/** Asks for the whole state again, for requests that do not return it themselves. */
export async function refresh(): Promise<void> {
  useStore.getState().apply(await request("app/getState"));
}

/** Opens a Windows window for choosing a folder or a file, and says so in the app for as
 * long as it is open. Answers null when it was cancelled. */
export async function pick(target: "folder" | "file"): Promise<string | null> {
  if (useStore.getState().busy !== null) return null;
  useStore.setState({ busy: target === "folder" ? "Choosing a folder" : "Choosing a file", busyGameId: null, picking: target });
  try {
    return await request(target === "folder" ? "library/pickFolder" : "library/pickFile");
  } catch (error) {
    useStore.getState().toast({ tone: "bad", title: "The window did not open", message: describe(error) });
    return null;
  } finally {
    useStore.setState({ busy: null, busyGameId: null, picking: null });
  }
}

/** True while any request is running, during which nothing else can be started. */
export function useWorking(): boolean {
  return useStore((state) => state.busy !== null);
}

/** What is being done to one game right now, as a word: "Installing". Null when nothing is. */
export function useBusyGame(gameId: string): string | null {
  return useStore((state) => (state.busy !== null && (state.busyGameId === gameId || state.busyGameId === EVERY_GAME) ? state.busy : null));
}
