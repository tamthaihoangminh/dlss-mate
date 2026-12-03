import { constants } from "node:fs";
import { copyFile, readdir, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "./errors";
import { ensureDirectory, isFile } from "./fsx";
import { sha256File } from "./hash";

/** Keeps a copy of every file DLSS Mate replaces, so that nothing is ever lost.
 *
 * A copy is stored under the hash of what it holds, so a file that several games had is
 * kept once. A copy stays as long as the change history of any game refers to it. */
export class BackupStore {
  constructor(readonly root: string) {}

  folder(sha256: string): string {
    return join(this.root, sha256);
  }

  path(sha256: string, name: string): string {
    return join(this.root, sha256, name);
  }

  async has(sha256: string, name: string): Promise<boolean> {
    return isFile(this.path(sha256, name));
  }

  /** Copies a file into the store and checks the copy. A copy that is already there is left as it is. */
  async keep(name: string, sha256: string, source: string): Promise<void> {
    const target = this.path(sha256, name);
    if (await isFile(target)) return;
    await ensureDirectory(this.folder(sha256));
    const temporary = `${target}.dlssmate-new`;
    await unlink(temporary).catch(() => undefined);
    await copyFile(source, temporary, constants.COPYFILE_EXCL);
    const copy = await sha256File(temporary);
    if (!copy || copy.sha256 !== sha256) {
      await unlink(temporary).catch(() => undefined);
      throw new AppError("backup-failed", `DLSS Mate could not keep a copy of ${name}, so nothing was changed.`);
    }
    await rename(temporary, target);
  }

  /** Every copy in the store, with the hash folder it is in. */
  async list(): Promise<{ sha256: string; name: string; bytes: number }[]> {
    const items: { sha256: string; name: string; bytes: number }[] = [];
    let folders: string[];
    try {
      folders = await readdir(this.root);
    } catch {
      return items;
    }
    for (const sha256 of folders) {
      const folder = this.folder(sha256);
      for (const name of await readdir(folder).catch(() => [] as string[])) {
        const path = join(folder, name);
        if (await isFile(path)) items.push({ sha256, name, bytes: (await stat(path)).size });
      }
    }
    return items;
  }

  async usage(): Promise<{ files: number; bytes: number }> {
    const items = await this.list();
    return { files: items.length, bytes: items.reduce((sum, item) => sum + item.bytes, 0) };
  }

  /** Takes out every copy that no change history refers to any more. Returns what was freed. */
  async prune(referenced: Set<string>): Promise<{ files: number; bytes: number }> {
    let files = 0;
    let bytes = 0;
    for (const item of await this.list()) {
      if (referenced.has(item.sha256)) continue;
      files += 1;
      bytes += item.bytes;
      await rm(this.folder(item.sha256), { recursive: true, force: true });
    }
    return { files, bytes };
  }
}

/** Copies a kept file over the one in the game folder, after checking that the copy is whole. */
export async function putBack(source: string, sha256: string, destination: string): Promise<void> {
  const temporary = `${destination}.dlssmate-new`;
  await unlink(temporary).catch(() => undefined);
  await copyFile(source, temporary, constants.COPYFILE_EXCL);
  const digest = await sha256File(temporary);
  if (digest?.sha256 !== sha256) {
    await unlink(temporary).catch(() => undefined);
    throw new AppError("backup-failed", `A kept copy is not whole, so ${fileName(destination)} was left as it is.`);
  }
  await renameWhenFree(temporary, destination);
}

export interface ChangeTarget {
  name: string;
  sha256: string;
  source?: string;
  content?: string;
}

export interface WrittenChange {
  target: ChangeTarget;
  /** Hash of the file that was there before, or null when there was none. */
  from: string | null;
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Puts files in place and keeps a copy of everything they replace.
 *
 * Every file is written under a temporary name, checked, and only then moved over the old
 * one. The copies of all replaced files are complete before the first file is written. If
 * anything fails on the way, what was replaced so far is put back, so the folder is as it was. */
export async function applyChanges(
  exeDir: string,
  targets: ChangeTarget[],
  backups: BackupStore,
  report: (current: number, total: number, label: string) => void,
): Promise<WrittenChange[]> {
  const pending: { target: ChangeTarget; destination: string; from: string | null }[] = [];
  for (const target of targets) {
    // Every name comes from the catalogue, which allows plain names only. This makes sure
    // of it again at the last moment, so nothing can ever be written outside the game folder.
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(target.name)) {
      throw new AppError("install-name", "A file name is not a plain name, so nothing was installed.");
    }
    const destination = join(exeDir, target.name);
    const current = await sha256File(destination);
    // A file that is already exactly the wanted one is left alone.
    if (current?.sha256 === target.sha256) continue;
    pending.push({ target, destination, from: current?.sha256 ?? null });
  }

  // First keep everything that is about to be replaced.
  for (const item of pending) {
    if (item.from !== null) await backups.keep(item.target.name, item.from, item.destination);
  }

  const done: typeof pending = [];
  let temporary: string | null = null;
  try {
    for (const [index, item] of pending.entries()) {
      temporary = `${item.destination}.dlssmate-new`;
      await unlink(temporary).catch(() => undefined);
      if (item.target.content !== undefined) {
        await writeFile(temporary, item.target.content, { flag: "wx" });
      } else if (item.target.source !== undefined) {
        await copyFile(item.target.source, temporary, constants.COPYFILE_EXCL);
      } else {
        throw new Error("A file to place needs a source or content.");
      }
      const digest = await sha256File(temporary);
      if (digest?.sha256 !== item.target.sha256) {
        throw new AppError("install-copy", `${item.target.name} did not arrive intact, so nothing was changed.`);
      }
      await renameWhenFree(temporary, item.destination);
      temporary = null;
      done.push(item);
      report(index + 1, pending.length, item.target.name);
    }
  } catch (error) {
    // Nothing of this attempt stays behind in the game folder.
    if (temporary !== null) await unlink(temporary).catch(() => undefined);
    // Put back what was replaced, newest change first.
    const failed: string[] = [];
    for (const item of [...done].reverse()) {
      try {
        if (item.from === null) await unlink(item.destination);
        else await putBack(backups.path(item.from, item.target.name), item.from, item.destination);
      } catch {
        failed.push(item.target.name);
      }
    }
    if (failed.length > 0) {
      throw new AppError(
        "backup-needed",
        "Something went wrong, and not everything could be put back.",
        `These files could not be put back: ${failed.join(", ")}. Their copies are in ${backups.root}.`,
      );
    }
    if (error instanceof AppError) throw error;
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES" || code === "ENOTEMPTY") {
      throw new AppError("file-locked", "A file in the game folder is in use, so nothing was changed. Close the game and anything else that uses this folder, then try again.");
    }
    throw new AppError("install-failed", "A file could not be written, so nothing was changed.", String((error as Error).message).slice(0, 300));
  }
  return done.map((item) => ({ target: item.target, from: item.from }));
}

/** Windows Defender looks at a new DLL for a moment and holds it while it does. Renaming is
 * retried until the file is free again, or gives up after a few seconds. */
export async function renameWhenFree(from: string, to: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      lastError = error;
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError;
}
