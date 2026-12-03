import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Installation } from "../src/shared/types";
import { applyChanges, BackupStore, putBack, type ChangeTarget } from "../src/main/core/changes";
import { AppError } from "../src/main/core/errors";
import { sha256Buffer } from "../src/main/core/hash";
import { removeInstallation, settingsDigest, verifyInstallation } from "../src/main/core/installer";

const ONE = Buffer.from("the first file");
const TWO = Buffer.from("the second file");
const THEIRS = Buffer.from("someone else's file, say the game's own library");

function placed(name: string, content: Buffer): ChangeTarget {
  return { name, sha256: sha256Buffer(content), content: content.toString("latin1") };
}

function copyOf(name: string, content: Buffer, before: Buffer | null): { name: string; content: Buffer; before: Buffer | null } {
  return { name, content, before };
}

/** A record as DLSS Mate keeps it: the files it takes responsibility for, and what each replaced. */
function installationOf(files: { name: string; content: Buffer; before: Buffer | null; kind?: "binary" | "settings" }[]): Installation {
  return {
    gameId: "g",
    exeDir: "",
    hookMode: "upscaled",
    installedAt: "2026-11-24T12:00:00.000Z",
    files: files.map((file) => ({ name: file.name, component: "test", sha256: sha256Buffer(file.content), bytes: file.content.length, kind: file.kind ?? "binary" })),
    componentVersions: {},
    history: [
      {
        id: "first",
        at: "2026-11-24T12:00:00.000Z",
        action: "install",
        takeover: false,
        updated: 0,
        dlssVersion: null,
        changes: files.map((file) => ({ name: file.name, from: file.before ? sha256Buffer(file.before) : null, to: sha256Buffer(file.content) })),
      },
    ],
    acknowledgedAntiCheat: false,
  };
}

async function code(action: () => Promise<unknown>): Promise<string> {
  try {
    await action();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return "no error";
}

describe("putting files in place while keeping what they replace", () => {
  let root: string;
  let dir: string;
  let store: BackupStore;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-changes-"));
    dir = join(root, "game");
    await mkdir(dir);
    store = new BackupStore(join(root, "backups"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const report = () => undefined;

  it("writes new files and says that there was nothing before them", async () => {
    const written = await applyChanges(dir, [placed("one.dll", ONE), placed("two.dll", TWO)], store, report);
    expect(written.map((change) => [change.target.name, change.from])).toEqual([
      ["one.dll", null],
      ["two.dll", null],
    ]);
    expect((await readFile(join(dir, "one.dll"))).equals(ONE)).toBe(true);
    expect((await readdir(dir)).sort()).toEqual(["one.dll", "two.dll"]);
    expect((await store.list())).toEqual([]);
  });

  it("keeps a copy of a file it replaces, complete before the new one is written", async () => {
    await writeFile(join(dir, "dxgi.dll"), THEIRS);
    const order: string[] = [];
    const written = await applyChanges(dir, [placed("dxgi.dll", ONE)], store, (_current, _total, label) => order.push(label));
    expect(written).toEqual([{ target: { name: "dxgi.dll", sha256: sha256Buffer(ONE), content: ONE.toString("latin1") }, from: sha256Buffer(THEIRS) }]);
    expect((await readFile(join(dir, "dxgi.dll"))).equals(ONE)).toBe(true);
    const kept = join(root, "backups", sha256Buffer(THEIRS), "dxgi.dll");
    expect((await readFile(kept)).equals(THEIRS)).toBe(true);
    expect(order).toEqual(["dxgi.dll"]);
  });

  it("leaves alone a file that is already exactly the wanted one", async () => {
    await writeFile(join(dir, "one.dll"), ONE);
    const written = await applyChanges(dir, [placed("one.dll", ONE), placed("two.dll", TWO)], store, report);
    expect(written.map((change) => change.target.name)).toEqual(["two.dll"]);
    expect(await store.list()).toEqual([]);
  });

  it("copies a file from somewhere else, and checks the copy too", async () => {
    const original = join(root, "original.dll");
    await writeFile(original, ONE);
    const written = await applyChanges(dir, [{ name: "copy.dll", sha256: sha256Buffer(ONE), source: original }], store, report);
    expect(written[0]?.from).toBeNull();
    expect((await readFile(join(dir, "copy.dll"))).equals(ONE)).toBe(true);
    await writeFile(original, "changed since");
    await expect(applyChanges(dir, [{ name: "copy2.dll", sha256: sha256Buffer(ONE), source: original }], store, report)).rejects.toMatchObject({
      code: "install-copy",
    });
    expect(await readdir(dir)).toEqual(["copy.dll"]);
  });

  it("takes everything back when a file does not arrive intact", async () => {
    await writeFile(join(dir, "dxgi.dll"), THEIRS);
    const tampered = Buffer.from("not what was hashed");
    const result = await code(() =>
      applyChanges(dir, [placed("dxgi.dll", ONE), { name: "two.dll", sha256: sha256Buffer(TWO), content: tampered.toString("latin1") }], store, report),
    );
    expect(result).toBe("install-copy");
    expect((await readFile(join(dir, "dxgi.dll"))).equals(THEIRS)).toBe(true);
    expect(await readdir(dir)).toEqual(["dxgi.dll"]);
  });

  it("refuses a name that is not a plain file name", async () => {
    expect(await code(() => applyChanges(dir, [placed("..\\outside.dll", ONE)], store, report))).toBe("install-name");
    expect(await code(() => applyChanges(dir, [placed("..", ONE)], store, report))).toBe("install-name");
    expect(await readdir(dir)).toEqual([]);
    expect(await readdir(tmpdir())).not.toContain("outside.dll");
  });

  it("keeps one copy of a file, however many games had it", async () => {
    await store.keep("dxgi.dll", sha256Buffer(THEIRS), await sample(join(root, "samples", "a.dll")));
    await store.keep("dxgi.dll", sha256Buffer(THEIRS), await sample(join(root, "samples", "b.dll")));
    expect(await store.usage()).toEqual({ files: 1, bytes: THEIRS.length });
    expect(await store.has(sha256Buffer(THEIRS), "dxgi.dll")).toBe(true);
    expect(await store.has(sha256Buffer(ONE), "dxgi.dll")).toBe(false);
  });

  it("frees the copies that nothing refers to any more", async () => {
    await store.keep("dxgi.dll", sha256Buffer(THEIRS), await sample(join(root, "samples", "old.dll")));
    await store.keep("sl.common.dll", sha256Buffer(ONE), await sample(join(root, "samples", "common.dll"), ONE));
    const freed = await store.prune(new Set([sha256Buffer(ONE)]));
    expect(freed).toEqual({ files: 1, bytes: THEIRS.length });
    expect((await store.list()).map((item) => item.name)).toEqual(["sl.common.dll"]);
  });

  it("puts a kept copy back over a file, after checking that the copy is whole", async () => {
    const source = await sample(join(root, "samples", "kept.dll"));
    await putBack(source, sha256Buffer(THEIRS), join(dir, "dxgi.dll"));
    expect((await readFile(join(dir, "dxgi.dll"))).equals(THEIRS)).toBe(true);
    await expect(putBack(source, sha256Buffer(ONE), join(dir, "dxgi.dll"))).rejects.toMatchObject({ code: "backup-failed" });
    expect((await readFile(join(dir, "dxgi.dll"))).equals(THEIRS)).toBe(true);
    expect(await readdir(dir)).toEqual(["dxgi.dll"]);
  });
});

describe("taking DLSS 5 out of a game", () => {
  let root: string;
  let dir: string;
  let store: BackupStore;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-remove-"));
    dir = join(root, "game");
    await mkdir(dir);
    store = new BackupStore(join(root, "backups"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("takes out what it added, puts back what it set aside, and saves the settings", async () => {
    await store.keep("dxgi.dll", sha256Buffer(THEIRS), await sample(join(root, "samples", "old.dll")));
    const files = [
      copyOf("dxgi.dll", ONE, THEIRS),
      copyOf("sl.common.dll", ONE, null),
      copyOf("ReShade.ini", Buffer.from("[RENODX-DLSS]\nDirectNeuralRenderingHookStage=2\n"), null),
    ];
    const installation = installationOf([
      ...files.map((file) => ({ ...file, kind: file.name === "ReShade.ini" ? ("settings" as const) : ("binary" as const) })),
    ]);
    await applyChanges(dir, [placed("dxgi.dll", ONE), placed("sl.common.dll", ONE)], store, () => undefined);
    await writeFile(join(dir, "ReShade.ini"), "[RENODX-DLSS]\nDirectNeuralRenderingHookStage=2\n");
    await writeFile(join(dir, "foreign.txt"), "not ours");
    await writeFile(join(dir, "ReShade.log"), "written by ReShade");

    const outcome = await removeInstallation(dir, installation, store);
    expect(outcome).toEqual({
      removed: ["sl.common.dll", "ReShade.ini"],
      restored: ["dxgi.dll"],
      keptChanged: [],
      missing: [],
      settingsBackup: "[RENODX-DLSS]\nDirectNeuralRenderingHookStage=2\n",
    });
    expect((await readFile(join(dir, "dxgi.dll"))).equals(THEIRS)).toBe(true);
    expect((await readdir(dir)).sort()).toEqual(["dxgi.dll", "foreign.txt"]);
  });

  it("leaves a file alone when it changed since the install", async () => {
    const installation = installationOf([copyOf("one.dll", ONE, null), copyOf("two.dll", TWO, null)]);
    await applyChanges(dir, [placed("one.dll", ONE), placed("two.dll", TWO)], store, () => undefined);
    await writeFile(join(dir, "two.dll"), "changed since the install");
    const outcome = await removeInstallation(dir, installation, store);
    expect(outcome.removed).toEqual(["one.dll"]);
    expect(outcome.keptChanged).toEqual(["two.dll"]);
    expect((await readdir(dir)).sort()).toEqual(["two.dll"]);
  });

  it("takes a file out when the copy of what was there before is gone", async () => {
    const installation = installationOf([copyOf("dxgi.dll", ONE, THEIRS)]);
    await writeFile(join(dir, "dxgi.dll"), ONE);
    const outcome = await removeInstallation(dir, installation, store);
    expect(outcome).toEqual({ removed: ["dxgi.dll"], restored: [], keptChanged: [], missing: [], settingsBackup: null });
  });

  it("compares the files with what was recorded", async () => {
    const installation = installationOf([
      copyOf("one.dll", ONE, null),
      copyOf("two.dll", TWO, null),
      { ...copyOf("ReShade.ini", Buffer.from("a=1"), null), kind: "settings" as const },
    ]);
    await applyChanges(dir, [placed("one.dll", ONE), placed("ReShade.ini", Buffer.from("a=1"))], store, () => undefined);
    await writeFile(join(dir, "ReShade.ini"), "tuned by the user");
    expect((await verifyInstallation(dir, installation)).map((file) => [file.name, file.status])).toEqual([
      ["one.dll", "ok"],
      ["two.dll", "missing"],
      ["ReShade.ini", "ok"],
    ]);
    await writeFile(join(dir, "one.dll"), "changed");
    expect((await verifyInstallation(dir, installation)).map((file) => file.status)).toEqual(["changed", "missing", "ok"]);
  });

  it("hashes settings content the same way each time", () => {
    expect(settingsDigest("a=1")).toBe(sha256Buffer(Buffer.from("a=1")));
  });
});

async function sample(path: string, content = THEIRS): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
  return path;
}
