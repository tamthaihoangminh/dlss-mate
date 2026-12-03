import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crc32, ZipFormatError, ZipReader, type ZipEntry } from "../src/main/core/zip";
import { createZip } from "./helpers/zip";

function entry(reader: ZipReader, name: string): ZipEntry {
  const found = reader.find(name);
  if (!found) throw new Error(`The test archive has no entry named ${name}.`);
  return found;
}

describe("reading single entries out of a ZIP file", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-zip-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function write(name: string, content: Buffer): Promise<string> {
    const path = join(root, name);
    await writeFile(path, content);
    return path;
  }

  it("knows the checksum of a known value", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("reads entries that are stored and entries that are deflated", async () => {
    const plain = Buffer.from("stored as it is");
    const packed = Buffer.alloc(50_000, 3);
    const path = await write("plain.zip", createZip([{ name: "a/one.dll", content: plain }, { name: "two.addon64", content: packed, deflate: true }]));
    const reader = await ZipReader.open(path);
    try {
      expect(reader.entries.map((item) => item.name)).toEqual(["a/one.dll", "two.addon64"]);
      expect((await reader.read(entry(reader, "a/one.dll"))).equals(plain)).toBe(true);
      expect((await reader.read(entry(reader, "two.addon64"))).equals(packed)).toBe(true);
      expect(reader.find("missing.dll")).toBeNull();
    } finally {
      await reader.close();
    }
  });

  it("reads an archive that follows a program and has a signature after it, like the ReShade installer", async () => {
    const content = Buffer.from("inside the installer");
    // The offsets in this archive count from the start of the archive, not of the file.
    const zip = createZip([{ name: "ReShade64.dll", content, deflate: true }]);
    const path = await write("setup.exe", Buffer.concat([Buffer.alloc(4096, 0x4d), zip, Buffer.from("digital signature bytes")]));
    const reader = await ZipReader.open(path);
    try {
      expect((await reader.read(entry(reader, "ReShade64.dll"))).equals(content)).toBe(true);
    } finally {
      await reader.close();
    }
  });

  it("notices when an entry's content no longer matches its checksum", async () => {
    const bytes = createZip([{ name: "one.dll", content: Buffer.from("original") }]);
    // The first entry starts right after its 30-byte header and its 7-byte name.
    bytes[37] = 0x58;
    const reader = await ZipReader.open(await write("broken.zip", bytes));
    try {
      const first = reader.entries[0];
      if (!first) throw new Error("The test archive is empty.");
      await expect(reader.read(first)).rejects.toThrow(ZipFormatError);
    } finally {
      await reader.close();
    }
  });

  it("refuses an entry whose name would lead outside the archive", async () => {
    const reader = await ZipReader.open(await write("evil.zip", createZip([{ name: "../../outside.dll", content: Buffer.from("x") }])));
    try {
      await expect(reader.read(entry(reader, "../../outside.dll"))).rejects.toThrow(ZipFormatError);
    } finally {
      await reader.close();
    }
  });

  it("says clearly when a file is no archive", async () => {
    const path = await write("text.zip", Buffer.from("this is not a zip file at all, just text"));
    await expect(ZipReader.open(path)).rejects.toThrow(ZipFormatError);
  });
});
