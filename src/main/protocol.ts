import { protocol } from "electron";
import { readFile, stat } from "node:fs/promises";
import { APP_SCHEME, contentTypeFor, resolveInside } from "./appUrl";

const NOT_FOUND = new Response("Not found", { status: 404 });

/** Has to happen before the app is ready. The scheme is "standard" and "secure", so the page
 * behaves like one from an ordinary web server over HTTPS, and is treated as trustworthy. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  ]);
}

/** Answers the app's own addresses with files from one folder, and with nothing else.
 * The files are read straight from disk, so the app's own network filter cannot get in their
 * way, and no request of the page ever turns into a file address. */
export function serveAppFrom(folder: string): void {
  protocol.handle(APP_SCHEME, async (request): Promise<Response> => {
    if (request.method !== "GET" && request.method !== "HEAD") return NOT_FOUND;
    const file = resolveInside(folder, request.url);
    const type = file ? contentTypeFor(file) : undefined;
    if (!file || !type) return NOT_FOUND;
    try {
      if (!(await stat(file)).isFile()) return NOT_FOUND;
      const body = request.method === "HEAD" ? null : await readFile(file);
      return new Response(body, { status: 200, headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff" } });
    } catch {
      return NOT_FOUND;
    }
  });
}
