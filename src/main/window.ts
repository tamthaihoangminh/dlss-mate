import { app, BrowserWindow, nativeTheme } from "electron";
import { join } from "node:path";
import type { Theme } from "@shared/types";
import { isAllowedRendererUrl, type TrustRule } from "./trust";

let currentTheme: Theme = "dark";

/** Colours of the native window controls, to match the strip they sit in. */
const TITLE_BAR: Record<Exclude<Theme, "system">, { color: string; symbolColor: string }> = {
  dark: { color: "#0b0b0b", symbolColor: "#9d9d9d" },
  darker: { color: "#000000", symbolColor: "#999999" },
  light: { color: "#ffffff", symbolColor: "#666666" },
};

export function titleBarColors(theme: Theme): { color: string; symbolColor: string; height: number } {
  const resolved = theme === "system" ? (nativeTheme.shouldUseDarkColors ? "dark" : "light") : theme;
  return { ...TITLE_BAR[resolved], height: 44 };
}

/** The one window of the app. It shows local files only: no navigation, no new windows,
 * no webview, and nothing may be loaded from outside its own folder. */
export function createWindow(rule: TrustRule, theme: Theme): BrowserWindow {
  currentTheme = theme;
  const window = new BrowserWindow({
    width: 1120,
    height: 720,
    minWidth: 880,
    minHeight: 560,
    show: false,
    title: "DLSS Mate",
    backgroundColor: titleBarColors(theme).color,
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: titleBarColors(theme),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedRendererUrl(url, rule)) event.preventDefault();
  });
  window.webContents.on("will-attach-webview", (event) => event.preventDefault());
  window.once("ready-to-show", () => window.show());

  // When the theme follows the system, the controls follow the system too.
  nativeTheme.on("updated", () => {
    if (currentTheme === "system" && !window.isDestroyed()) window.setTitleBarOverlay(titleBarColors("system"));
  });
  return window;
}

/** Follows a theme change so the window controls keep matching the page. */
export function applyThemeToWindow(theme: Theme, window: BrowserWindow): void {
  currentTheme = theme;
  if (!window.isDestroyed()) window.setTitleBarOverlay(titleBarColors(theme));
}
