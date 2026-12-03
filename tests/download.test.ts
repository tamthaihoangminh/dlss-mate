import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchToFile, type FetchLike } from "../src/main/core/download";
import { sha256Buffer } from "../src/main/core/hash";

const ADDRESS = "https://example.com/release.zip";
const BODY = Buffer.alloc(300_000, 7);
const HASH = sha256Buffer(BODY);

function serving(body: Buffer, status = 200): FetchLike {
  return async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < body.length; offset += 65_536) {
          controller.enqueue(body.subarray(offset, offset + 65_536));
        }
        controller.close();
      },
    });
    return new Response(stream, { status });
  };
}

async function code(action: () => Promise<unknown>): Promise<string> {
  try {
    await action();
  } catch (error) {
    return (error as { code?: string }).code ?? `not an AppError: ${String(error)}`;
  }
  return "no error";
}

describe("downloading a pinned release file", () => {
  let root: string;
  let target: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-download-"));
    target = join(root, "release.zip");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("keeps a file whose size and hash are the pinned ones, and reports progress", async () => {
    const seen: number[] = [];
    const digest = await fetchToFile(ADDRESS, target, { expectedSha256: HASH, expectedBytes: BODY.length, maxBytes: 1_000_000, onProgress: (bytes) => seen.push(bytes) }, serving(BODY));
    expect(digest).toEqual({ sha256: HASH, bytes: BODY.length });
    expect(seen.at(-1)).toBe(BODY.length);
    expect((await readFile(target)).equals(BODY)).toBe(true);
    expect(await readdir(root)).toEqual(["release.zip"]);
  });

  it("discards a file whose hash is not the pinned one, and leaves nothing behind", async () => {
    const other = Buffer.concat([BODY, Buffer.from("tampered")]);
    const result = await code(() => fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 1_000_000 }, serving(other)));
    expect(result).toBe("download-hash-mismatch");
    expect(await readdir(root)).toEqual([]);
  });

  it("discards a file of another size than the pinned release", async () => {
    const result = await code(() => fetchToFile(ADDRESS, target, { expectedSha256: sha256Buffer(BODY), expectedBytes: BODY.length + 1, maxBytes: 1_000_000 }, serving(BODY)));
    expect(result).toBe("download-size");
    expect(await readdir(root)).toEqual([]);
  });

  it("stops a download that grows past the size cap while it streams", async () => {
    const result = await code(() => fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 100_000 }, serving(BODY)));
    expect(result).toBe("download-size");
    expect(await readdir(root)).toEqual([]);
  });

  it("refuses an address that is not HTTPS, before touching the network", async () => {
    let asked = 0;
    const result = await code(() => fetchToFile("http://example.com/release.zip", target, { expectedSha256: HASH, maxBytes: 1_000_000 }, async () => {
      asked += 1;
      return new Response(BODY);
    }));
    expect(result).toBe("download-insecure");
    expect(asked).toBe(0);
  });

  it("refuses a redirect that leads down to HTTP", async () => {
    const result = await code(() =>
      fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 1_000_000 }, async () => new Response(null, { status: 302, headers: { location: "http://example.com/other.zip" } })),
    );
    expect(result).toBe("download-insecure");
    expect(await readdir(root)).toEqual([]);
  });

  it("follows a redirect that stays on HTTPS", async () => {
    const seen: string[] = [];
    const result = await fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 1_000_000 }, async (url) => {
      seen.push(url);
      return url === ADDRESS ? new Response(null, { status: 302, headers: { location: "https://cdn.example.com/release.zip" } }) : serving(BODY)(url, {});
    });
    expect(result.sha256).toBe(HASH);
    expect(seen).toEqual([ADDRESS, "https://cdn.example.com/release.zip"]);
    expect((await stat(target)).size).toBe(BODY.length);
  });

  it("gives up after too many redirects", async () => {
    const result = await code(() => fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 1_000_000 }, async () => new Response(null, { status: 302, headers: { location: ADDRESS } })));
    expect(result).toBe("download-redirect");
  });

  it("reports a server error by its status", async () => {
    expect(await code(() => fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 1_000_000 }, serving(Buffer.from("gone"), 404)))).toBe("download-http");
  });

  it("refuses a pinned hash that is no SHA-256", async () => {
    expect(await code(() => fetchToFile(ADDRESS, target, { expectedSha256: "not-a-hash", maxBytes: 1_000_000 }, serving(BODY)))).toBe("catalog-invalid");
  });

  it("replaces a half-written file from an earlier attempt", async () => {
    await writeFile(`${target}.part`, Buffer.from("left over"));
    await fetchToFile(ADDRESS, target, { expectedSha256: HASH, maxBytes: 1_000_000 }, serving(BODY));
    expect(await readdir(root)).toEqual(["release.zip"]);
  });
});
