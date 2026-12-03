import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

const sharedAlias = {
  "@shared": fileURLToPath(new URL("src/shared", import.meta.url)),
};

/** The finished page runs scripts from its own files only. While developing, the dev
 * server needs inline scripts and a socket, so the policy is wider there and only there. */
function contentSecurityPolicy(dev: boolean): Plugin {
  const policy = [
    "default-src 'none'",
    `script-src 'self'${dev ? " 'unsafe-inline'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    `connect-src 'self'${dev ? " http://localhost:* ws://localhost:*" : ""}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
  return {
    name: "dlssmate-content-security-policy",
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" }];
    },
  };
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: sharedAlias },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    resolve: { alias: sharedAlias },
  },
  renderer: {
    root: fileURLToPath(new URL("src/renderer", import.meta.url)),
    build: {
      // The build tool does not minify by itself here, and the page is small.
      minify: "esbuild",
      rollupOptions: {
        input: fileURLToPath(new URL("src/renderer/index.html", import.meta.url)),
      },
    },
    resolve: {
      alias: {
        ...sharedAlias,
        "@": fileURLToPath(new URL("src/renderer/src", import.meta.url)),
      },
    },
    plugins: [react(), tailwindcss(), contentSecurityPolicy(process.env.NODE_ENV === "development")],
  },
});
