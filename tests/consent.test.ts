import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REQUESTS, type RequestName } from "../src/shared/channels";
import { PAGES_VERSION } from "../src/shared/pages";
import { BEFORE_AGREEMENT, requireAgreement } from "../src/main/consent";
import { AppError } from "../src/main/core/errors";
import { defaultState, StateSchema, StateStore } from "../src/main/core/state";
import { createHarness, type Harness } from "./helpers/fakes";

const VERSION = "2026-11-29/2026-11-29";

describe("agreeing to the Terms of Service and the Privacy Policy", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("is not done until the person does it, also on a record from before there was anything to agree to", () => {
    expect(defaultState().settings.termsAccepted).toBeNull();
    const before = StateSchema.parse({ ...defaultState(), settings: { theme: "light", seenWelcome: true } });
    expect(before.settings.termsAccepted).toBeNull();
    expect(before.settings.theme).toBe("light");
    expect(before.settings.seenWelcome).toBe(true);
  });

  it("is saved with the dates of the two pages, and read back on the next start", async () => {
    await h.service.acceptTerms(VERSION);
    expect((await h.service.snapshot()).state.settings.termsAccepted).toBe(VERSION);
    const again = new StateStore(join(h.dataDir, "state.json"));
    expect((await again.load()).settings.termsAccepted).toBe(VERSION);
  });

  it("refuses anything longer than a date, so nothing else can be stored in its place", () => {
    const saved = StateSchema.safeParse({ ...defaultState(), settings: { theme: "dark", seenWelcome: false, termsAccepted: "x".repeat(81) } });
    expect(saved.success).toBe(false);
  });
});

describe("what the app does before the pages are agreed to", () => {
  const agreed = (name: RequestName, version: string | null = null) => {
    try {
      requireAgreement(name, version);
      return "allowed";
    } catch (error) {
      return error instanceof AppError ? error.code : String(error);
    }
  };

  it("is only to read what it saved, to take the agreement, and to open a link", () => {
    for (const name of BEFORE_AGREEMENT) expect(agreed(name)).toBe("allowed");
    for (const name of REQUESTS.filter((request) => !BEFORE_AGREEMENT.includes(request))) expect(agreed(name), name).toBe("consent-needed");
  });

  it("is everything, once the pages are agreed to as they are now", () => {
    for (const name of REQUESTS) expect(agreed(name, PAGES_VERSION), name).toBe("allowed");
  });

  it("asks again when a date on either page has changed since the agreement", () => {
    expect(agreed("library/scan", "2026-01-01/2026-01-01")).toBe("consent-needed");
    expect(agreed("library/scan", "")).toBe("consent-needed");
  });
});
