import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Confirms with a real write and delete that files can be created in this folder. */
export async function isWritableDirectory(directory: string): Promise<boolean> {
  try {
    await access(directory, constants.W_OK);
  } catch {
    return false;
  }
  const probe = join(directory, `.dlssmate-probe-${randomUUID()}.tmp`);
  try {
    await writeFile(probe, "", { flag: "wx" });
    await unlink(probe);
    return true;
  } catch {
    await unlink(probe).catch(() => undefined);
    return false;
  }
}

export async function ensureDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
}

/** Writes to a temporary name first and then renames, so a reader never sees a half-written file. */
export async function writeFileAtomically(path: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, data, { flag: "wx" });
  try {
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export interface FoundFile {
  /** Absolute path of the file. */
  path: string;
  name: string;
  /** Absolute path of the folder that holds it. */
  parentDir: string;
  bytes: number;
}

export interface WalkOptions {
  maxDepth: number;
  ignoreDirs?: RegExp;
  /** Set to false when sizes are not needed; reading every size is slow on big games. */
  statFiles?: boolean;
}

const MAX_VISITED = 200_000;

/** Breadth-first search for files whose name matches. Hidden folders and folders matching
 * `ignoreDirs` are skipped, folders that refuse to be read are ignored. */
export async function findFiles(root: string, match: RegExp, options: WalkOptions): Promise<FoundFile[]> {
  const found: FoundFile[] = [];
  const statFiles = options.statFiles ?? true;
  let frontier: string[] = [root];
  let visited = 0;
  for (let depth = 0; depth <= options.maxDepth && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const directory of frontier) {
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        visited += 1;
        if (visited > MAX_VISITED) return found;
        if (entry.name.startsWith(".")) continue;
        if (entry.isDirectory()) {
          if (!options.ignoreDirs?.test(entry.name)) next.push(join(directory, entry.name));
          continue;
        }
        if (!entry.isFile() || !match.test(entry.name)) continue;
        const path = join(directory, entry.name);
        if (!statFiles) {
          found.push({ path, name: entry.name, parentDir: directory, bytes: 0 });
          continue;
        }
        try {
          const info = await stat(path);
          if (info.isFile()) found.push({ path, name: entry.name, parentDir: directory, bytes: info.size });
        } catch {
          // A file that vanished between listing and reading is not a candidate.
        }
      }
    }
    frontier = next;
  }
  return found;
}
