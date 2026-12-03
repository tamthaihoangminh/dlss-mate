import { rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Catalog, ComponentKey, ComponentState, Progress } from "@shared/types";
import { COMPONENT_KEYS, type CatalogOutput } from "./catalog";
import { fetchToFile, type FetchLike } from "./download";
import { AppError } from "./errors";
import { ensureDirectory, isFile } from "./fsx";
import { sha256Buffer, sha256File } from "./hash";
import { isSignedBy, type SignatureReader } from "./signature";
import { ZipReader } from "./zip";

export interface ComponentsDeps {
  downloadsDir: string;
  extractedDir: string;
  signatures: SignatureReader;
  progress: (progress: Progress) => void;
  fetchImpl?: FetchLike;
}

interface PendingFile {
  output: string;
  entry: string;
  sha256: string;
  signer: string | null;
}

/** The three downloaded pieces and where their files are kept.
 *
 * DLSS Mate ships none of them. Each is fetched from its publisher when first needed, its
 * SHA-256 is compared with the pinned one, and only the few entries named in the catalogue
 * are read out of the archive. Every extracted file is hash-checked again, and the NVIDIA
 * files also have to pass the Windows signature check, before they are put in place. */
export class Components {
  private readonly pending = new Map<ComponentKey, Promise<void>>();

  constructor(
    private readonly catalog: Catalog,
    private readonly deps: ComponentsDeps,
  ) {}

  downloadPath(key: ComponentKey): string {
    return join(this.deps.downloadsDir, this.catalog.components[key].fileName);
  }

  extractedPath(component: ComponentKey, output: string): string {
    return join(this.deps.extractedDir, component, output);
  }

  async status(): Promise<ComponentState[]> {
    const states: ComponentState[] = [];
    for (const key of COMPONENT_KEYS) {
      const component = this.catalog.components[key];
      let downloaded = false;
      try {
        downloaded = (await stat(this.downloadPath(key))).size === component.bytes;
      } catch {
        downloaded = false;
      }
      const files: ComponentState["files"] = [];
      for (const file of component.files) {
        const path = this.extractedPath(key, file.output);
        const cached = await isFile(path);
        const ok = cached && (await sha256File(path))?.sha256 === file.sha256;
        files.push({ name: file.entry, output: file.output, cached, ok, signer: file.signer });
      }
      states.push({
        key,
        label: component.label,
        version: component.version,
        publisher: component.publisher,
        sourcePage: component.sourcePage,
        signed: component.signed !== false,
        downloaded,
        ready: files.every((file) => file.ok),
        files,
      });
    }
    return states;
  }

  /** Release files that are not downloaded yet, for telling the user what an install will fetch. */
  async pendingDownloads(): Promise<{ label: string; bytes: number }[]> {
    const pending: { label: string; bytes: number }[] = [];
    for (const key of COMPONENT_KEYS) {
      const component = this.catalog.components[key];
      let present = false;
      try {
        present = (await stat(this.downloadPath(key))).size === component.bytes;
      } catch {
        present = false;
      }
      if (!present) pending.push({ label: component.label, bytes: component.bytes });
    }
    return pending;
  }

  ensure(key: ComponentKey): Promise<void> {
    let running = this.pending.get(key);
    if (!running) {
      running = this.prepare(key).finally(() => this.pending.delete(key));
      this.pending.set(key, running);
    }
    return running;
  }

  async ensureAll(): Promise<void> {
    await Promise.all(COMPONENT_KEYS.map((key) => this.ensure(key)));
  }

  /** The path of an extracted file, after checking again that it still matches its pinned hash. */
  async sourceOf(output: CatalogOutput): Promise<string> {
    await this.ensure(output.component);
    const path = this.extractedPath(output.component, output.name);
    const digest = await sha256File(path);
    if (digest?.sha256 !== output.sha256) {
      throw new AppError("component-changed", `${output.name} no longer matches its pinned hash, so the install was stopped.`);
    }
    return path;
  }

  private async matches(path: string, sha256: string): Promise<boolean> {
    if (!(await isFile(path))) return false;
    return (await sha256File(path))?.sha256 === sha256;
  }

  private async prepare(key: ComponentKey): Promise<void> {
    const component = this.catalog.components[key];
    const archive = this.downloadPath(key);
    await ensureDirectory(this.deps.downloadsDir);
    await ensureDirectory(join(this.deps.extractedDir, key));

    if (!(await this.matches(archive, component.sha256))) {
      let received = 0;
      await fetchToFile(
        component.url,
        archive,
        {
          expectedSha256: component.sha256,
          expectedBytes: component.bytes,
          maxBytes: component.bytes + 4096,
          onProgress: (bytes) => {
            received = bytes;
            this.deps.progress({ kind: "download", label: component.label, current: received, total: component.bytes });
          },
        },
        this.deps.fetchImpl,
      );
    }

    const missing: PendingFile[] = [];
    for (const file of component.files) {
      if (!(await this.matches(this.extractedPath(key, file.output), file.sha256))) missing.push(file);
    }
    if (missing.length === 0) return;

    const reader = await ZipReader.open(archive);
    const written: { file: PendingFile; target: string; temporary: string }[] = [];
    try {
      for (const file of missing) {
        const entry = reader.find(file.entry);
        if (!entry) throw new AppError("component-archive", `${component.label} does not contain ${file.entry}.`);
        const content = await reader.read(entry);
        if (sha256Buffer(content) !== file.sha256) {
          throw new AppError("component-hash", `A file inside ${component.label} does not match the hash pinned for it, so it was discarded.`);
        }
        const target = this.extractedPath(key, file.output);
        const temporary = `${target}.unverified`;
        await unlink(temporary).catch(() => undefined);
        await writeFile(temporary, content, { flag: "wx" });
        written.push({ file, target, temporary });
      }
    } finally {
      await reader.close();
    }

    try {
      const signed = written.filter((item) => item.file.signer !== null);
      const results = await this.deps.signatures.readMany(signed.map((item) => item.temporary));
      for (const item of signed) {
        const info = results.get(item.temporary);
        const signer = item.file.signer ?? "";
        if (!info || !isSignedBy(info, signer)) {
          throw new AppError(
            "component-signature",
            `${item.file.output} from ${component.label} did not pass the Windows signature check, so it was discarded.`,
            info ? `${info.status}${info.signer ? `: ${info.signer}` : ""}` : undefined,
          );
        }
      }
      for (const item of written) await rename(item.temporary, item.target);
    } catch (error) {
      for (const item of written) await unlink(item.temporary).catch(() => undefined);
      throw error;
    }
  }
}
