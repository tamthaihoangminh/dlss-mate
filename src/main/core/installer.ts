import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { FileCheck, Installation } from "@shared/types";
import { putBack, type BackupStore } from "./changes";
import { isFile } from "./fsx";
import { sha256Buffer, sha256File } from "./hash";

/** Compares every file DLSS Mate put in a game with what was recorded when it did. */
export async function verifyInstallation(exeDir: string, installation: Installation): Promise<FileCheck[]> {
  const checks: FileCheck[] = [];
  for (const file of installation.files) {
    const digest = await sha256File(join(exeDir, file.name));
    let status: FileCheck["status"] = "ok";
    if (!digest) status = "missing";
    else if (file.kind === "binary" && digest.sha256 !== file.sha256) status = "changed";
    checks.push({
      name: file.name,
      component: file.component,
      expected: file.kind === "binary" ? file.sha256 : "(settings file)",
      actual: digest ? (file.kind === "binary" ? digest.sha256 : null) : null,
      bytes: digest?.bytes ?? null,
      status,
    });
  }
  return checks;
}

export interface RemoveOutcome {
  removed: string[];
  /** Files that were there before DLSS Mate, which it had set aside and now puts back. */
  restored: string[];
  keptChanged: string[];
  missing: string[];
  /** Content of the settings file before it was removed, to keep the user's tuning. */
  settingsBackup: string | null;
}

const RE_SHADE_LOGS = ["ReShade.log", "dxgi.log", ...Array.from({ length: 10 }, (_, index) => `ReShade.log${index}`)];

/** Takes DLSS 5 out of a game, and leaves the folder as it was before DLSS Mate came.
 *
 * A file is touched only when it is still exactly what was recorded. A file that changed
 * since then is left alone and reported, because someone else may now depend on it. A file
 * that DLSS Mate had set aside when it first came, such as the game's own copy of a library,
 * is put back from the backup. */
export async function removeInstallation(exeDir: string, installation: Installation, backups: BackupStore): Promise<RemoveOutcome> {
  const outcome: RemoveOutcome = { removed: [], restored: [], keptChanged: [], missing: [], settingsBackup: null };
  const first = installation.history[0];
  for (const file of installation.files) {
    const path = join(exeDir, file.name);
    const digest = await sha256File(path);
    if (!digest) {
      outcome.missing.push(file.name);
      continue;
    }
    if (file.kind === "binary" && digest.sha256 !== file.sha256) {
      outcome.keptChanged.push(file.name);
      continue;
    }
    const before = first?.changes.find((change) => change.name === file.name)?.from ?? null;
    if (before !== null && (await backups.has(before, file.name))) {
      await putBack(backups.path(before, file.name), before, path);
      outcome.restored.push(file.name);
      continue;
    }
    if (file.kind === "settings") {
      outcome.settingsBackup = await readFile(path, "utf8").catch(() => null);
    }
    await unlink(path);
    outcome.removed.push(file.name);
  }
  // ReShade writes these itself while the game runs; they hold nothing of the user's.
  for (const name of RE_SHADE_LOGS) {
    const path = join(exeDir, name);
    if (await isFile(path)) await unlink(path).catch(() => undefined);
  }
  return outcome;
}

/** Hash of a settings file's content, used when it is recorded as an installed file. */
export function settingsDigest(content: string): string {
  return sha256Buffer(Buffer.from(content, "utf8"));
}
