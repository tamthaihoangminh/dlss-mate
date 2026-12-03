import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { programIcon } from "../src/main/core/icon";

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A stand-in for a picture in PNG form: the mark every PNG starts with, then the sides, then padding. */
function png(width: number, height: number, padding = 8): Buffer {
  const head = Buffer.alloc(24);
  PNG_START.copy(head, 0);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return Buffer.concat([head, Buffer.alloc(padding, 0x5a)]);
}

/** A Windows program file with an icon in it, made from scratch: only what the reader looks at. */
function program(pictures: { bytes: Buffer; width: number; height: number; bits: number; id: number }[], options: { group?: boolean; rva?: number } = {}): Buffer {
  const count = pictures.length;
  const iconDir = 32;
  const groupDir = iconDir + 16 + count * 8;
  const languageDirs = groupDir + 24;
  const dataEntries = languageDirs + (count + 1) * 24;
  const groupData = dataEntries + (count + 1) * 16;
  const picturesAt = groupData + 6 + count * 14;
  const total = picturesAt + pictures.reduce((sum, picture) => sum + picture.bytes.length, 0);
  const resources = Buffer.alloc(total);
  const u16 = (at: number, value: number) => resources.writeUInt16LE(value, at);
  const u32 = (at: number, value: number) => resources.writeUInt32LE(value >>> 0, at);
  const list = (at: number, named: number, ids: number) => {
    u16(at + 12, named);
    u16(at + 14, ids);
  };
  const entry = (at: number, id: number, target: number, directory: boolean) => {
    u32(at, id);
    u32(at + 4, directory ? target | 0x80000000 : target);
  };

  // Without the group, the list of kinds names only the pictures, and nothing says which belong together.
  list(0, 0, options.group === false ? 1 : 2);
  entry(16, 3, iconDir, true);
  if (options.group !== false) entry(24, 14, groupDir, true);
  list(iconDir, 0, count);
  pictures.forEach((picture, index) => entry(iconDir + 16 + index * 8, picture.id, languageDirs + index * 24, true));
  list(groupDir, 0, 1);
  entry(groupDir + 16, 101, languageDirs + count * 24, true);
  let offset = 0;
  pictures.forEach((picture, index) => {
    list(languageDirs + index * 24, 0, 1);
    entry(languageDirs + index * 24 + 16, 0x409, dataEntries + index * 16, false);
    u32(dataEntries + index * 16, 0x1000 + picturesAt + offset);
    u32(dataEntries + index * 16 + 4, picture.bytes.length);
    picture.bytes.copy(resources, picturesAt + offset);
    offset += picture.bytes.length;
  });
  list(languageDirs + count * 24, 0, 1);
  entry(languageDirs + count * 24 + 16, 0x409, dataEntries + count * 16, false);
  u32(dataEntries + count * 16, 0x1000 + groupData);
  u32(dataEntries + count * 16 + 4, 6 + count * 14);
  u16(groupData + 2, 1);
  u16(groupData + 4, count);
  pictures.forEach((picture, index) => {
    const at = groupData + 6 + index * 14;
    resources.writeUInt8(picture.width === 256 ? 0 : picture.width, at);
    resources.writeUInt8(picture.height === 256 ? 0 : picture.height, at + 1);
    u16(at + 4, 1);
    u16(at + 6, picture.bits);
    u32(at + 8, picture.bytes.length);
    u16(at + 12, picture.id);
  });

  const rva = options.rva ?? 0x1000;
  const raw = 0x200;
  const file = Buffer.alloc(raw + resources.length + 16);
  file.write("MZ", 0, "latin1");
  file.writeUInt32LE(0x80, 0x3c);
  file.write("PE\0\0", 0x80, "latin1");
  file.writeUInt16LE(1, 0x84 + 2);
  file.writeUInt16LE(224, 0x84 + 16);
  file.writeUInt16LE(0x10b, 0x98);
  file.writeUInt32LE(16, 0x98 + 92);
  file.writeUInt32LE(rva, 0x98 + 96 + 2 * 8);
  file.writeUInt32LE(total, 0x98 + 96 + 2 * 8 + 4);
  const section = 0x98 + 224;
  file.write(".rsrc", section, "latin1");
  file.writeUInt32LE(total, section + 8);
  file.writeUInt32LE(rva, section + 12);
  file.writeUInt32LE(total + 16, section + 16);
  file.writeUInt32LE(raw, section + 20);
  resources.copy(file, raw);
  return file;
}

describe("the icon of a program file", () => {
  let folder = "";
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "dlssmate-icon-"));
  });
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
  });

  it("gives the largest picture of the icon, as an icon file with one picture in it", async () => {
    const small = png(16, 16);
    const large = png(48, 48);
    const path = join(folder, "sizes.exe");
    await writeFile(path, program([{ bytes: small, width: 16, height: 16, bits: 32, id: 1 }, { bytes: large, width: 48, height: 48, bits: 32, id: 2 }]));
    const icon = await programIcon(path);
    expect(icon).not.toBeNull();
    // The header of an icon file with one picture, then the entry: 48 by 48, then where the picture starts.
    expect(icon?.subarray(0, 6).equals(Buffer.from([0, 0, 1, 0, 1, 0]))).toBe(true);
    expect([icon?.readUInt8(6), icon?.readUInt8(7), icon?.readUInt16LE(12), icon?.readUInt32LE(14), icon?.readUInt32LE(18)]).toEqual([48, 48, 32, large.length, 22]);
    expect(icon?.subarray(22).equals(large)).toBe(true);
  });

  it("reads a side of 256, which the file writes as 0", async () => {
    const path = join(folder, "large.exe");
    await writeFile(path, program([{ bytes: png(256, 256), width: 256, height: 256, bits: 24, id: 7 }]));
    const icon = await programIcon(path);
    expect([icon?.readUInt8(6), icon?.readUInt8(7)]).toEqual([0, 0]);
  });

  it("has no icon for a file with no group, and for files that are not programs", async () => {
    const noGroup = join(folder, "no-group.exe");
    await writeFile(noGroup, program([{ bytes: png(16, 16), width: 16, height: 16, bits: 32, id: 1 }], { group: false }));
    expect(await programIcon(noGroup)).toBeNull();
    const text = join(folder, "notes.txt");
    await writeFile(text, "This is only text, and it is long enough to be looked at as if it were a program file. ".repeat(4));
    expect(await programIcon(text)).toBeNull();
    const empty = join(folder, "empty.exe");
    await writeFile(empty, "");
    expect(await programIcon(empty)).toBeNull();
    expect(await programIcon(join(folder, "not-there.exe"))).toBeNull();
  });

  it("gives up on a file that points outside itself, without reading on", async () => {
    const path = join(folder, "broken.exe");
    await writeFile(path, program([{ bytes: png(16, 16), width: 16, height: 16, bits: 32, id: 1 }], { rva: 0x7ffffff0 }));
    expect(await programIcon(path)).toBeNull();
    const truncated = join(folder, "cut.exe");
    const whole = await readFile(path);
    await writeFile(truncated, whole.subarray(0, 0x120));
    expect(await programIcon(truncated)).toBeNull();
  });

  it("never changes the file it reads", async () => {
    const path = join(folder, "kept.exe");
    await writeFile(path, program([{ bytes: png(16, 16), width: 16, height: 16, bits: 32, id: 1 }]));
    const before = await readFile(path);
    await programIcon(path);
    expect((await readFile(path)).equals(before)).toBe(true);
  });
});

describe("the icon of a program that ships with Windows", () => {
  // Read only, and only a file of Windows itself: nothing of the person's own is touched.
  const candidates = ["notepad.exe", "calc.exe", "explorer.exe", "cmd.exe", "charmap.exe"].map((name) => join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", name));
  const path = candidates.find((candidate) => existsSync(candidate));

  it.skipIf(process.platform !== "win32" || path === undefined)("reads the icon of a program that ships with Windows", async () => {
    const icon = await programIcon(path ?? "");
    expect(icon).not.toBeNull();
    expect(icon?.subarray(0, 6).equals(Buffer.from([0, 0, 1, 0, 1, 0]))).toBe(true);
    const picture = icon?.subarray(22) ?? Buffer.alloc(0);
    // Stored as a PNG, or in Windows' own layout, which starts with the size of its header.
    expect(picture.subarray(0, 8).equals(PNG_START) || [40, 108, 124].includes(picture.readUInt32LE(0))).toBe(true);
    expect(picture.length).toBe(icon?.readUInt32LE(14));
  });
});
