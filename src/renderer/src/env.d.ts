import type { DlssMateApi } from "@shared/api";

declare global {
  interface Window {
    dlssMate: DlssMateApi;
  }
}

export {};
