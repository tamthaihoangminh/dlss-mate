import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rename, unlink } from "node:fs/promises";
import { AppError } from "./errors";
import type { Digest } from "./hash";

export interface DownloadOptions {
  expectedSha256: string;
  expectedBytes?: number;
  maxBytes: number;
  onProgress?: (received: number) => void;
  timeoutMs?: number;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 20 * 60_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function removeIfExists(path: string): Promise<void> {
  await unlink(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

async function followRedirects(start: string, fetchImpl: FetchLike, signal: AbortSignal): Promise<Response> {
  let target = new URL(start);
  for (let hop = 0; ; hop += 1) {
    // Every hop must stay on HTTPS; a redirect to plain HTTP is refused.
    if (target.protocol !== "https:") {
      throw new AppError("download-insecure", "DLSS Mate only downloads over HTTPS.");
    }
    const response = await fetchImpl(target.toString(), { redirect: "manual", signal });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) {
      throw new AppError("download-redirect", "The download server sent a redirect without an address.");
    }
    if (hop >= MAX_REDIRECTS) {
      throw new AppError("download-redirect", "The download server redirected too many times.");
    }
    target = new URL(location, target);
  }
}

async function streamToFile(body: ReadableStream<Uint8Array>, temporary: string, options: DownloadOptions): Promise<Digest> {
  const hash = createHash("sha256");
  const output = createWriteStream(temporary, { flags: "w" });
  const reader = body.getReader();
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      // The size cap is enforced while streaming, before the hash is ever compared.
      if (bytes > options.maxBytes) {
        throw new AppError("download-size", "The download was larger than DLSS Mate allows, so it was stopped.");
      }
        hash.update(value);
        options.onProgress?.(bytes);
      if (!output.write(value)) {
        await new Promise<void>((resolve) => output.once("drain", resolve));
      }
    }
    await new Promise<void>((resolve, reject) => {
      output.end((error?: Error | null) => (error ? reject(error) : resolve()));
    });
  } catch (error) {
    output.destroy();
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  return { sha256: hash.digest("hex"), bytes };
}

function normalize(error: unknown): unknown {
  if (error instanceof AppError) return error;
  if ((error as Error).name === "AbortError") {
    return new AppError("download-timeout", "The download took too long and was stopped.");
  }
  return new AppError(
    "download-failed",
    "The download could not be completed.",
    String((error as Error).message || error).slice(0, 300),
  );
}

/** Downloads a release file to a temporary file, hashing it as it streams, and keeps it only
 * when its size and SHA-256 are exactly the ones pinned in the catalogue. */
export async function fetchToFile(
  url: string,
  destination: string,
  options: DownloadOptions,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<Digest> {
  const expected = options.expectedSha256.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expected)) {
    throw new AppError("catalog-invalid", "The catalogue does not pin a valid hash for this download.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const temporary = `${destination}.part`;
  try {
    await removeIfExists(temporary);
    const response = await followRedirects(url, fetchImpl, controller.signal);
    if (!response.ok) {
      throw new AppError("download-http", `The download server answered with status ${response.status}.`);
    }
    if (!response.body) {
      throw new AppError("download-empty", "The download server sent an empty response.");
    }
    const digest = await streamToFile(response.body, temporary, options);
    if (options.expectedBytes !== undefined && digest.bytes !== options.expectedBytes) {
      throw new AppError("download-size", "The downloaded file has a different size than the pinned release, so it was discarded.");
    }
    if (digest.sha256 !== expected) {
      throw new AppError(
        "download-hash-mismatch",
        "The downloaded file does not match the SHA-256 pinned for it, so it was discarded.",
        `Expected ${expected}\nReceived ${digest.sha256}`,
      );
    }
    await rename(temporary, destination);
    return digest;
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw normalize(error);
  } finally {
    clearTimeout(timer);
  }
}
