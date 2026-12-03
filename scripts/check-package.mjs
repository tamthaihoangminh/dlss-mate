// Looks at what was built and confirms, from the files themselves, the things this app promises.
//
//   npm run check:package             after `npm run build` and `npm run dist`
//   npm run check:package -- --live   the same, and then starts the packaged app and lets
//                                     scripts/security-probe.js attack it from its own page
//
// The script changes nothing, and the live test never comes near what is real on this
// computer: the packaged app is started on a scratch data folder, and told to look for games
// in an empty folder. Set DLSS_MATE_PACKAGE_DIR to look at a packaged app that is not in
// `release/win-unpacked`, when that one is in use.
//
// It exits with 1 as soon as one check fails.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { extractFile, getRawHeader } from "@electron/asar";
import yaml from "js-yaml";

const project = join(dirname(fileURLToPath(import.meta.url)), "..");
const live = process.argv.includes("--live");
const failures = [];

/** Every file in an archive, as "folder/name", from the archive's table of contents. */
function listFiles(folder, prefix = "") {
  return Object.entries(folder.files ?? {}).flatMap(([name, entry]) =>
    entry.files ? listFiles(entry, `${prefix}${name}/`) : [`${prefix}${name}`],
  );
}

function check(name, ok, detail = "") {
  if (!ok) failures.push(name);
  console.log(`  ${ok ? "OK  " : "FAIL"}  ${name}${detail ? `   (${detail})` : ""}`);
}

function read(path) {
  return readFileSync(path, "utf8");
}

console.log("\nThe built page");

const htmlPath = join(project, "out", "renderer", "index.html");
if (!existsSync(htmlPath)) {
  console.log("  FAIL  The app is not built. Run npm run build first.");
  process.exit(1);
}
const html = read(htmlPath);
const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html)?.[1].replaceAll("&#39;", "'") ?? "";
check("the page carries a content security policy", policy !== "");
check("the policy allows nothing except what it names", policy.includes("default-src 'none'"));
const scriptSources = /(?:^|; )script-src ([^;]*)/.exec(policy)?.[1] ?? "";
check("the page runs scripts from its own files only", scriptSources === "'self'", scriptSources || "no rule");
check("the page makes no connection of its own", /(?:^|; )connect-src 'self'(?:;|$)/.test(policy));
check("no other site can frame the page", policy.includes("frame-ancestors 'none'"));
check("the page has no script written into it", !/<script(?![^>]*\ssrc=)[^>]*>\s*\S/.test(html));
check("the page has one script, from its own folder", (html.match(/<script /g) ?? []).length === 1 && /<script type="module" crossorigin src="\.\/assets\//.test(html));

console.log("\nThe built code");

const assetsDir = join(project, "out", "renderer", "assets");
const assets = readdirSync(assetsDir);
const scripts = assets.filter((name) => name.endsWith(".js"));
const pageCode = scripts.map((name) => read(join(assetsDir, name))).join("\n");
check("no source maps are shipped", !assets.some((name) => name.endsWith(".map")) && !pageCode.includes("sourceMappingURL"));
check("the page does not name the development server", !/localhost:\d+|ELECTRON_RENDERER_URL/.test(pageCode));
check("the page does not turn strings into code", !/\beval\s*\(|new Function\s*\(/.test(pageCode));
check("the page is written in plain JavaScript files", scripts.length === 1);

const mainCode = read(join(project, "out", "main", "index.js"));
const preloadCode = read(join(project, "out", "preload", "index.js"));
const catalog = JSON.parse(read(join(project, "resources", "components.json")));
const pinned = Object.values(catalog.components).flatMap((component) => [component.sha256, ...component.files.map((file) => file.sha256)]);
check("the main process carries every pinned hash of the catalogue", pinned.every((hash) => mainCode.includes(hash)), `${pinned.length} hashes`);
check("the catalogue is checked when the app starts", mainCode.includes("The component catalogue uses one file name for two different files."));
check("every request is checked against its rule in the main process", mainCode.includes("DLSS Mate received a request it could not read."));
check("nothing is done before the Terms of Service and the Privacy Policy are agreed to", mainCode.includes("until the Terms of Service and the Privacy Policy are agreed to."));
check("the bridge hands over nothing but requests and progress", /contextBridge\.exposeInMainWorld\("dlssMate",\s*Object\.freeze\(/.test(preloadCode) && !/exposeInMainWorld\((?!"dlssMate")/.test(preloadCode));
check("the main process refuses to load anything from outside the app", mainCode.includes("isAllowedResourceUrl") && mainCode.includes("onBeforeRequest"));

console.log("\nThe packaging configuration");

const builder = yaml.load(read(join(project, "electron-builder.yml")));
check("the installer needs no administrator rights", builder.nsis.perMachine === false && builder.nsis.allowElevation === false && builder.win.requestedExecutionLevel === "asInvoker");
check("the app does not publish or update itself", builder.publish === null || builder.publish === undefined);
const fusesWanted = builder.electronFuses ?? {};
const off = ["runAsNode", "enableNodeOptionsEnvironmentVariable", "enableNodeCliInspectArguments", "loadBrowserProcessSpecificV8Snapshot", "grantFileProtocolExtraPrivileges"];
const on = ["enableCookieEncryption", "enableEmbeddedAsarIntegrityValidation", "onlyLoadAppFromAsar"];
check("the hardening switches are set", off.every((name) => fusesWanted[name] === false) && on.every((name) => fusesWanted[name] === true));
const pkg = JSON.parse(read(join(project, "package.json")));
check("only the one library the main process loads at run time ships with the app", Object.keys(pkg.dependencies).join(",") === "zod", Object.keys(pkg.dependencies).join(", ") || "none");

console.log("\nThe packaged app");

const appDir = process.env["DLSS_MATE_PACKAGE_DIR"] ? resolve(process.env["DLSS_MATE_PACKAGE_DIR"]) : join(project, "release", "win-unpacked");
const releaseDir = dirname(appDir);
const exePath = join(appDir, "DLSS Mate.exe");
const asarPath = join(appDir, "resources", "app.asar");
if (!(existsSync(exePath) && existsSync(asarPath))) {
  console.log("  not found. Run npm run dist to build it, then run this again.");
  if (live) failures.push("the packaged app");
} else {
  const files = listFiles(getRawHeader(asarPath).header);
  const expected = (entry) => entry === "package.json" || entry.startsWith("out/") || entry.startsWith("node_modules/zod/");
  const others = files.filter((entry) => !expected(entry));
  check("the package holds only the built app and its one library", others.length === 0, others.slice(0, 5).join(", "));
  check("the package holds the page, the main process and the bridge", ["out/renderer/index.html", "out/main/index.js", "out/preload/index.js"].every((entry) => files.includes(entry)));
  const programs = files.filter((entry) => /\.(exe|dll|bat|cmd|msi|ps1|psm1|vbs|jse|wsf|scr|com|pif|lnk|jar)$/i.test(entry));
  check("no program, script or shortcut is hidden in the package", programs.length === 0, programs.slice(0, 5).join(", "));
  const shipped = JSON.parse(extractFile(asarPath, "package.json").toString("utf8"));
  check("the package's own package.json has no scripts", shipped.scripts === undefined);
  check("the page in the package is the page that was built", extractFile(asarPath, join("out", "renderer", "index.html")).equals(readFileSync(htmlPath)));
  check("the packaged app is small for what it is", statSync(asarPath).size < 12 * 1024 * 1024, `${(statSync(asarPath).size / 1024 / 1024).toFixed(1)} MB archive`);

  const FUSES = [
    ["RunAsNode", "disabled"],
    ["EnableCookieEncryption", "enabled"],
    ["EnableNodeOptionsEnvironmentVariable", "disabled"],
    ["EnableNodeCliInspectArguments", "disabled"],
    ["EnableEmbeddedAsarIntegrityValidation", "enabled"],
    ["OnlyLoadAppFromAsar", "enabled"],
    ["LoadBrowserProcessSpecificV8Snapshot", "disabled"],
    ["GrantFileProtocolExtraPrivileges", "disabled"],
  ];
  const exe = readFileSync(exePath);
  const sentinel = Buffer.from("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX");
  const at = exe.indexOf(sentinel);
  // In the list of switches, "0" means off, "1" means on, "2" means taken out for good.
  const word = { 0x30: "disabled", 0x31: "enabled", 0x32: "removed" };
  const states = at < 0 ? [] : [...exe.subarray(at + sentinel.length + 2, at + sentinel.length + 2 + exe[at + sentinel.length + 1])];
    check("the eight known switches were read", states.length >= 8, states.length === 0 ? "the list was not found in the program" : "");
    for (const [index, [name, wanted]] of FUSES.entries()) {
    check(`${name} is ${wanted}`, word[states[index]] === wanted, `it is ${word[states[index]] ?? "unknown"}`);
  }
  console.log(`  --   The ninth switch, wasmTrapHandlers, is newer than the packaging tool and stays at Electron's default (${word[states[8]] ?? "not there"}).`);

  const installer = readdirSync(releaseDir).find((name) => /^dlss-mate-.*-setup\.exe$/.test(name));
  if (installer) {
    const bytes = readFileSync(join(releaseDir, installer));
    console.log(`  --   ${installer}: ${(bytes.length / 1024 / 1024).toFixed(1)} MB, SHA-256 ${createHash("sha256").update(bytes).digest("hex")}`);
  }
}

if (live) await probePackagedApp(exePath, asarPath);

console.log(failures.length === 0 ? "\nEverything checks out.\n" : `\n${failures.length} check(s) failed:\n  ${failures.join("\n  ")}\n`);
process.exit(failures.length === 0 ? 0 : 1);

/** Starts the packaged app with a local developer channel, runs the security probe in its
 * page, and closes the app again. The channel is opened only for this moment.
 *
 * The app runs on a scratch data folder and looks for games in an empty folder, so the test
 * can never touch the real data of DLSS Mate or a real game. */
async function probePackagedApp(exePath, asarPath) {
  console.log("\nThe packaged app, attacked from its own page");
  const scratch = mkdtempSync(join(tmpdir(), "dlss-mate-probe-"));
  const emptyGames = join(scratch, "no-games-here");
  mkdirSync(emptyGames);
  const port = 9400 + Math.floor(Math.random() * 500);
  const child = spawn(
    exePath,
    [`--remote-debugging-port=${port}`, "--remote-debugging-address=127.0.0.1", `--user-data-dir=${join(scratch, "data")}`],
    { cwd: dirname(exePath), stdio: "ignore", env: { ...process.env, DLSS_MATE_STEAM_FOLDER: emptyGames } },
  );
  let socket;
  try {
    let page;
    for (let attempt = 0; attempt < 40 && !page; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json(), () => []);
      page = list.find((target) => target.type === "page" && target.url === "app://dlssmate/index.html");
    }
    check("the packaged app starts and shows its page", Boolean(page));
    if (!page) return;

    // Everything the page asks for is written down while the probe runs: what was asked,
    // and whether an answer ever came back.
    const requests = new Map();
    let settled;
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error("Could not reach the app."));
    });
    const answer = new Promise((resolve, reject) => {
      settled = { resolve, reject };
    });
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id === 1) {
        if (message.error || message.result.exceptionDetails) settled.reject(new Error(JSON.stringify(message.error ?? message.result.exceptionDetails)));
        else if (!message.result.result.value) settled.reject(new Error("The probe gave no answer."));
        else settled.resolve(message.result.result.value);
        return;
      }
      const params = message.params ?? {};
      if (message.method === "Network.requestWillBeSent") requests.set(params.requestId, { url: params.request.url, type: params.type });
      const request = requests.get(params.requestId);
      if (!request) return;
      if (message.method === "Network.responseReceived") request.answered = `${params.response.status} ${params.response.mimeType}`;
      if (message.method === "Network.loadingFailed") request.stopped = params.blockedReason ?? params.errorText;
      if (message.method === "Network.loadingFinished") request.bytes = params.encodedDataLength;
    };
    socket.send(JSON.stringify({ id: 2, method: "Network.enable" }));
    // The probe starts with comment lines and ends with a semicolon of its own. It is told the
    // dates of the two pages the app asks agreement to, so that it can agree the way a person does.
    const source = read(join(project, "scripts", "security-probe.js")).trim().replace(/;$/, "");
    const pagesVersion = /PAGES_VERSION = "([^"]+)"/.exec(read(join(project, "src", "shared", "pages.ts")))?.[1] ?? "";
    socket.send(
      JSON.stringify({
        id: 1,
        method: "Runtime.evaluate",
        params: { expression: `(() => { const APP_ASAR = ${JSON.stringify(asarPath)}; const PAGES_VERSION = ${JSON.stringify(pagesVersion)}; return (\n${source}\n); })()`, awaitPromise: true, returnByValue: true },
      }),
    );

    const result = await answer;
    // Requests that were still being refused when the probe ended are given a moment.
    await new Promise((resolve) => setTimeout(resolve, 800));
    check("the page is shown from the app's own address with its strict policy", result.safePage, result.page);
    check("the page is given one frozen bridge and nothing else", result.safeBridge, result.bridge.detail);
    for (const [name, outcome] of Object.entries(result.attempts)) {
      check(`${name}: ${outcome}`, outcome === "refused");
    }

    const outside = [...requests.values()].filter((request) => !request.url.startsWith("app://dlssmate/"));
    const answered = outside.filter((request) => request.answered !== undefined);
    const how = [...new Set(outside.map((request) => request.stopped ?? "stopped before it left the page"))].join(", ");
    const started = result.tried.length;
    check(
      `${outside.length} requests to the outside were started, and not one was answered`,
      started > 0 && outside.length >= started && answered.length === 0,
      answered.length > 0 ? answered.map((request) => `${request.url} got ${request.answered}`).join("; ") : how,
    );
    check("not one byte came in from the outside", outside.every((request) => (request.bytes ?? 0) === 0));
  } catch (error) {
    check("the security probe ran", false, error.message);
  } finally {
    socket?.close();
    // The app is closed by its own process number, and nothing else is touched.
    await new Promise((resolve) => spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }).on("close", resolve));
    try {
      // Windows lets go of a file a moment after its program is closed, so this can need retries.
      rmSync(scratch, { recursive: true, force: true, maxRetries: 40, retryTimeout: 250 });
    } catch {
      console.log(`  --   The scratch folder of the test is still there and can be deleted by hand: ${scratch}`);
    }
  }
}
