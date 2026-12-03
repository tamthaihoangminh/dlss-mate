import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { Catalog, CatalogComponent, ComponentKey, GameRecord, Progress, SignatureInfo } from "../../src/shared/types";
import { COMPONENT_KEYS } from "../../src/main/core/catalog";
import { BackupStore } from "../../src/main/core/changes";
import { Components } from "../../src/main/core/components";
import type { FetchLike } from "../../src/main/core/download";
import { sha256Buffer } from "../../src/main/core/hash";
import type { PowerShellRunner } from "../../src/main/core/powershell";
import { DlssMateService } from "../../src/main/core/service";
import { SignatureReader } from "../../src/main/core/signature";
import { StateStore } from "../../src/main/core/state";
import { createZip } from "./zip";

export interface FakeFile {
  entry: string;
  output: string;
  signer: string | null;
  content: Buffer;
}

export const NVIDIA_SUBJECT = "CN=NVIDIA Corporation, O=NVIDIA Corporation, L=Santa Clara, S=California, C=US";
export const FIXTURE_DATE = new Date("2026-11-24T12:00:00.000Z");

export async function makeTempRoot(): Promise<string> {
  return mkdtemp(join(tmpdir(), "dlss-mate-test-"));
}

function buildComponent(label: string, publisher: string, url: string, files: FakeFile[]): { component: CatalogComponent; archive: Buffer } {
  const archive = createZip(files.map((file) => ({ name: file.entry, content: file.content, deflate: true })));
  return {
    archive,
    component: {
      label,
      version: "1.2.3",
      publisher,
      sourcePage: "https://github.com/example/component",
      url,
      fileName: basename(new URL(url).pathname),
      sha256: sha256Buffer(archive),
      bytes: archive.length,
      container: "zip",
      signed: files.some((file) => file.signer !== null),
      files: files.map((file) => ({ entry: file.entry, output: file.output, sha256: sha256Buffer(file.content), signer: file.signer })),
    },
  };
}

/** A catalogue with the same shape as the real one, but tiny made-up files. */
export function testCatalog(): { catalog: Catalog; archives: Record<ComponentKey, Buffer> } {
  const reshade = buildComponent("ReShade test", "ReShade", "https://reshade.me/downloads/reshade-test.zip", [
    { entry: "ReShade64.dll", output: "dxgi.dll", signer: null, content: Buffer.alloc(4096, 1) },
  ]);
  const streamline = buildComponent("Streamline test", "NVIDIA", "https://github.com/NVIDIA-RTX/Streamline/releases/download/test/streamline-test.zip", [
    { entry: "bin/x64/sl.common.dll", output: "sl.common.dll", signer: "NVIDIA Corporation", content: Buffer.alloc(4096, 2) },
    { entry: "bin/x64/sl.dlss.dll", output: "sl.dlss.dll", signer: "NVIDIA Corporation", content: Buffer.alloc(4096, 3) },
  ]);
  const addon = buildComponent("RenoDX test", "RenoDX", "https://github.com/RankFTW/rhi-repo/releases/download/test/renodx-test.zip", [
    { entry: "renodx-dlss.addon64", output: "renodx-dlss.addon64", signer: null, content: Buffer.alloc(4096, 4) },
  ]);
  return {
    catalog: {
      schemaVersion: 1,
      notes: "Made up for tests.",
      components: { reshade: reshade.component, streamline: streamline.component, addon: addon.component },
      dlssFile: { output: "nvngx_dlssnr.dll", signer: "NVIDIA Corporation" },
      knownHashes: {},
    },
    archives: { reshade: reshade.archive, streamline: streamline.archive, addon: addon.archive },
  };
}

function okJson(value: unknown): { exitCode: number; stdout: string; stderr: string } {
  return { exitCode: 0, stdout: value === null ? "" : JSON.stringify(value), stderr: "" };
}

/** Stands in for Windows: the signature check, the running-programs check and the Steam
 * registry entry, all answered from memory. */
export class FakeWindows {
  /** Programs that count as running, by their full path. */
  running: string[] = [];
  /** Makes every NVIDIA file look unsigned. */
  nvidiaBroken = false;
  /** The DLSS 5 version Windows reports for a file, by its full path. Any other DLSS 5 file is version 310.9.16. */
  readonly dlssVersions = new Map<string, string>();
  /** Every script that was run, with the values it was given. */
  readonly calls: { script: string; env: Record<string, string> | undefined }[] = [];

  signatureFor(path: string): Omit<SignatureInfo, "ok"> {
    const name = path.split(/[\\/]/).pop() ?? path;
    const nvidia = /^(sl\..+\.dll|nvngx_dlssnr\.dll)(\.[a-z-]+)?$/i.test(name);
    if (nvidia && !this.nvidiaBroken) {
      const version = /^nvngx/i.test(name) ? (this.dlssVersions.get(path) ?? "310.9.16.0") : "2.14.16.0";
      return { status: "Valid", signer: NVIDIA_SUBJECT, thumbprint: "0123456789ABCDEF", message: null, version };
    }
    return { status: "NotSigned", signer: null, thumbprint: null, message: "Not signed", version: null };
  }

  readonly run: PowerShellRunner = async (script, env = {}) => {
    this.calls.push({ script, env });
    if (env["DM_TARGETS"]) {
      const paths = JSON.parse(env["DM_TARGETS"]) as string[];
      return okJson(paths.map((path) => ({ path, ...this.signatureFor(path) })));
    }
    if (env["DM_DIR"]) {
      const root = env["DM_DIR"].toLowerCase();
      return okJson(this.running.filter((path) => path.toLowerCase().startsWith(root)).map((path) => ({ id: 4242, name: "Game", path })));
    }
    return okJson(null);
  };
}

/** Stands in for the network: it serves the archives it was given, and can misbehave on request. */
export class FakeNetwork {
  readonly files = new Map<string, Buffer>();
  /** Answer with a body that no longer matches the pinned hash. */
  corrupt = false;
  status = 200;
  redirect: { from: string; to: string } | null = null;
  readonly requested: string[] = [];

  readonly fetchImpl: FetchLike = async (url) => {
    this.requested.push(url);
    if (this.redirect && url === this.redirect.from) {
      return new Response(null, { status: 302, headers: { location: this.redirect.to } });
    }
    const body = this.files.get(url);
    if (!body) return new Response("not found", { status: 404 });
    // Still the same size, so only the hash gives it away.
    const data = Buffer.from(body);
    if (this.corrupt) data[data.length - 1] = data[data.length - 1] === 0x78 ? 0x79 : 0x78;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(data);
        controller.close();
      },
    });
    return new Response(stream, { status: this.status });
  };
}

export interface Harness {
  root: string;
  dataDir: string;
  windows: FakeWindows;
  network: FakeNetwork;
  catalog: Catalog;
  state: StateStore;
  components: Components;
  service: DlssMateService;
  progress: Progress[];
  /** Makes a game folder with a program, and with NVIDIA's DLSS when asked. */
  makeGame(name: string, withDlss: boolean): Promise<GameRecord>;
  /** Makes a file that looks, to the fake Windows, like NVIDIA's DLSS 5 file. Each version has its own content. */
  makeDlssFile(folder: string, version?: string): Promise<string>;
  close(): Promise<void>;
}

export async function createHarness(): Promise<Harness> {
  const root = await makeTempRoot();
  const dataDir = join(root, "data");
  const windows = new FakeWindows();
  const network = new FakeNetwork();
  const { catalog, archives } = testCatalog();
  for (const key of COMPONENT_KEYS) {
    const archive = archives[key];
    if (archive) network.files.set(catalog.components[key].url, archive);
  }
  const progress: Progress[] = [];
  const signatures = new SignatureReader(windows.run);
  const components = new Components(catalog, {
    downloadsDir: join(dataDir, "downloads"),
    extractedDir: join(dataDir, "components"),
    signatures,
    progress: (item) => progress.push(item),
    fetchImpl: network.fetchImpl,
  });
  const state = new StateStore(join(dataDir, "state.json"));
  await state.load();
  const service = new DlssMateService({
    catalog,
    state,
    components,
    signatures,
    backups: new BackupStore(join(dataDir, "backups")),
    run: windows.run,
    dataDir,
    progress: (item) => progress.push(item),
    openPath: async () => undefined,
    now: () => FIXTURE_DATE,
  });

  return {
    root,
    dataDir,
    windows,
    network,
    catalog,
    state,
    components,
    service,
    progress,
    async makeGame(name, withDlss) {
      const exeDir = join(root, "games", name, "Bin64");
      await mkdir(exeDir, { recursive: true });
      await writeFile(join(exeDir, `${name.replaceAll(" ", "")}.exe`), Buffer.alloc(600 * 1024, 7));
      if (withDlss) await writeFile(join(exeDir, "nvngx_dlss.dll"), Buffer.alloc(2048, 8));
      const before = state.current.games.length;
      await service.addManualGame(join(root, "games", name));
      const game = state.current.games[state.current.games.length - 1];
      if (!game || state.current.games.length === before) throw new Error("The game was not added.");
      return game;
    },
    async makeDlssFile(folder, version = "310.9.16") {
      const path = join(folder, "nvngx_dlssnr.dll");
      await mkdir(dirname(path), { recursive: true });
      const fill = [...version].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 250 + 1;
      await writeFile(path, Buffer.alloc(64 * 1024, fill));
      windows.dlssVersions.set(path, `${version}.0`);
      return path;
    },
    close: () => rm(root, { recursive: true, force: true }),
  };
}
