import { execFile } from "node:child_process";
import { AppError } from "./errors";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type PowerShellRunner = (script: string, env?: Record<string, string>, timeoutMs?: number) => Promise<CommandResult>;

const DEFAULT_TIMEOUT_MS = 30_000;

/** Runs a PowerShell script with `-EncodedCommand` and no profile.
 *
 * Scripts are fixed strings written in this code base. Every value that comes from the user
 * or from disk, a path for example, travels in an environment variable instead of being
 * spliced into the script, so nothing can be injected into what PowerShell executes. */
export function createPowerShellRunner(executable = "powershell.exe"): PowerShellRunner {
  return (script, env = {}, timeoutMs = DEFAULT_TIMEOUT_MS) =>
    new Promise((resolve, reject) => {
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      const options = {
        env: { ...process.env, ...env },
        timeout: timeoutMs,
        windowsHide: true,
        encoding: "utf8" as const,
        maxBuffer: 16 * 1024 * 1024,
      };
      execFile(executable, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], options, (error, stdout, stderr) => {
        if (error && error.code === "ENOENT") {
          reject(new AppError("powershell-missing", "Windows PowerShell was not found, so DLSS Mate cannot check this."));
          return;
        }
        if (error && (error as Error & { killed?: boolean }).killed) {
          reject(new AppError("powershell-timeout", "A Windows check took too long and was stopped."));
          return;
        }
        const exitCode = typeof error?.code === "number" ? error.code : 0;
        resolve({ exitCode, stdout, stderr });
      });
    });
}

/** Parses the compact JSON that the scripts here print, or returns null for an empty output. */
export function parseJsonOutput<T>(result: CommandResult): T | null {
  const text = result.stdout.trim();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AppError("powershell-output", "A Windows check returned something DLSS Mate could not read.");
  }
}
