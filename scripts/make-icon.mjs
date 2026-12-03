// Draws the app icon from geometric shapes, so it needs no image files from anywhere.
//
//   node scripts/make-icon.mjs
//
// Writes build/icon.ico (the Windows icon, in seven sizes) and build/icon.png (256 px).
// The mark: two overlapping frames, as in a before-and-after comparison, and the small
// green status dot that runs through the app.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const project = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(project, "build");

const COLORS = {
  background: [0x1e, 0x1e, 0x1e],
  backgroundBorder: [0x3d, 0x3d, 0x3d],
  backFrame: [0x79, 0x79, 0x79],
  frontFrame: [0xe8, 0xe8, 0xe8],
  dot: [0x22, 0xc5, 0x5e],
};

// Signed distance to a rounded rectangle: negative inside, in pixels.
function roundedRectangle(x, y, cx, cy, half, radius) {
  const qx = Math.abs(x - cx) - (half - radius);
  const qy = Math.abs(y - cy) - (half - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function circle(x, y, cx, cy, radius) {
  return Math.hypot(x - cx, y - cy) - radius;
}

/** How much of a pixel a shape covers, judged by its distance: smooth edges at any size. */
const cover = (distance) => Math.min(1, Math.max(0, 0.5 - distance));

/** Paints one shape over a pixel. `shape` gives the coverage, `alpha` may weaken it further. */
function over(pixel, shape, [r, g, b], alpha = 1) {
  const a = shape * alpha;
  if (a <= 0) return;
  const out = a + pixel[3] * (1 - a);
  for (let i = 0; i < 3; i += 1) pixel[i] = ([r, g, b][i] * a + pixel[i] * pixel[3] * (1 - a)) / out;
  pixel[3] = out;
}

/** One size of the icon: an RGBA buffer, row by row, top to bottom. */
function render(size) {
  const s = size / 256;
  const data = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5) / s;
      const y = (py + 0.5) / s;
      const pixel = [0, 0, 0, 0];

      // The dark tile the mark sits on, with a slightly lighter edge.
      over(pixel, cover(roundedRectangle(x, y, 128, 128, 112, 54)), COLORS.backgroundBorder);
      over(pixel, cover(roundedRectangle(x, y, 128, 128, 104, 46)), COLORS.background);

      // The frame behind: an outline only.
      over(
        pixel,
        cover(roundedRectangle(x, y, 113, 143, 57, 18)) * (1 - cover(roundedRectangle(x, y, 113, 143, 42, 3))),
        COLORS.backFrame,
      );

      // The frame in front hides part of the one behind, as a window would.
      over(pixel, cover(roundedRectangle(x, y, 143, 113, 57, 18)), COLORS.background);
      over(
        pixel,
        cover(roundedRectangle(x, y, 143, 113, 57, 18)) * (1 - cover(roundedRectangle(x, y, 143, 113, 42, 3))),
        COLORS.frontFrame,
      );

      // The status dot sits on the front frame's corner, with a little room around it.
      over(pixel, cover(circle(x, y, 193, 63, 32)), COLORS.background);
      over(pixel, cover(circle(x, y, 193, 63, 21)), COLORS.dot);

        // Colours are blended on a scale of 0 to 255 and coverage on one of 0 to 1, so coverage
        // is brought to the scale of the file. Written as it is, an opaque pixel came out one
        // step short of fully clear, and Windows drew nothing.
        data.set([pixel[0], pixel[1], pixel[2], pixel[3] * 255], (py * size + px) * 4);
    }
  }
  return data;
}

// ---------- File formats ----------

const CRC_TABLE = Int32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // colour type: RGBA
  // Each scanline is preceded by a filter byte; 0 means "as it is".
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let row = 0; row < size; row += 1) rgba.copy(raw, row * (size * 4 + 1) + 1, row * size * 4, (row + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** An icon entry as a plain bitmap, the form every Windows version reads. */
function encodeBitmap(size, rgba) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // an icon bitmap counts its mask as a second image
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const pixels = Buffer.alloc(size * size * 4);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const from = (row * size + column) * 4;
      // Bitmaps are stored bottom-up, and in blue, green, red, alpha order.
      const to = ((size - 1 - row) * size + column) * 4;
      pixels[to] = rgba[from + 2];
      pixels[to + 1] = rgba[from + 1];
      pixels[to + 2] = rgba[from];
      pixels[to + 3] = rgba[from + 3];
    }
  }
  // The transparency mask is all zeros: the alpha channel already says everything.
  const maskRow = Math.ceil(size / 32) * 4;
  return Buffer.concat([header, pixels, Buffer.alloc(maskRow * size)]);
}

function encodeIcon(images) {
  const directory = Buffer.alloc(6 + images.length * 16);
  directory.writeUInt16LE(0, 0);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);
  let offset = directory.length;
  images.forEach(({ size, bytes }, index) => {
    const entry = 6 + index * 16;
    directory[entry] = size === 256 ? 0 : size;
    directory[entry + 1] = size === 256 ? 0 : size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(bytes.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += bytes.length;
  });
  return Buffer.concat([directory, ...images.map((image) => image.bytes)]);
}

// ---------- The icon itself ----------

const SIZES = [16, 24, 32, 48, 64, 128, 256];
mkdirSync(OUT, { recursive: true });
const images = SIZES.map((size) => {
  const rgba = render(size);
  // The largest size is kept as a PNG inside the icon, as is usual; the rest are plain bitmaps.
  return { size, bytes: size === 256 ? encodePng(size, rgba) : encodeBitmap(size, rgba) };
});
writeFileSync(join(OUT, "icon.ico"), encodeIcon(images));
writeFileSync(join(OUT, "icon.png"), encodePng(256, render(256)));
console.log(`build/icon.ico  ${SIZES.join(", ")} px, ${encodeIcon(images).length} bytes`);
console.log(`build/icon.png  256 px`);
