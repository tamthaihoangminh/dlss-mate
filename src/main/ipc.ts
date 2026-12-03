import { ipcMain, type IpcMainInvokeEvent } from "electron";
import type { output } from "zod";
import { CHANNEL_REQUEST, REQUESTS, type RequestName } from "@shared/channels";
import { assertContractsComplete, CONTRACTS } from "@shared/contracts";
import type { IpcResult, Theme } from "@shared/types";
import { AppError, toFailure } from "./core/errors";
import { pickGraphicsCards, type CardDevice } from "./core/graphicsCard";
import type { DlssMateService } from "./core/service";
import { requireAgreement } from "./consent";
import { allowedExternalUrl } from "./trust";

export interface IpcDeps {
  service: DlssMateService;
  pickFolder: () => Promise<string | null>;
  pickFile: () => Promise<string | null>;
  openDataFolder: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  /** Every graphics card in the computer, as Electron itself lists it. */
  graphicsCards: () => Promise<CardDevice[]>;
  onThemeChange: (theme: Theme) => void;
  log: (message: string) => void;
}

/** Validates the payload of one request with its rule, then hands it to the task. */
function run<N extends RequestName>(
  name: N,
  payload: unknown,
  task: (input: output<(typeof CONTRACTS)[N]>) => unknown,
): unknown {
  const parsed = CONTRACTS[name].safeParse(payload);
  if (!parsed.success) throw new AppError("invalid-request", "DLSS Mate received a request it could not read.");
  return task(parsed.data as output<(typeof CONTRACTS)[N]>);
}

function dispatch(name: RequestName, payload: unknown, deps: IpcDeps): Promise<unknown> {
  const { service } = deps;
  return (async () => {
    // A request that is badly made is told so first, whatever the agreement: its rule comes before
    // anything else. Then nothing is done until the Terms of Service and the Privacy Policy have
    // been agreed to.
    if (!CONTRACTS[name].safeParse(payload).success) throw new AppError("invalid-request", "DLSS Mate received a request it could not read.");
    requireAgreement(name, (await service.snapshot()).state.settings.termsAccepted);
    switch (name) {
    case "app/getState":
      return service.snapshot();
    case "app/setTheme":
      return run(name, payload, async (input) => {
        await service.setTheme(input.theme);
        deps.onThemeChange(input.theme);
      });
    case "app/openExternal":
      return run(name, payload, (input) => {
        const url = allowedExternalUrl(input.url);
        if (url === null) throw new AppError("link-blocked", "DLSS Mate only opens the pages it names itself: those of its components, and of the video it shows.");
        return deps.openExternal(url);
      });
    case "app/openDataFolder":
      return deps.openDataFolder();
    case "app/prepare":
      return service.prepare();
    case "app/setSeenWelcome":
      return service.setSeenWelcome();
    case "app/acceptTerms":
      return run(name, payload, (input) => service.acceptTerms(input.version));
    case "library/scan":
      return service.scanLibrary();
    case "library/addManual":
      return run(name, payload, (input) => service.addManualGame(input.installDir));
    case "library/forgetGame":
      return run(name, payload, (input) => service.forgetGame(input.gameId));
    case "library/pickFolder":
      return deps.pickFolder();
    case "library/pickFile":
      return deps.pickFile();
    case "library/openFolder":
      return run(name, payload, (input) => service.openFolder(input.path));
    case "game/detect":
      return run(name, payload, (input) => service.detect(input.gameId));
    case "game/setExe":
      return run(name, payload, (input) => service.setExecutable(input.gameId, input.exePath));
    case "game/plan":
      return run(name, payload, (input) => service.plan(input.gameId));
    case "game/apply":
      return run(name, payload, (input) => service.apply(input.gameId, input.confirm, input.acknowledgeAntiCheat));
    case "game/revert":
      return run(name, payload, (input) => service.revert(input.gameId));
    case "game/release":
      return run(name, payload, (input) => service.release(input.gameId));
    case "game/updateAll":
      return run(name, payload, async (input) => {
        const report = await service.updateAll(input.dlssPath);
        deps.log(`updated ${report.updated.length} game(s), skipped ${report.skipped.length}`);
        return report;
      });
    case "game/icon":
      return run(name, payload, (input) => service.icon(input.gameId));
    case "game/verify":
      return run(name, payload, (input) => service.verify(input.gameId));
    case "game/remove":
      return run(name, payload, (input) => service.remove(input.gameId));
    case "components/status":
      return service.componentStates();
    case "components/ensure":
      return service.ensureComponents();
    case "dlssFile/scanGames":
      return run(name, payload, (input) => service.scanForDlssFile(input.gameIds));
    case "dlssFile/findNewer":
      return service.findNewer();
    case "dlssFile/inspect":
      return run(name, payload, (input) => service.inspectDlssFile(input.path));
    case "dlssFile/set":
      return run(name, payload, (input) => service.setDlssFile(input.path));
    case "dlssFile/clear":
      return service.clearDlssFile();
    case "app/dataFolder":
      return run(name, payload, () => service.dataFolder());
    case "app/graphicsCard":
      return run(name, payload, async () => pickGraphicsCards(await deps.graphicsCards()));
    case "backups/usage":
      return service.backupsUsage();
    default:
      throw new AppError("unknown-request", "DLSS Mate received a request it does not know.");
    }
  })();
}

/** The single channel the window talks on. Every request is named, validated against its
 * rule, and answered in an envelope, so a failure never reaches the window as an exception. */
export function registerIpc(deps: IpcDeps, isTrusted: (event: IpcMainInvokeEvent) => boolean): void {
  assertContractsComplete();
  ipcMain.handle(CHANNEL_REQUEST, async (event: IpcMainInvokeEvent, name: unknown, payload: unknown): Promise<IpcResult<unknown>> => {
    if (!isTrusted(event)) {
      deps.log("REFUSED request from an unknown sender");
      return { ok: false, error: { code: "untrusted", message: "This window is not allowed to talk to DLSS Mate." } };
    }
    if (typeof name !== "string" || !(REQUESTS as readonly string[]).includes(name)) {
      deps.log(`REFUSED unknown request "${String(name).slice(0, 60)}"`);
      return { ok: false, error: { code: "unknown-request", message: "DLSS Mate received a request it does not know." } };
    }
    const request = name as RequestName;
    deps.log(`request ${request}`);
    try {
      return { ok: true, data: await dispatch(request, payload, deps) };
    } catch (error) {
      const failure = toFailure(error);
      deps.log(`FAILED ${request} (${failure.code}): ${failure.message}${failure.details ? ` Cause: ${failure.details}` : ""}`);
      return { ok: false, error: failure };
    }
  });
}
