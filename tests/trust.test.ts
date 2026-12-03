import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { contentTypeFor, APP_ORIGIN, APP_PAGE, resolveInside } from "../src/main/appUrl";
import { findFiles, isWritableDirectory, writeFileAtomically } from "../src/main/core/fsx";
import { allowedExternalUrl, isAllowedRendererUrl, isAllowedResourceUrl, type TrustRule } from "../src/main/trust";

describe("file helpers", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-fsx-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("finds files by name as deep as asked, skipping hidden and ignored folders", async () => {
    await writeFile(join(root, "top.dll"), "x");
    await writeFile(join(root, "notes.txt"), "x");
    await mkdir(join(root, "temp", "a", "b"), { recursive: true });
    await mkdir(join(root, "cache"));
    await mkdir(join(root, ".git"));
    await writeFile(join(root, "temp", "a", "b", "deep.dll"), "x");
    await writeFile(join(root, "cache", "cached.dll"), "x");
    await writeFile(join(root, ".git", "hidden.dll"), "x");
    const found = () => findFiles(root, /\.dll$/i, { maxDepth: 3, ignoreDirs: /^cache$/ }).then((files) => files.map((file) => file.name));
    expect(await found()).toEqual(["top.dll", "deep.dll"]);
    expect((await findFiles(root, /./, { maxDepth: 1, ignoreDirs: /^cache$/, statFiles: false })).map((file) => file.name).sort()).toEqual(["notes.txt", "top.dll"]);
  });

  it("confirms with a real write that a folder takes files, and leaves no trace", async () => {
    expect(await isWritableDirectory(root)).toBe(true);
    expect(await readdir(root)).toEqual([]);
    expect(await isWritableDirectory(join(root, "missing"))).toBe(false);
  });

  it("writes a file whole, through a temporary name, and creates the folder it goes in", async () => {
    const file = join(root, "new", "deeper", "state.json");
    await writeFileAtomically(file, "first");
    await writeFileAtomically(file, "second");
    expect(await readFile(file, "utf8")).toBe("second");
    expect(await readdir(join(root, "new", "deeper"))).toEqual(["state.json"]);
  });
});

describe("the app's own address", () => {
  const root = join(tmpdir(), "DLSS Mate", "resources", "app.asar", "out", "renderer");
  const file = (name: string) => join(root, name);

  it("points at the page as it was built", () => {
    expect(APP_ORIGIN).toBe("app://dlssmate");
    expect(APP_PAGE).toBe("app://dlssmate/index.html");
  });

  it("answers with files from the app's own folder", () => {
    expect(resolveInside(root, `${APP_ORIGIN}/index.html`)).toBe(file("index.html"));
    expect(resolveInside(root, `${APP_ORIGIN}/assets/index-abc.js`)).toBe(file(join("assets", "index-abc.js")));
    expect(resolveInside(root, `${APP_ORIGIN}/assets/inter%20latin.woff2`)).toBe(file(join("assets", "inter latin.woff2")));
    expect(resolveInside(root, `${APP_ORIGIN}/index.html#top`)).toBe(file("index.html"));
  });

  it("answers nothing to a path that would leave the folder", () => {
    // A "../" that is written plainly, or with encoded dots, is folded away by the address
    // parser itself, into a path that is still inside the folder, where nothing of that name exists.
    expect(resolveInside(root, `${APP_ORIGIN}/../main/index.js`)).toBe(file(join("main", "index.js")));
    expect(resolveInside(root, `${APP_ORIGIN}/%2e%2e/%2e%2e/main/index.js`)).toBe(file(join("main", "index.js")));
    // Everything that does reach the app is refused. (A plain "/./" is folded by the parser too.)
    expect(resolveInside(root, `${APP_ORIGIN}/assets/./index.html`)).toBe(file(join("assets", "index.html")));
    expect(resolveInside(root, `${APP_ORIGIN}/..%2f..%2fmain/index.js`)).toBeNull();
    expect(resolveInside(root, `${APP_ORIGIN}/..\\..\\main\\index.js`)).toBeNull();
    expect(resolveInside(root, `${APP_ORIGIN}/assets%5C..%5C..%5Cmain%5Cindex.js`)).toBeNull();
    expect(resolveInside(root, `${APP_ORIGIN}/C:%5CWindows%5Cwin.ini`)).toBeNull();
    expect(resolveInside(root, `${APP_ORIGIN}/assets//index.html`)).toBeNull();

  });

  it("answers nothing to another host, another scheme, or anything that is not an address", () => {
    expect(resolveInside(root, `${APP_ORIGIN}.evil.example/index.html`)).toBeNull();
    expect(resolveInside(root, "app://other/index.html")).toBeNull();
    expect(resolveInside(root, "https://evil.example/index.html")).toBeNull();
    expect(resolveInside(root, "file:///C:/Windows/win.ini")).toBeNull();
    expect(resolveInside(root, "not a url")).toBeNull();
    expect(resolveInside(root, `${APP_ORIGIN}/index.html?download=1`)).toBeNull();
    expect(resolveInside(root, `${APP_ORIGIN}/%zz`)).toBeNull();
    // A folder next to the app's own is not inside it, even though its name starts the same.
    expect(resolveInside(root, "app://dlssmate-nothing/index.html")).toBeNull();
  });
});

describe("what the window may load, open and ask for", () => {
  const finished: TrustRule = { devServerUrl: undefined };
  const developing: TrustRule = { devServerUrl: "http://localhost:5173" };

  it("allows its own page, and only its own page, in a finished build", () => {
    expect(isAllowedRendererUrl(APP_PAGE, finished)).toBe(true);
    expect(isAllowedRendererUrl(`${APP_ORIGIN}/index.html?x=1`, finished)).toBe(false);
    expect(isAllowedRendererUrl(`${APP_ORIGIN}/other.html`, finished)).toBe(false);
    expect(isAllowedRendererUrl("app://dlssmate/", finished)).toBe(false);
    expect(isAllowedRendererUrl("https://evil.example/", finished)).toBe(false);
    expect(isAllowedRendererUrl("file:///C:/Windows/win.ini", finished)).toBe(false);
    expect(isAllowedRendererUrl("about:blank", finished)).toBe(false);
    expect(isAllowedRendererUrl("not a url", finished)).toBe(false);
  });

  it("allows only the local server's page while developing", () => {
    expect(isAllowedRendererUrl("http://localhost:5173/", developing)).toBe(true);
    expect(isAllowedRendererUrl("http://localhost:5173/index.html", developing)).toBe(true);
    expect(isAllowedRendererUrl("http://localhost:5173/somewhere/else", developing)).toBe(false);
    expect(isAllowedRendererUrl("http://localhost.evil.example:5173/", developing)).toBe(false);
    expect(isAllowedRendererUrl("http://localhost:5174/", developing)).toBe(false);
    expect(isAllowedRendererUrl(APP_PAGE, developing)).toBe(false);
  });

  it("loads only its own files in a finished build, and nothing else from the computer or the network", () => {
    expect(isAllowedResourceUrl(`${APP_ORIGIN}/index.html`, finished)).toBe(true);
    expect(isAllowedResourceUrl(`${APP_ORIGIN}/assets/index-abc.js`, finished)).toBe(true);
    expect(isAllowedResourceUrl(`${APP_ORIGIN}/assets/font.woff2`, finished)).toBe(true);
    expect(isAllowedResourceUrl(`${APP_ORIGIN}/assets/road-abc123.jpg`, finished)).toBe(true);
    expect(isAllowedResourceUrl("data:image/png;base64,AAAA", finished)).toBe(true);
    expect(isAllowedResourceUrl("blob:app://dlssmate/1234", finished)).toBe(true);
    expect(isAllowedResourceUrl("app://other/index.html", finished)).toBe(false);
    expect(isAllowedResourceUrl("file:///C:/Users/someone/secret.txt", finished)).toBe(false);
    expect(isAllowedResourceUrl("https://tracker.example/pixel", finished)).toBe(false);
    expect(isAllowedResourceUrl("http://127.0.0.1:5173/", finished)).toBe(false);
    expect(isAllowedResourceUrl("ws://localhost:5173/", finished)).toBe(false);
  });

  it("reaches the local server, and only the local server, while developing", () => {
    expect(isAllowedResourceUrl("http://localhost:5173/src/main.tsx", developing)).toBe(true);
    expect(isAllowedResourceUrl("ws://localhost:5173/", developing)).toBe(true);
    expect(isAllowedResourceUrl("https://evil.example/", developing)).toBe(false);
    expect(isAllowedResourceUrl("file:///C:/Windows/win.ini", developing)).toBe(false);
  });

  it("opens only HTTPS pages of known hosts in the browser", () => {
    expect(allowedExternalUrl("https://github.com/NVIDIA-RTX/Streamline/releases/tag/v2.14.16")).toBe("https://github.com/NVIDIA-RTX/Streamline/releases/tag/v2.14.16");
    expect(allowedExternalUrl("https://reshade.me/")).toBe("https://reshade.me/");
    expect(allowedExternalUrl("http://github.com/")).toBeNull();
    expect(allowedExternalUrl("https://github.com.evil.example/")).toBeNull();
    expect(allowedExternalUrl("https://evil.example/?github.com")).toBeNull();
    expect(allowedExternalUrl("https://user:password@github.com/")).toBeNull();
    expect(allowedExternalUrl("javascript:alert(1)")).toBeNull();
    expect(allowedExternalUrl(`${APP_ORIGIN}/index.html`)).toBeNull();
    expect(allowedExternalUrl("")).toBeNull();
  });
});

describe("what the app's address serves", () => {
  it("knows the kinds of file a page is made of, and nothing else", () => {
    expect(contentTypeFor(join("out", "renderer", "index.html"))).toBe("text/html; charset=utf-8");
    expect(contentTypeFor(join("out", "renderer", "assets", "road-abc123.jpg"))).toBe("image/jpeg");
    expect(contentTypeFor(join("out", "renderer", "assets", "ROAD-abc123.JPEG"))).toBe("image/jpeg");
    expect(contentTypeFor(join("out", "renderer", "tool.exe"))).toBeUndefined();
    expect(contentTypeFor(join("out", "renderer", "page.html.exe"))).toBeUndefined();
    expect(contentTypeFor(join("out", "renderer", "no-extension"))).toBeUndefined();
  });
});
