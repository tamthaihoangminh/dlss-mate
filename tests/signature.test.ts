import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPowerShellRunner, type PowerShellRunner } from "../src/main/core/powershell";
import { isSignedBy, SignatureReader, UNKNOWN_SIGNATURE } from "../src/main/core/signature";

/** What the reader makes of a valid NVIDIA certificate. An empty message from Windows is "none". */
const VALID_NVIDIA = { status: "Valid", signer: "CN=NVIDIA Corporation, O=NVIDIA Corporation, C=US", thumbprint: "ABCD", message: null, version: "310.9.16.0", ok: true };

/** Answers every path with the same signature information. */
function answering(info: Record<string, unknown>, onAsk?: (paths: string[]) => void): PowerShellRunner {
  return async (_script, env) => {
    const paths = JSON.parse(env?.["DM_TARGETS"] ?? "[]") as string[];
    onAsk?.(paths);
    return { exitCode: 0, stdout: JSON.stringify(paths.map((path) => ({ path, ...info }))), stderr: "" };
  };
}

describe.skipIf(process.platform !== "win32")("the real Windows signature check", () => {
  it("reads the signature of programs that ship with Windows, with their versions", async () => {
    const warnings: string[] = [];
    const reader = new SignatureReader(createPowerShellRunner(), 90_000, (message) => warnings.push(message));
    const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
    // Several files at once. Windows cannot always say for sure about a file: its revocation
    // check needs the network, and a file then comes back as UnknownError. So only the files
    // Windows vouches for are held to the full answer, and there have to be at least two.
    const paths = ["notepad.exe", "hal.dll", "kernel32.dll", "user32.dll"].map((name) => join(system32, name));
    const result = await reader.readMany(paths);
    const answers = paths.map((path) => ({ path, info: result.get(path) }));
    const summary = answers.map(({ path, info }) => `${path}: ${info?.status ?? "no answer"} ${info?.signer ?? ""} ${info?.message ?? ""}`).join("; ");
    const vouched = answers.filter(({ info }) => info?.status === "Valid");
    expect(vouched.length, summary).toBeGreaterThanOrEqual(2);
    for (const { path, info } of vouched) {
      expect(info?.signer?.toLowerCase(), path).toContain("microsoft");
      expect(info?.ok, path).toBe(true);
      expect(info?.version, path).toMatch(/^\d+\./);
    }
    expect(warnings).toEqual([]);
  });

  it("reads several real files in one run, and gives one answer for each", async () => {
    const reader = new SignatureReader(createPowerShellRunner());
    const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
    const names = ["notepad.exe", "hal.dll", "kernel32.dll", "user32.dll", "advapi32.dll"];
    const paths = names.map((name) => join(system32, name));
    const result = await reader.readMany(paths);
    expect([...result.keys()].sort()).toEqual([...paths].sort());
  });
});

describe("the Windows signature check", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-signature-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("accepts only a valid signature that carries the expected name", () => {
    expect(isSignedBy(VALID_NVIDIA, "NVIDIA Corporation")).toBe(true);
    expect(isSignedBy({ ...VALID_NVIDIA, status: "NotSigned" }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy({ ...VALID_NVIDIA, status: "HashMismatch" }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy({ ...VALID_NVIDIA, signer: "CN=Someone Else, C=US" }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy({ ...VALID_NVIDIA, signer: "CN=NVIDIA Corporation Labs, C=US" }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy({ ...VALID_NVIDIA, signer: "CN=Not NVIDIA Corporation, O=Someone" }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy({ ...VALID_NVIDIA, signer: 'O="Someone Else, CN=NVIDIA Corporation"' }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy({ ...VALID_NVIDIA, signer: null }, "NVIDIA Corporation")).toBe(false);
    expect(isSignedBy(UNKNOWN_SIGNATURE, "NVIDIA Corporation")).toBe(false);
    // The name may sit in the organisation entry instead of the common name.
    expect(isSignedBy({ ...VALID_NVIDIA, signer: "CN= NVIDIA driver, O=NVIDIA Corporation, C=US" }, "NVIDIA Corporation")).toBe(true);
  });

  it("reads many files in one run and gives back their versions", async () => {
    const asked: string[][] = [];
    const files = await Promise.all(["a.dll", "b.dll", "c.dll"].map((name) => writeFile(join(root, name), "x").then(() => join(root, name))));
    const reader = new SignatureReader(answering(VALID_NVIDIA, (paths) => asked.push(paths)));
    const result = await reader.readMany(files);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toHaveLength(3);
    expect(result.get(files[0] ?? "")).toEqual(VALID_NVIDIA);
    expect(result.size).toBe(3);
  });

  it("asks again only for files whose result it does not have yet", async () => {
    const asked: string[][] = [];
    const first = join(root, "first.dll");
    const second = join(root, "second.dll");
    await writeFile(first, "x");
    const reader = new SignatureReader(answering({ status: "NotSigned" }, (paths) => asked.push(paths)));
    await reader.readMany([first]);
    await writeFile(second, "y");
    await reader.readMany([first, second]);
    expect(asked).toEqual([[first], [second]]);
  });

  it("asks again when a file has changed since it was read", async () => {
    const asked: string[][] = [];
    const file = join(root, "changing.dll");
    await writeFile(file, "x");
    const reader = new SignatureReader(answering({ status: "NotSigned" }, (paths) => asked.push(paths)));
    await reader.readMany([file]);
    await writeFile(file, "a longer content");
    await reader.readMany([file]);
    expect(asked).toEqual([[file], [file]]);
  });

  it("splits more files than fit in one run", async () => {
    const asked: string[][] = [];
    const files: string[] = [];
    for (let index = 0; index < 45; index += 1) {
      const path = join(root, `${index}.dll`);
      await writeFile(path, "x");
      files.push(path);
    }
    const reader = new SignatureReader(answering({ status: "NotSigned" }, (paths) => asked.push(paths)));
    const result = await reader.readMany(files);
    expect(asked.map((paths) => paths.length)).toEqual([20, 20, 5]);
    expect(result.size).toBe(45);
  });

  it("leaves out files that are not there, and counts a file Windows says nothing about as not signed", async () => {
    const asked: string[][] = [];
    const file = join(root, "present.dll");
    await writeFile(file, "x");
    const reader = new SignatureReader(answering({ status: "Valid" }, (paths) => asked.push(paths)));
    const result = await reader.readMany([file, join(root, "missing.dll")]);
    expect(asked).toEqual([[file]]);
    expect(result.has(join(root, "missing.dll"))).toBe(false);

    const silent = new SignatureReader(async () => ({ exitCode: 0, stdout: "[]", stderr: "" }));
    expect((await silent.check(file, "NVIDIA Corporation")).ok).toBe(false);
    expect(await silent.read(file)).toEqual(UNKNOWN_SIGNATURE);
  });
});
