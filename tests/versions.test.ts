import { describe, expect, it } from "vitest";
import { compareVersions, newest } from "../src/main/core/versions";

describe("comparing version numbers", () => {
  it("tells older from newer, part by part, as numbers", () => {
    expect(compareVersions("310.9.16", "310.9.17")).toBeLessThan(0);
    expect(compareVersions("310.9.16", "310.9.9")).toBeGreaterThan(0);
    expect(compareVersions("310.10.0", "310.9.99")).toBeGreaterThan(0);
    expect(compareVersions("2.14.16", "2.14.16.0")).toBe(0);
    expect(compareVersions("310.9.16.0", "310.9.16")).toBe(0);
    expect(compareVersions("26.1025.0009", "26.1025.0010")).toBeLessThan(0);
  });

  it("reads the separators different makers use", () => {
    expect(compareVersions("310,9,16,0", "310.9.16")).toBe(0);
    expect(compareVersions("2-14-16", "2.14.16")).toBe(0);
  });

  it("falls back to text where a part is not a number", () => {
    expect(compareVersions("1.0.0", "1.0.0-beta")).toBeLessThan(0);
    expect(compareVersions("1.0.0-beta", "1.0.0")).toBeGreaterThan(0);
  });

  it("picks the newest of a list, and leaves out anything without a version", () => {
    const items = [{ v: "310.9.16" }, { v: null }, { v: "310.9.20" }, { v: "310.10.2" }, {}];
    expect(newest(items, (item) => item.v)).toBe(items[3]);
    expect(newest([{ v: null }], (item) => item.v)).toBeUndefined();
    expect(newest<{ v: string | null }>([], (item) => item.v)).toBeUndefined();
  });
});
