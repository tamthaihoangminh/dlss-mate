import type { PowerShellRunner } from "./powershell";
import { parseJsonOutput } from "./powershell";

export interface RunningProcess {
  id: number;
  name: string;
  path: string;
}

interface RawProcess {
  id?: unknown;
  name?: unknown;
  path?: unknown;
}

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$root = [System.IO.Path]::GetFullPath($env:DM_DIR).TrimEnd('\\') + '\\'
$r = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object {
  [pscustomobject]@{ id = $_.Id; name = $_.ProcessName; path = $_.Path }
})
ConvertTo-Json -InputObject $r -Compress
`;

/** Lists the running programs that were started from inside a folder.
 * A game started with administrator rights is not visible to a normal program, so this can
 * miss one; the install still refuses to replace a file that Windows has locked. */
export async function findRunningProcessesUnder(folder: string, run: PowerShellRunner): Promise<RunningProcess[]> {
  const result = await run(SCRIPT, { DM_DIR: folder }, 20_000);
  const raw = parseJsonOutput<RawProcess | RawProcess[]>(result);
  if (!raw) return [];
  const processes: RunningProcess[] = [];
  for (const item of Array.isArray(raw) ? raw : [raw]) {
    if (typeof item.id !== "number" || typeof item.name !== "string" || typeof item.path !== "string") continue;
    processes.push({ id: item.id, name: item.name, path: item.path });
  }
  return processes.sort((a, b) => a.name.localeCompare(b.name));
}
