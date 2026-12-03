import { stat } from "node:fs/promises";
import type { SignatureInfo } from "@shared/types";
import { isFile } from "./fsx";
import { parseJsonOutput, type PowerShellRunner } from "./powershell";

interface RawSignature {
  path?: unknown;
  status?: unknown;
  signer?: unknown;
  thumbprint?: unknown;
  message?: unknown;
  version?: unknown;
}

/** One script reads every path in `$env:DM_TARGETS` (a JSON list), so eleven small files cost
 * one PowerShell start instead of eleven. Paths travel in an environment variable, never in
 * the script text. Windows PowerShell 5.1 hands a JSON list out as one object through the
 * pipeline, so it is read with `-InputObject` and not piped, or every path would be the list. */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$paths = ConvertFrom-Json -InputObject $env:DM_TARGETS
$r = @(foreach ($p in $paths) {
  try {
    $s = Get-AuthenticodeSignature -LiteralPath $p
    $c = $s.SignerCertificate
    $v = (Get-Item -LiteralPath $p).VersionInfo
    # The version text is written by hand by each publisher, and NVIDIA's reads "310,9,16,0".
    # The four numbers are the same for everyone, so they are used.
    $version = if ($v.ProductMajorPart -gt 0) { '{0}.{1}.{2}.{3}' -f $v.ProductMajorPart, $v.ProductMinorPart, $v.ProductBuildPart, $v.ProductPrivatePart } else { $v.ProductVersion }
    [pscustomobject]@{
      path = $p
      status = [string]$s.Status
      signer = if ($c) { $c.Subject } else { $null }
      thumbprint = if ($c) { $c.Thumbprint } else { $null }
      message = $s.StatusMessage
      version = if ($version) { $version } else { $null }
    }
  } catch {
    [pscustomobject]@{
      path = $p
      status = 'UnknownError'
      signer = $null
      thumbprint = $null
      message = [string]$_.Exception.Message
      version = $null
    }
  }
})
ConvertTo-Json -InputObject $r -Compress
`;

const CHUNK = 20;

export const UNKNOWN_SIGNATURE: SignatureInfo = {
  status: "Unknown",
  signer: null,
  thumbprint: null,
  message: "Windows returned no signature information.",
  version: null,
  ok: false,
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** True only when Windows says the signature is valid and the certificate carries exactly the
 * expected name, in its CN or O entry. "NVIDIA Corporation Labs" is not "NVIDIA Corporation". */
export function isSignedBy(info: SignatureInfo, expectedSigner: string): boolean {
  if (info.status !== "Valid" || info.signer === null) return false;
  return certificateNames(info.signer).has(expectedSigner.toLowerCase());
}

/** The values of the name entries in a certificate subject, such as the CN and O entries. */
function certificateNames(subject: string): Set<string> {
  const names = new Set<string>();
  let current = "";
  let quoted = false;
  const take = (part: string): void => {
    const equals = part.indexOf("=");
    if (equals > 0) names.add(part.slice(equals + 1).trim().toLowerCase());
  };
  // A comma inside quotes belongs to a name, not between two entries.
  for (const char of subject) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      take(current);
      current = "";
    } else current += char;
  }
  take(current);
  return names;
}

/** Reads the Windows code-signing status of files. */
export class SignatureReader {
  private readonly cache = new Map<string, SignatureInfo>();

  constructor(
    private readonly run: PowerShellRunner,
    private readonly timeoutMs = 90_000,
    private readonly warn: (message: string) => void = () => undefined,
  ) {}

  async read(path: string): Promise<SignatureInfo> {
    return (await this.readMany([path])).get(path) ?? UNKNOWN_SIGNATURE;
  }

  async check(path: string, expectedSigner: string): Promise<{ ok: boolean; info: SignatureInfo }> {
    const info = await this.read(path);
    return { ok: isSignedBy(info, expectedSigner), info };
  }

  /** Returns a result for every path that exists. A missing path simply has no entry. */
  async readMany(paths: string[]): Promise<Map<string, SignatureInfo>> {
    const results = new Map<string, SignatureInfo>();
    const toRead: string[] = [];
    for (const path of paths) {
      const cached = await this.cached(path);
      if (cached) results.set(path, cached);
      else if (await isFile(path)) toRead.push(path);
    }
    for (let index = 0; index < toRead.length; index += CHUNK) {
      const chunk = toRead.slice(index, index + CHUNK);
      const batch = await this.readChunk(chunk);
      for (const [path, info] of batch) {
        results.set(path, info);
        await this.remember(path, info);
      }
    }
    return results;
  }

  private async readChunk(paths: string[]): Promise<Map<string, SignatureInfo>> {
    const results = new Map<string, SignatureInfo>();
    const result = await this.run(SCRIPT, { DM_TARGETS: JSON.stringify(paths) }, this.timeoutMs);
    const raw = parseJsonOutput<RawSignature | RawSignature[]>(result);
    if (!raw || (Array.isArray(raw) && raw.length === 0)) {
      // Nothing came back, so every file counts as not signed. That is worth a line in the log.
      this.warn(`Windows returned no signature information for ${paths.length} file(s).${result.stderr.trim() ? ` ${result.stderr.trim().slice(0, 300)}` : ""}`);
      return results;
    }
    for (const item of Array.isArray(raw) ? raw : [raw]) {
      const path = text(item.path);
      if (!path) continue;
      results.set(path, {
        status: text(item.status) ?? "Unknown",
        signer: text(item.signer),
        thumbprint: text(item.thumbprint),
        message: text(item.message),
        version: text(item.version),
        ok: item.status === "Valid",
      });
    }
    return results;
  }

  /** A result is reused while the file keeps its size and modification time. */
  private async cached(path: string): Promise<SignatureInfo | null> {
    const key = await this.key(path);
    return key ? (this.cache.get(key) ?? null) : null;
  }

  /** A result is reused while the file keeps its size and modification time, unless Windows
   * could not say for sure. That can be a network problem with the revocation check, which
   * is over by the next try, so those results are not kept. */
  private async remember(path: string, info: SignatureInfo): Promise<void> {
    if (info.status === "UnknownError") return;
    const key = await this.key(path);
    if (key) this.cache.set(key, info);
  }

  private async key(path: string): Promise<string | null> {
    try {
      const info = await stat(path);
      return `${path}|${info.size}|${info.mtimeMs}`;
    } catch {
      return null;
    }
  }
}
