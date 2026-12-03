import { z } from "zod";
import { REQUESTS, type RequestName } from "./channels";

const nonEmptyString = z.string().min(1).max(4096);
const gameId = nonEmptyString;
const theme = z.enum(["dark", "darker", "light", "system"]);

export const CONTRACTS = {
  "app/getState": z.void(),
  "app/setTheme": z.object({ theme }),
  "app/openExternal": z.object({ url: z.url().max(2048) }),
  "app/openDataFolder": z.void(),
  "app/dataFolder": z.void(),
  "app/graphicsCard": z.void(),
  "app/prepare": z.void(),
  "app/setSeenWelcome": z.void(),
  "app/acceptTerms": z.object({ version: z.string().min(1).max(80) }),
  "library/scan": z.void(),
  "library/addManual": z.object({ installDir: nonEmptyString }),
  "library/forgetGame": z.object({ gameId }),
  "library/pickFolder": z.void(),
  "library/pickFile": z.void(),
  "library/openFolder": z.object({ path: nonEmptyString }),
  "game/detect": z.object({ gameId }),
  "game/setExe": z.object({ gameId, exePath: nonEmptyString }),
  "game/plan": z.object({ gameId }),
  "game/apply": z.object({ gameId, confirm: z.boolean(), acknowledgeAntiCheat: z.boolean() }),
  "game/revert": z.object({ gameId }),
  "game/release": z.object({ gameId }),
  "game/updateAll": z.object({ dlssPath: nonEmptyString.optional() }),
  "game/verify": z.object({ gameId }),
  "game/icon": z.object({ gameId }),
  "game/remove": z.object({ gameId }),
  "components/status": z.void(),
  "components/ensure": z.void(),
  "dlssFile/scanGames": z.object({ gameIds: z.array(gameId).max(500) }),
  "dlssFile/findNewer": z.void(),
  "dlssFile/inspect": z.object({ path: nonEmptyString }),
  "dlssFile/set": z.object({ path: nonEmptyString }),
  "dlssFile/clear": z.void(),
  "backups/usage": z.void(),
} satisfies Record<RequestName, z.ZodType>;

export type ContractName = keyof typeof CONTRACTS;

/** Fails at start-up if a request exists without a validation rule, or the other way round. */
export function assertContractsComplete(): void {
  const contractNames = Object.keys(CONTRACTS);
  for (const name of REQUESTS) {
    if (!contractNames.includes(name)) throw new Error(`No validation rule for request "${name}"`);
  }
  for (const name of contractNames) {
    if (!(REQUESTS as readonly string[]).includes(name)) throw new Error(`Validation rule for unknown request "${name}"`);
  }
}

export function parseRequest(name: string, payload: unknown): unknown {
  const contract = (CONTRACTS as Record<string, z.ZodType>)[name];
  if (!contract) throw new Error(`Unknown request "${name}"`);
  const result = contract.safeParse(payload);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Invalid request "${name}": ${issue ? `${issue.path.join(".") || "payload"} ${issue.message}` : "invalid payload"}`);
  }
  return result.data;
}
