import { describe, expect, it } from "vitest";
import { asObject, asString, parseVdf, VdfError } from "../src/main/core/vdf";

/** The shape of a real libraryfolders.vdf: tabs, escaped backslashes, an empty value. */
const LIBRARY = [
  '"libraryfolders"',
  "{",
  '\t"0"',
  "\t{",
  '\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"',
  '\t\t"label"\t\t""',
  '\t\t"apps"',
  "\t\t{",
  '\t\t\t"284160"\t\t"56074473481"',
  "\t\t}",
  "\t}",
  "}",
  "",
].join("\r\n");

describe("Steam's key-value format", () => {
  it("reads a file that names its root block", () => {
    expect(parseVdf(LIBRARY)).toEqual({
      libraryfolders: { "0": { path: "C:\\Program Files (x86)\\Steam", label: "", apps: { "284160": "56074473481" } } },
    });
  });

  it("reads a file that is a bare object", () => {
    expect(parseVdf('{ "appid" "284160" }')).toEqual({ appid: "284160" });
  });

  it("reads an empty file as nothing", () => {
    expect(parseVdf("")).toEqual({});
    expect(parseVdf("  \r\n")).toEqual({});
  });

  it("ignores comments and a byte order mark", () => {
    expect(parseVdf("\uFEFF// made by Steam\r\n\"a\" \"1\" // trailing\r\n")).toEqual({ a: "1" });
  });

  it("does not mistake a web address for a comment", () => {
    expect(parseVdf('"homepage" "https://example.example/game"')).toEqual({ homepage: "https://example.example/game" });
  });

  it("reads values without quotes", () => {
    expect(parseVdf("appid 284160\nname BeamNG")).toEqual({ appid: "284160", name: "BeamNG" });
  });

  it("reads escaped quotes and escapes", () => {
    expect(parseVdf('"name" "say \\"hi\\" now"')).toEqual({ name: 'say "hi" now' });
    expect(parseVdf('"a" "b\\\\c"')).toEqual({ a: "b\\c" });
  });

  it("keeps objects that share a key as the first one, like Steam does", () => {
    expect(parseVdf('"a" "1" "a" "2"')).toEqual({ a: "2" });
  });

  it("refuses a file that ends inside an object", () => {
    expect(() => parseVdf('"AppState" { "appid" "1"')).toThrow(VdfError);
  });

  it("refuses a closing brace that was never opened", () => {
    expect(() => parseVdf('"a" "1" }')).toThrow(VdfError);
  });

  it("refuses a key without a value", () => {
    expect(() => parseVdf('"a"')).toThrow(VdfError);
    expect(() => parseVdf('"a" {')).toThrow(VdfError);
  });

  it("refuses content that follows a complete bare object", () => {
    expect(() => parseVdf('{ "a" "1" } "b" "2"')).toThrow(VdfError);
  });

  it("tells a string from an object", () => {
    const parsed = parseVdf('"s" "x" "o" { "k" "v" }');
    expect(asString(parsed.s)).toBe("x");
    expect(asObject(parsed.o)).toEqual({ k: "v" });
    expect(asObject(parsed.s)).toBeNull();
    expect(asString(parsed.o)).toBeNull();
    expect(asObject(parsed.missing)).toBeNull();
  });
});
