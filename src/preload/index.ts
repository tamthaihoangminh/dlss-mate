import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { DlssMateApi } from "@shared/api";
import { CHANNEL_PROGRESS, CHANNEL_REQUEST } from "@shared/channels";
import type { Progress } from "@shared/types";

/** The window gets this object and nothing else from the main process: one way to send a
 * named request, one way to hear about progress. */
const api: DlssMateApi = {
  request: (name, input) => ipcRenderer.invoke(CHANNEL_REQUEST, name, input),
  onProgress: (listener) => {
    const handler = (_event: IpcRendererEvent, progress: Progress): void => listener(progress);
    ipcRenderer.on(CHANNEL_PROGRESS, handler);
    return () => {
      ipcRenderer.removeListener(CHANNEL_PROGRESS, handler);
    };
  },
  platform: process.platform,
  version: __APP_VERSION__,
};

contextBridge.exposeInMainWorld("dlssMate", Object.freeze(api));
