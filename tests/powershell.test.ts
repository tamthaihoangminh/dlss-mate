import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { findRunningProcessesUnder } from "../src/main/core/processGuard";
import { createPowerShellRunner, parseJsonOutput } from "../src/main/core/powershell";

describe.skipIf(process.platform !== "win32")("Windows PowerShell", () => {
  it("reads compact JSON, and says when the answer is not JSON", () => {
    expect(parseJsonOutput({ exitCode: 0, stdout: ' {"a":1}\r\n', stderr: "" })).toEqual({ a: 1 });
    expect(parseJsonOutput({ exitCode: 0, stdout: "", stderr: "" })).toBeNull();
    expect(() => parseJsonOutput({ exitCode: 0, stdout: "not json", stderr: "" })).toThrow(/could not read/);
  });

  it("hands values over in the environment, so nothing can be spliced into a script", async () => {
    const tricky = "it's a \"quote\"; Remove-Item -Recurse C:\\ -Force";
    const result = await createPowerShellRunner()("[pscustomobject]@{ value = $env:DM_VALUE } | ConvertTo-Json -Compress", { DM_VALUE: tricky });
    expect(parseJsonOutput<{ value: string }>(result)).toEqual({ value: tricky });
  });

  it("finds a running program by the folder it was started from", async () => {
    // This test itself runs on a program: the one running the tests.
    const found = await findRunningProcessesUnder(dirname(process.execPath), createPowerShellRunner());
    expect(found.some((item) => item.path.toLowerCase() === process.execPath.toLowerCase())).toBe(true);
    expect(await findRunningProcessesUnder(`${dirname(process.execPath)}\\no-such-folder`, createPowerShellRunner())).toEqual([]);
  });
});
