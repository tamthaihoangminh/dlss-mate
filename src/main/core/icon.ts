import { open, type FileHandle } from "node:fs/promises";

/** The icon a program carries, read straight out of its file.
 *
 * A Windows program keeps its icon as a resource inside the file. It is read here as bytes, the
 * way a file is read: nothing from the program is loaded or run. Every offset and length in the
 * file is checked before it is used, and the total read is bounded, so a damaged or hostile file
 * can only make this give up. */

/** The most that is read from one program file while looking for the icon. */
const MAX_READ = 4 * 1024 * 1024;
/** The most one icon may take. An uncompressed 256 by 256 icon is 270 KB. */
const MAX_ICON = 1024 * 1024;

/** Numbers Windows gives to the two kinds of resource an icon is made of. */
const RT_ICON = 3;
const RT_GROUP_ICON = 14;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Anything unexpected in the file: a damaged file, or one that is not a Windows program at all. */
class NotAProgram extends Error {}

/** A program file opened for reading only, with every read checked against the file and counted. */
class ProgramFile {
  readonly size: number;
  private taken = 0;

  private constructor(
    private readonly handle: FileHandle,
    size: number,
  ) {
    this.size = size;
  }

  static async open(path: string): Promise<ProgramFile> {
    const handle = await open(path, "r");
    try {
      const { size } = await handle.stat();
      if (size < 64) throw new NotAProgram("too short");
      return new ProgramFile(handle, size);
    } catch (error) {
      await handle.close().catch(() => undefined);
      throw error;
    }
  }

  close(): Promise<void> {
    return this.handle.close();
  }

  /** The bytes from one place in the file. */
  async at(offset: number, length: number): Promise<Buffer> {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset > this.size || length > this.size - offset) {
      throw new NotAProgram("outside the file");
    }
    this.taken += length;
    if (this.taken > MAX_READ) throw new NotAProgram("too much to read");
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await this.handle.read(buffer, 0, length, offset);
    return buffer.subarray(0, bytesRead);
  }
}

interface Section {
  /** Where the section begins once the program is loaded, and how far it reaches. */
  rva: number;
  span: number;
  /** Where the same bytes lie in the file. */
  raw: number;
}

/** A number with a known size at a known place, or an error when the bytes are not there. */
function u8(buffer: Buffer, at: number): number {
  if (at < 0 || at >= buffer.length) throw new NotAProgram("short read");
  return buffer[at] ?? 0;
}
function u16(buffer: Buffer, at: number): number {
  if (at < 0 || at + 2 > buffer.length) throw new NotAProgram("short read");
  return buffer.readUInt16LE(at);
}
function u32(buffer: Buffer, at: number): number {
  if (at < 0 || at + 4 > buffer.length) throw new NotAProgram("short read");
  return buffer.readUInt32LE(at);
}

/** Where a place in the loaded program lies in the file. Null when it lies in no section. */
function inFile(sections: Section[], rva: number): number | null {
  const section = sections.find((item) => rva >= item.rva && rva < item.rva + item.span);
  if (!section) return null;
  const offset = rva - section.rva + section.raw;
  return offset < section.raw + section.span ? offset : null;
}

interface ResourceEntry {
  /** The number of the resource, when it has one. */
  id: number | null;
  /** Where the entry leads: into a list, or to the resource itself. */
  target: number;
  list: boolean;
}

/** The entries of one list in the resource tree, each at most a few. */
function entries(resources: Buffer, listAt: number): ResourceEntry[] {
  const count = u16(resources, listAt + 12) + u16(resources, listAt + 14);
  if (count > 512) throw new NotAProgram("too many resources");
  const out: ResourceEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    const at = listAt + 16 + index * 8;
    const name = u32(resources, at);
    const target = u32(resources, at + 4);
    // The highest bit of each says whether it is a name or a place.
    out.push({ id: (name & 0x80000000) === 0 ? name & 0x7fffffff : null, target: target & 0x7fffffff, list: (target & 0x80000000) !== 0 });
  }
  return out;
}

/** The one entry a list has, or the one with the lowest number when it has several. */
const main = (list: ResourceEntry[]): ResourceEntry | null => list.find((entry) => entry.id !== null) ?? list[0] ?? null;

interface Resource {
  /** Where the bytes lie inside the resource section, and how many there are. */
  at: number;
  size: number;
}

/** Follows one entry down to the resource itself, through the list of languages under it. */
function resourceOf(resources: Buffer, entry: ResourceEntry, resourcesRva: number): Resource | null {
  if (entry.list) {
    const language = main(entries(resources, entry.target));
    return language ? resourceOf(resources, language, resourcesRva) : null;
  }
  const data = entry.target;
  const rva = u32(resources, data);
  const size = u32(resources, data + 4);
  if (size > MAX_ICON) return null;
  const at = rva - resourcesRva;
  return at >= 0 && size >= 0 && at <= resources.length && size <= resources.length - at ? { at, size } : null;
}

/** One picture of the icon, with its size and its number of bits, as the program lists it. */
interface Picture {
  width: number;
  height: number;
  bits: number;
  /** The number of the resource that holds the picture. */
  id: number;
  size: number;
}

/** The icon of one Windows program file, as a small icon file with the one best picture in it.
 * Null when the file has no icon, or is not a program that can be read. */
export async function programIcon(path: string): Promise<Buffer | null> {
  let file: ProgramFile;
  try {
    file = await ProgramFile.open(path);
  } catch {
    return null;
  }
  try {
    return await readIcon(file);
  } catch {
    return null;
  } finally {
    await file.close().catch(() => undefined);
  }
}

async function readIcon(file: ProgramFile): Promise<Buffer | null> {
  // The two headers at the start say where the program's own headers are.
  const dos = await file.at(0, 64);
  if (u16(dos, 0) !== 0x5a4d) throw new NotAProgram("not a program");
  const peAt = u32(dos, 0x3c);
  const head = await file.at(peAt, 24);
  if (u32(head, 0) !== 0x00004550) throw new NotAProgram("not a program");
  const sectionCount = u16(head, 6);
  const optionalSize = u16(head, 20);
  if (sectionCount === 0 || sectionCount > 96) throw new NotAProgram("no sections");
  const optionalAt = peAt + 24;
  const optional = await file.at(optionalAt, optionalSize);
  const wide = u16(optional, 0) === 0x20b;
  const directoriesAt = wide ? 112 : 96;
  const directoryCount = u32(optional, wide ? 108 : 92);
  if (directoryCount < 3) return null;
  // The third directory is the resources: where the icon lives.
  const resourcesRva = u32(optional, directoriesAt + 2 * 8);
  const resourcesSize = u32(optional, directoriesAt + 2 * 8 + 4);
  if (resourcesRva === 0 || resourcesSize === 0) return null;

  const table = await file.at(optionalAt + optionalSize, sectionCount * 40);
  const sections: Section[] = [];
  for (let index = 0; index < sectionCount; index += 1) {
    const at = index * 40;
    const rawSize = u32(table, at + 16);
    sections.push({ rva: u32(table, at + 12), span: Math.max(u32(table, at + 8), rawSize), raw: u32(table, at + 20) });
  }
  const resourcesAt = inFile(sections, resourcesRva);
  if (resourcesAt === null) return null;
  const section = sections.find((item) => resourcesAt >= item.raw && resourcesAt < item.raw + item.span);
  if (!section) return null;
  const resources = await file.at(resourcesAt, Math.min(resourcesSize, section.raw + section.span - resourcesAt));

  // The tree starts with a list of resource kinds. The icon is two kinds: the pictures, and the
  // group that says which pictures belong together and what size each is.
  const kinds = entries(resources, 0);
  const groupKind = kinds.find((entry) => entry.id === RT_GROUP_ICON);
  const pictureKind = kinds.find((entry) => entry.id === RT_ICON);
  if (!groupKind || !pictureKind) return null;
  const group = main(entries(resources, groupKind.target));
  if (!group) return null;
  const groupData = resourceOf(resources, group, resourcesRva);
  if (!groupData) return null;

  const count = u16(resources, groupData.at + 4);
  if (count === 0 || count > 64) return null;
  const pictures: Picture[] = [];
  for (let index = 0; index < count; index += 1) {
    // Each line of the group: the sides in bytes, with 0 standing for 256; then the number of
    // bits, the size, and the number of the picture.
    const at = groupData.at + 6 + index * 14;
    const size = u32(resources, at + 8);
    const id = u16(resources, at + 12);
    if (size > 0 && size <= MAX_ICON) {
      pictures.push({ width: u8(resources, at) || 256, height: u8(resources, at + 1) || 256, bits: u16(resources, at + 6), id, size });
    }
  }
  if (pictures.length === 0) return null;

  const pictureLists = entries(resources, pictureKind.target);
  // The largest picture wins: it still looks right when the window shows it small.
  const best = [...pictures].sort((a, b) => b.width * b.height - a.width * a.height || b.bits - a.bits || a.id - b.id);
  for (const picture of best) {
    const entry = pictureLists.find((item) => item.id === picture.id && item.list);
    if (!entry) continue;
    const data = resourceOf(resources, entry, resourcesRva);
    // A picture may be stored as a PNG or in Windows' own icon layout. Anything else is not trusted.
    if (!data || data.size !== picture.size || data.size < 16) continue;
    const bytes = resources.subarray(data.at, data.at + data.size);
    if (!bytes.subarray(0, 8).equals(PNG) && u32(bytes, 0) !== 40 && u32(bytes, 0) !== 108 && u32(bytes, 0) !== 124) continue;

    // An icon file with one picture in it: six bytes of header, sixteen of entry, then the picture.
    const icon = Buffer.alloc(22);
    icon.writeUInt16LE(1, 2);
    icon.writeUInt16LE(1, 4);
    icon.writeUInt8(picture.width >= 256 ? 0 : picture.width, 6);
    icon.writeUInt8(picture.height >= 256 ? 0 : picture.height, 7);
    icon.writeUInt16LE(1, 10);
    icon.writeUInt16LE(picture.bits, 12);
    icon.writeUInt32LE(picture.size, 14);
    icon.writeUInt32LE(22, 18);
    return Buffer.concat([icon, bytes]);
  }
  return null;
}
