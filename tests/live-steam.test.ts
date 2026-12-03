import { describe, expect, it } from "vitest";
import { createPowerShellRunner } from "../src/main/core/powershell";
import { findSteamFolder, readSteamGames } from "../src/main/core/steam";

/**
 * Reads the Steam library that is really on this machine. It is skipped unless
 * DLSSMATE_LIVE=1 is set, because it depends on the computer and changes nothing.
 */
describe.skipIf(process.env["DLSSMATE_LIVE"] !== "1")("the Steam library on this machine", () => {
  it("is read without an error", async () => {
    const run = createPowerShellRunner();
    const steam = await findSteamFolder(run);
    const games = steam ? await readSteamGames(steam) : [];
    console.log("Steam folder:", steam);
    console.log("Games:", games.map((game) => `${game.appId} ${game.name} -> ${game.installDir}`).join("\n       "));
    expect(Array.isArray(games)).toBe(true);
  });
});
