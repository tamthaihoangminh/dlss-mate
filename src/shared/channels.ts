/** Names of every request the window may send to the main process. Nothing else is accepted. */
export const REQUESTS = [
  "app/getState",
  "app/setTheme",
  "app/openExternal",
  "app/openDataFolder",
  "app/dataFolder",
  "app/graphicsCard",
  "app/prepare",
  "app/setSeenWelcome",
  "app/acceptTerms",
  "library/scan",
  "library/addManual",
  "library/forgetGame",
  "library/pickFolder",
  "library/pickFile",
  "library/openFolder",
  "game/detect",
  "game/setExe",
  "game/plan",
  "game/apply",
  "game/revert",
  "game/release",
  "game/updateAll",
  "game/verify",
  "game/icon",
  "game/remove",
  "components/status",
  "components/ensure",
  "dlssFile/scanGames",
  "dlssFile/findNewer",
  "dlssFile/inspect",
  "dlssFile/set",
  "dlssFile/clear",
  "backups/usage",
] as const;

export type RequestName = (typeof REQUESTS)[number];

export const CHANNEL_REQUEST = "dlssmate:request";
export const CHANNEL_PROGRESS = "dlssmate:progress";

/** Hosts the window may ask the system browser to open: the pages of the components and of the
 * project, and nothing else. */
export const ALLOWED_LINK_HOSTS = ["github.com", "reshade.me", "www.nvidia.com", "developer.nvidia.com"];
