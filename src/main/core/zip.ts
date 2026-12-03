import { open, type FileHandle } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

/** Reads single entries out of a ZIP file by their exact name.
 *
 * DLSS Mate never unpacks an archive to disk. It finds the central directory at the end of
 * the file, looks up the one entry named in its catalogue and inflates only that entry, in
 * memory. So there is no path to escape from and nothing unexpected is ever written.
 * The ReShade installer is a small program with a ZIP appended to it, which this reads too. */

const END_SIGNATURE = 0x06054b50;
const END_LENGTH = 22;
const END_MAX_COMMENT = 0xffff;
const CENTRAL_SIGNATURE = 0x02014b50;
const CENTRAL_LENGTH = 46;
const LOCAL_SIGNATURE = 0x04034b50;
const LOCAL_LENGTH = 30;
const ZIP64_END_SIGNATURE = 0x06064b50;
const ZIP64_END_LENGTH = 56;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_LOCATOR_LENGTH = 20;
const ZIP64_EXTRA_ID = 0x0001;

const MAX_ENTRIES = 100_000;
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES = 1.5 * 1024 * 1024 * 1024;

const CRC_TABLE = new Int32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value;
});

export function crc32(data: Uint8Array): number {
  let crc = -1;
  for (const byte of data) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

export interface ZipEntry {
  name: string;
  /** 0 means stored, 8 means deflated. */
  method: number;
  crc32: number;
  compressedBytes: number;
  uncompressedBytes: number;
  localHeaderOffset: number;
}

export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipFormatError";
  }
}

function isUnsafeName(name: string): boolean {
  const normalized = name.replaceAll("\\", "/");
  return (
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.split("/").some((part) => part === "..")
  );
}

async function startsWithDirectory(handle: FileHandle, offset: number): Promise<boolean> {
  if (offset < 0 || offset + 4 > (await handle.stat()).size) return false;
  const probe = Buffer.alloc(4);
  await handle.read(probe, 0, 4, offset);
  return probe.readUInt32LE(0) === CENTRAL_SIGNATURE;
}

/** The file position of the central directory: where the end record says, or, when that is
 * not a directory, directly before the end record. */
async function findDirectoryStart(handle: FileHandle, stated: number, bytes: number, endOffset: number, entryCount: number): Promise<number> {
  if (entryCount === 0 || (await startsWithDirectory(handle, stated))) return stated;
  const shifted = endOffset - bytes;
  if ((await startsWithDirectory(handle, shifted))) return shifted;
  throw new ZipFormatError("The ZIP directory was not found in this file.");
}

export class ZipReader {
  private constructor(
    private readonly handle: FileHandle,
    /** How far the archive starts into the file. Zero for a plain .zip. */
    private readonly base: number,
    readonly entries: ZipEntry[],
  ) {}

  static async open(path: string): Promise<ZipReader> {
    const handle = await open(path, "r");
    try {
      const { size } = await handle.stat();
      if (size < END_LENGTH) throw new ZipFormatError("The file is too short to be a ZIP archive.");
      const tailLength = Math.min(size, END_MAX_COMMENT + END_LENGTH + 1_048_576);
      const tail = Buffer.alloc(tailLength);
      await handle.read(tail, 0, tailLength, size - tailLength);
      const tailStart = size - tailLength;

      // Scanning backwards finds the real end record even when a digital signature follows it.
      let endOffset = -1;
      for (let index = tail.length - END_LENGTH; index >= 0; index -= 1) {
        if (tail.readUInt32LE(index) === END_SIGNATURE) {
          endOffset = tailStart + index;
          break;
        }
      }
      if (endOffset < 0) throw new ZipFormatError("No ZIP archive was found in this file.");

      const end = tail.subarray(endOffset - tailStart, endOffset - tailStart + END_LENGTH);
      let entryCount = end.readUInt16LE(10);
      let directoryBytes = end.readUInt32LE(12);
      let directoryOffset = end.readUInt32LE(16);

      if (entryCount === 0xffff || directoryOffset === 0xffffffff || directoryBytes === 0xffffffff) {
        if (endOffset < ZIP64_LOCATOR_LENGTH) throw new ZipFormatError("The ZIP64 locator is missing.");
        const locator = Buffer.alloc(ZIP64_LOCATOR_LENGTH);
        await handle.read(locator, 0, ZIP64_LOCATOR_LENGTH, endOffset - ZIP64_LOCATOR_LENGTH);
        if (locator.readUInt32LE(0) !== ZIP64_LOCATOR_SIGNATURE) {
          throw new ZipFormatError("The ZIP64 locator is invalid.");
        }
        const zip64EndOffset = Number(locator.readBigUInt64LE(8));
        const zip64End = Buffer.alloc(ZIP64_END_LENGTH);
        await handle.read(zip64End, 0, ZIP64_END_LENGTH, zip64EndOffset);
        if (zip64End.readUInt32LE(0) !== ZIP64_END_SIGNATURE) {
          throw new ZipFormatError("The ZIP64 end record is invalid.");
        }
        entryCount = Number(zip64End.readBigUInt64LE(32));
        directoryBytes = Number(zip64End.readBigUInt64LE(40));
        directoryOffset = Number(zip64End.readBigUInt64LE(48));
      }

      if (entryCount > MAX_ENTRIES || directoryBytes > MAX_DIRECTORY_BYTES) {
        throw new ZipFormatError("The ZIP archive is larger than DLSS Mate will read.");
      }
      // The directory is where the end record says, unless something sits in front of the
      // archive, as with an installer that carries a ZIP inside its program. Then the offsets
      // count from the start of the archive, and everything is shifted by that much.
      const directoryStart = await findDirectoryStart(handle, directoryOffset, directoryBytes, endOffset, entryCount);
      const base = directoryStart - directoryOffset;
      const directory = Buffer.alloc(directoryBytes);
      await handle.read(directory, 0, directoryBytes, directoryStart);

      const entries: ZipEntry[] = [];
      let cursor = 0;
      for (let index = 0; index < entryCount; index += 1) {
        if (cursor + CENTRAL_LENGTH > directory.length) throw new ZipFormatError("The ZIP directory is truncated.");
        if (directory.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) throw new ZipFormatError("The ZIP directory is invalid.");
        const method = directory.readUInt16LE(cursor + 10);
        let compressedBytes = directory.readUInt32LE(cursor + 20);
        let uncompressedBytes = directory.readUInt32LE(cursor + 24);
        const nameLength = directory.readUInt16LE(cursor + 28);
        const extraLength = directory.readUInt16LE(cursor + 30);
        const commentLength = directory.readUInt16LE(cursor + 32);
        let localHeaderOffset = directory.readUInt32LE(cursor + 42);
        const name = directory.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
        const crc = directory.readUInt32LE(cursor + 16);

        let extraCursor = cursor + 46 + nameLength;
        const extraEnd = extraCursor + extraLength;
        while (extraCursor + 4 <= extraEnd) {
          const extraId = directory.readUInt16LE(extraCursor);
          const extraSize = directory.readUInt16LE(extraCursor + 2);
          let dataCursor = extraCursor + 4;
          if (extraId === ZIP64_EXTRA_ID) {
            if (uncompressedBytes === 0xffffffff && dataCursor + 8 <= extraEnd) {
              uncompressedBytes = Number(directory.readBigUInt64LE(dataCursor));
              dataCursor += 8;
            }
            if (compressedBytes === 0xffffffff && dataCursor + 8 <= extraEnd) {
              compressedBytes = Number(directory.readBigUInt64LE(dataCursor));
              dataCursor += 8;
            }
            if (localHeaderOffset === 0xffffffff && dataCursor + 8 <= extraEnd) {
              localHeaderOffset = Number(directory.readBigUInt64LE(dataCursor));
            }
          }
          extraCursor += 4 + extraSize;
        }

        entries.push({ name, method, crc32: crc, compressedBytes, uncompressedBytes, localHeaderOffset });
        cursor += CENTRAL_LENGTH + nameLength + extraLength + commentLength;
      }
      return new ZipReader(handle, base, entries);
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  find(name: string): ZipEntry | null {
    return this.entries.find((entry) => entry.name === name) ?? null;
  }

  /** Returns the inflated content of one entry, after checking its size and checksum. */
  async read(entry: ZipEntry): Promise<Buffer> {
    if (isUnsafeName(entry.name)) throw new ZipFormatError(`Refusing to read an entry with an unsafe name: ${entry.name}`);
    if (entry.uncompressedBytes > MAX_ENTRY_BYTES || entry.compressedBytes > MAX_ENTRY_BYTES) {
      throw new ZipFormatError(`The entry ${entry.name} is larger than DLSS Mate will read.`);
    }
    const header = Buffer.alloc(LOCAL_LENGTH);
    const headerOffset = this.base + entry.localHeaderOffset;
    await this.handle.read(header, 0, LOCAL_LENGTH, headerOffset);
    if (header.readUInt32LE(0) !== LOCAL_SIGNATURE) throw new ZipFormatError(`The local header of ${entry.name} is invalid.`);
    const dataOffset = headerOffset + LOCAL_LENGTH + header.readUInt16LE(26) + header.readUInt16LE(28);
    const compressed = Buffer.alloc(entry.compressedBytes);
    if (entry.compressedBytes > 0) {
      await this.handle.read(compressed, 0, entry.compressedBytes, dataOffset);
    }
    let content: Buffer;
    if (entry.method === 0) {
      content = compressed;
    } else if (entry.method === 8) {
      content = inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
    } else {
      throw new ZipFormatError(`The entry ${entry.name} uses a compression method DLSS Mate does not read.`);
    }
    if (content.length !== entry.uncompressedBytes) throw new ZipFormatError(`The entry ${entry.name} has an unexpected size.`);
    if (crc32(content) !== entry.crc32) throw new ZipFormatError(`The checksum of ${entry.name} does not match.`);
    return content;
  }

  async close(): Promise<void> {
    await this.handle.close();
  }
}
