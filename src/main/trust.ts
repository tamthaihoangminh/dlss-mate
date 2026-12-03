import { ALLOWED_LINK_HOSTS } from "@shared/channels";
import { APP_ORIGIN, APP_PAGE } from "./appUrl";

/** Where the window's own page lives. While developing it is served by the build tool's local
 * server, in a finished build it is the app's own address. */
export interface TrustRule {
  /** Address of the build tool's local server, or undefined in a finished build. */
  devServerUrl: string | undefined;
}

/** True for the one page DLSS Mate shows, and for nothing else. */
export function isAllowedRendererUrl(url: string, rule: TrustRule): boolean {
  if (!rule.devServerUrl) return url === APP_PAGE;
  try {
    const parsed = new URL(url);
    const dev = new URL(rule.devServerUrl);
    return parsed.protocol === "http:" && parsed.host === dev.host && (parsed.pathname === "/" || parsed.pathname === "/index.html");
  } catch {
    return false;
  }
}

/** True for what the page may load: its own files, or the local server while developing.
 * In a finished build that rules out every other address on the computer and on the network. */
export function isAllowedResourceUrl(url: string, rule: TrustRule): boolean {
  if (url.startsWith("data:") || url.startsWith("blob:")) return true;
  if (!rule.devServerUrl) return url.startsWith(`${APP_ORIGIN}/`);
  try {
    const parsed = new URL(url);
    const dev = new URL(rule.devServerUrl);
    return (parsed.protocol === "http:" || parsed.protocol === "ws:") && parsed.host === dev.host;
  } catch {
    return false;
  }
}

/** The only kind of address the window may ask the system browser to open:
 * HTTPS, no user name or password in it, and a host DLSS Mate names. Returns the
 * normalised address, or null when it is not allowed. */
export function allowedExternalUrl(text: string): string | null {
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
    if (!ALLOWED_LINK_HOSTS.includes(url.hostname)) return null;
    return url.href;
  } catch {
    return null;
  }
}
