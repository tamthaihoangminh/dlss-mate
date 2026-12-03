import { app, BrowserWindow, dialog, Menu, session, shell } from "electron";
import { join } from "node:path";
import { CHANNEL_PROGRESS } from "@shared/channels";
import type { Progress } from "@shared/types";
import { APP_PAGE } from "./appUrl";
import { loadCatalog } from "./core/catalog";
import { cardDevicesFrom } from "./core/graphicsCard";
import { BackupStore } from "./core/changes";
import { Components } from "./core/components";
import { AppError } from "./core/errors";
import { Logger } from "./core/logger";
import { createPowerShellRunner } from "./core/powershell";
import { DlssMateService } from "./core/service";
import { SignatureReader } from "./core/signature";
import { StateStore } from "./core/state";
import { registerIpc } from "./ipc";
import { registerAppScheme, serveAppFrom } from "./protocol";
import { isAllowedRendererUrl, isAllowedResourceUrl, type TrustRule } from "./trust";
import { createWindow, applyThemeToWindow } from "./window";

const APP_ID = "com.dlssmate.app";
/** The page as it was built, next to the main process inside the app. */
const RENDERER_DIR = join(__dirname, "../renderer");
/** Set by the build tooling while developing; never set in a finished build. */
const DEV_SERVER_URL = app.isPackaged ? undefined : process.env["ELECTRON_RENDERER_URL"];
const trust: TrustRule = { devServerUrl: DEV_SERVER_URL };

async function openPath(path: string): Promise<void> {
  const problem = await shell.openPath(path);
  if (problem) throw new AppError("open-failed", `Windows could not open this folder. ${problem}`.trim());
}

async function start(): Promise<void> {
  app.setName("DLSS Mate");
  // The page may never ask for camera, clipboard, notifications or anything of the kind,
  // and may never load anything from outside its own files.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isAllowedResourceUrl(details.url, trust) });
  });

  const dataDir = app.getPath("userData");
  const log = new Logger(join(dataDir, "logs", "main.log"));
  await log.open();
  const run = createPowerShellRunner();
  const catalog = loadCatalog();
  const state = new StateStore(join(dataDir, "state.json"), (message) => log.warn(message));
  await state.load();

  const window = createWindow(trust, state.current.settings.theme);
  const sendProgress = (progress: Progress): void => {
    if (!window.isDestroyed()) window.webContents.send(CHANNEL_PROGRESS, progress);
  };
  const signatures = new SignatureReader(run, 90_000, (message) => log.warn(message));
  const components = new Components(catalog, {
    downloadsDir: join(dataDir, "downloads"),
    extractedDir: join(dataDir, "components"),
    signatures,
    progress: sendProgress,
  });
  const service = new DlssMateService({
    catalog,
    state,
    components,
    signatures,
    backups: new BackupStore(join(dataDir, "backups")),
    run,
    dataDir,
    progress: sendProgress,
    openPath,
  });

  registerIpc(
    {
      service,
      pickFolder: async () => {
        const result = await dialog.showOpenDialog(window, { properties: ["openDirectory"] });
        return result.canceled ? null : (result.filePaths[0] ?? null);
      },
      pickFile: async () => {
        const result = await dialog.showOpenDialog(window, {
          properties: ["openFile"],
          filters: [
            { name: "Program or library", extensions: ["exe", "dll"] },
            { name: "All files", extensions: ["*"] },
          ],
        });
        return result.canceled ? null : (result.filePaths[0] ?? null);
      },
      openDataFolder: () => openPath(dataDir),
      openExternal: (url) => shell.openExternal(url),
      // Read from Electron itself: no other program is started, and nothing is changed.
      graphicsCards: async () => cardDevicesFrom(await app.getGPUInfo("basic")),
      onThemeChange: (theme) => applyThemeToWindow(theme, window),
      log: (message) => log.info(message),
    },
    (event) =>
      event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame &&
      isAllowedRendererUrl(event.senderFrame.url, trust),
  );

  if (DEV_SERVER_URL) {
    await window.loadURL(DEV_SERVER_URL);
  } else {
    serveAppFrom(RENDERER_DIR);
    await window.loadURL(APP_PAGE);
  }
  log.info(`started version ${app.getVersion()}`);
}

registerAppScheme();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);
  app.on("second-instance", () => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (event) => event.preventDefault());
  });
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      dialog.showErrorBox("DLSS Mate could not start", error instanceof Error ? error.message : String(error));
      app.quit();
    });
}
