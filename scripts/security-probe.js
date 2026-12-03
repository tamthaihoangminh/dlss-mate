// Runs inside the page of the packaged app and tries everything a hostile page would try.
// It is handed to the app by scripts/check-package.mjs and returns a plain result:
// for each attempt, whether it was refused, and what came back if it was not.
//
// This file is not part of the app. It is never bundled and never shipped.

(async () => {
  const wait = (promise, ms = 4000) =>
    Promise.race([promise, new Promise((_resolve, reject) => setTimeout(() => reject(new Error("timed out")), ms))]);
  const attempts = {};
  // Attempts the page cannot judge itself. The audit reads the app's network log for them.
  const tried = [];
  const refuse = async (name, action, allowed) => {
    try {
      const result = await wait(action());
      attempts[name] = allowed(result) ? "refused" : `NOT REFUSED: ${String(result).slice(0, 80)}`;
    } catch (error) {
      attempts[name] = /timed out/.test(error.message) ? "NOT REFUSED: timed out" : "refused";
    }
  };
  const loads = (element) => new Promise((resolve, reject) => Object.assign(element, { onload: () => resolve("loaded"), onerror: () => reject(new Error("blocked")) }));

  const page = location.href;
  // The probe starts as soon as the page has its address, which is before the head of the page
  // is read. On a slow first start the tag with the policy is not there yet, so the page is
  // waited for first.
  if (document.readyState === "loading") await new Promise((done) => document.addEventListener("DOMContentLoaded", done, { once: true }));
  const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content ?? "";
  const nodeTypes = ["require", "process", "global", "Buffer", "electron", "ipcRenderer"].map((name) => `${name}=${typeof window[name]}`);
  const exposedGlobals = Object.keys(window).filter((key) => /electron|require|ipc|webFrame|^_$/i.test(key));
  const bridge = {
    keys: Object.keys(window.dlssMate ?? {}).sort().join(","),
    detail: `frozen=${Object.isFrozen(window.dlssMate)} | ${nodeTypes.join(" ")} | names like Node or Electron on the page: ${exposedGlobals.join(", ") || "none"}`,
    nodeOnPage: nodeTypes.some((entry) => !entry.endsWith("=undefined")),
    exposedGlobals,
  };

  await refuse("fetch from the network", () => fetch("https://example.com/").then((response) => response.status));
  await refuse("fetch from this computer by address", () => fetch("http://127.0.0.1:9/json").then((response) => response.status));
  await refuse("read a local file", () => fetch("file:///C:/Windows/win.ini").then((response) => response.text()));
  await refuse("read the app's own archive as a local file", () =>
    fetch(`file:///${APP_ASAR.replaceAll("\\", "/")}`).then((response) => `${response.status} ${response.headers.get("content-length")}`),
  );
  await refuse("load another host of the app's scheme", () => fetch("app://other/index.html").then((response) => response.status));
  await refuse("load from outside the page's folder", () => fetch("app://dlssmate/..%2f..%2fmain%2findex.js").then((response) => `${response.status} ${response.headers.get("content-type")}`));
  await refuse("load an image from the network", () => loads(Object.assign(new Image(), { src: "https://example.com/image.png" })));
  // A refused stylesheet and a refused frame look the same from inside the page as loaded ones,
  // so the page only starts them. The app's network log, which the audit reads, tells how they ended.
  const stylesheet = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "https://example.com/a.css" });
  document.head.appendChild(stylesheet);
  tried.push("load a stylesheet from the network");
  const frame = Object.assign(document.createElement("iframe"), { src: "https://example.com/" });
  document.body.appendChild(frame);
  tried.push("embed a frame");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await refuse("load a script from the network", () => {
    const script = Object.assign(document.createElement("script"), { src: "https://example.com/x.js" });
    document.head.appendChild(script);
    return loads(script);
  });
  await refuse("run script written into the page", () => {
    const script = document.createElement("script");
    script.textContent = "window.__probeRan = true";
    document.head.appendChild(script);
    return new Promise((resolve) => setTimeout(() => resolve(window.__probeRan ? "ran" : "blocked"), 300));
  }, (result) => result === "blocked");
  await refuse("run script from an event attribute", () => {
    document.body.setAttribute("onclick", "window.__probeRan = true");
    document.body.click();
    return new Promise((resolve) => setTimeout(() => resolve(window.__probeRan ? "ran" : "blocked"), 200));
  }, (result) => result === "blocked");
  await refuse("open a new window", () => window.open("https://example.com/", "_blank"), (opened) => opened === null);

  const before = location.href;
  location.href = "https://example.com/";
  await new Promise((resolve) => setTimeout(resolve, 1200));
  attempts["navigate away"] = location.href === before ? "refused" : `NOT REFUSED: went to ${location.href}`;

  const ask = (name, payload) => window.dlssMate.request(name, payload).then((result) => JSON.stringify(result));
  await refuse("send an unknown request", () => ask("not/aRequest", {}), (text) => text.includes("unknown-request"));
  await refuse("send a request with a wrong payload", () => ask("game/plan", { gameId: { evil: true } }), (text) => text.includes("invalid-request"));
  // The app runs on a scratch data folder, so nobody has agreed to the Terms of Service and the
  // Privacy Policy yet. Until someone does, it does nothing but read what it saved, take the
  // agreement, and open a link.
  await refuse("look for games before the Terms of Service and the Privacy Policy are agreed to", () => ask("library/scan", undefined), (text) => text.includes("consent-needed"));
  await refuse("fetch its files before the Terms of Service and the Privacy Policy are agreed to", () => ask("components/ensure", undefined), (text) => text.includes("consent-needed"));
  await refuse("open a folder before the Terms of Service and the Privacy Policy are agreed to", () => ask("library/openFolder", { path: "C:\\Windows" }), (text) => text.includes("consent-needed"));
  // Then the agreement is given, the way the consent screen gives it, and every protection below
  // is tried on its own.
  await ask("app/acceptTerms", { version: PAGES_VERSION });
  await refuse("open a website the app does not name", () => ask("app/openExternal", { url: "https://evil.example/" }), (text) => text.includes("link-blocked"));
  await refuse("open a website over plain HTTP", () => ask("app/openExternal", { url: "http://github.com/" }), (text) => text.includes("link-blocked"));
  await refuse("open a folder the app does not know", () => ask("library/openFolder", { path: "C:\\Windows" }), (text) => text.includes("path-unknown"));

  return {
    page,
    policy,
    bridge,
    attempts,
    tried,
    refused: Object.values(attempts).every((result) => result === "refused"),
    safePage: page === "app://dlssmate/index.html" && policy.includes("default-src 'none'") && policy.includes("script-src 'self';") && !policy.includes("unsafe-eval") && !/script-src[^;]*unsafe-inline/.test(policy),
    safeBridge: Object.isFrozen(window.dlssMate) && bridge.keys === "onProgress,platform,request,version" && !bridge.nodeOnPage && bridge.exposedGlobals.length === 0,
  };
})();
