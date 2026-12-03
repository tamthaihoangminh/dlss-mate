import { join, sep } from "node:path";

/**
 * The app's own address on this computer: "app://dlssmate/index.html".
 *
 * A finished build shows its page from there and not from a file address. The page then has
 * a normal, private origin of its own, and nothing else on the computer is reachable from it.
 * While developing, the page comes from the build tool's local server instead.
 */
export const APP_SCHEME = "app";
export const APP_HOST = "dlssmate";
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
export const APP_PAGE = `${APP_ORIGIN}/index.html`;

/** What the app's page may be made of. Nothing else is served, and nothing is executed by it. */
const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

/** The type a file is served as from the app's address, or undefined when it is not one of the
 * kinds of file a page is made of. Windows does not care about case, so neither does this. */
export function contentTypeFor(file: string): string | undefined {
  const dot = file.lastIndexOf(".");
  return dot < 0 ? undefined : CONTENT_TYPES[file.slice(dot).toLowerCase()];
}

/** The file inside `root` that an app address asks for, or null when it asks for anything else:
 * another host, a path that leaves the folder, or an address that is not the app's own. */
export function resolveInside(root: string, requestUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST || url.search !== "" || url.username !== "" || url.password !== "") return null;
  let relative: string;
  try {
    relative = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  // The address parser folds ".." away on its own, and this does not rely on that: a path is
  // taken apart into its parts first, and any part that is not a plain name is refused.
  const parts = relative.split("/");
  if (parts[0] !== "" || parts.slice(1).some((part) => part === "" || part === "." || part === ".." || part.includes("\\"))) return null;
  const boundary = root.endsWith(sep) ? root : `${root}${sep}`;
  const target = join(boundary, ...parts.slice(1));
  // Windows does not care about case, so neither does this check.
  return target.toLowerCase().startsWith(boundary.toLowerCase()) ? target : null;
}
