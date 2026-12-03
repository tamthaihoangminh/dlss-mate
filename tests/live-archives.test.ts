import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMPONENT_KEYS, loadCatalog } from "../src/main/core/catalog";
import { sha256Buffer, sha256File } from "../src/main/core/hash";
import { ZipReader } from "../src/main/core/zip";

/**
 * Runs only with DLSSMATE_LIVE_ARCHIVES set to a folder that holds the real release
 * files named in the catalogue. It proves that the pinned hashes and the archive
 * reader agree with what the publishers actually ship.
 */
const folder = process.env["DLSSMATE_LIVE_ARCHIVES"];

describe.skipIf(!folder)("the real release archives", () => {
  const catalog = loadCatalog();

  for (const key of COMPONENT_KEYS) {
    it(`${key}: archive hash, entries and file hashes match the pinned catalogue`, async () => {
      const component = catalog.components[key];
      const path = join(folder ?? "", component.fileName);
      if (!existsSync(path)) throw new Error(`The folder has no ${component.fileName}.`);
      const digest = await sha256File(path);
      expect(digest?.sha256).toBe(component.sha256);
      expect(digest?.bytes).toBe(component.bytes);

      const reader = await ZipReader.open(path);
      try {
        for (const file of component.files) {
          const entry = reader.find(file.entry);
          expect(entry, file.entry).not.toBeNull();
          const content = await reader.read(entry!);
          expect(sha256Buffer(content), file.entry).toBe(file.sha256);
        }
      } finally {
        await reader.close();
      }
    });
  }
});
