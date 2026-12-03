import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ALLOWED_LINK_HOSTS } from "../src/shared/channels";
import { CONTRACTS } from "../src/shared/contracts";
import { PAGES_VERSION } from "../src/shared/pages";
import { dateOn, parseInline, parseMarkdown, plainText, type Block, type Inline } from "../src/renderer/src/lib/markdown";

const page = (file: string): string => fileURLToPath(new URL(`../${file}`, import.meta.url));
const TERMS = page("TERMS_OF_SERVICE.md");
const PRIVACY = page("PRIVACY_POLICY.md");

/** Every word of a page that is not code, with every mark that should have been taken out. */
function words(parts: Inline[]): string[] {
  return parts.flatMap((part) => (typeof part === "string" ? [part] : part.kind === "code" ? [] : [part.text]));
}

function links(blocks: Block[]): string[] {
  const hrefs: string[] = [];
  const take = (parts: Inline[]): void => {
    for (const part of parts) if (typeof part !== "string" && part.kind === "link") hrefs.push(part.href);
  };
  for (const block of blocks) {
    if (block.kind === "paragraph") take(block.parts);
    if (block.kind === "list") block.items.forEach(take);
    if (block.kind === "table") {
      block.head.forEach(take);
      block.rows.forEach((row) => row.forEach(take));
    }
  }
  return hrefs;
}

function tables(blocks: Block[]): Extract<Block, { kind: "table" }>[] {
  return blocks.filter((block): block is Extract<Block, { kind: "table" }> => block.kind === "table");
}

describe("reading one line", () => {
  it("keeps plain words as they are", () => {
    expect(parseInline("Nothing is sent anywhere.")).toEqual(["Nothing is sent anywhere."]);
  });

  it("tells bold, a name, code and a link apart", () => {
    expect(parseInline("**as is** and *Remove* in `%APPDATA%\\DLSS Mate`, see [LICENSE](LICENSE) and <https://reshade.me/>.")).toEqual([
      { kind: "bold", text: "as is" },
      " and ",
      { kind: "name", text: "Remove" },
      " in ",
      { kind: "code", text: "%APPDATA%\\DLSS Mate" },
      ", see ",
      { kind: "link", text: "LICENSE", href: "LICENSE" },
      " and ",
      { kind: "link", text: "https://reshade.me/", href: "https://reshade.me/" },
      ".",
    ]);
  });

  it("does not take an asterisk inside code for a mark", () => {
    expect(parseInline("the file `appmanifest_*.acf` of Steam")).toEqual(["the file ", { kind: "code", text: "appmanifest_*.acf" }, " of Steam"]);
  });

  it("leaves no mark behind in a title", () => {
    expect(plainText("2. At your **own** risk")).toBe("2. At your own risk");
  });
});

describe("reading a page", () => {
  it("reads headings, paragraphs, both kinds of list and a table, in order", () => {
    const blocks = parseMarkdown(
      [
        "# Title",
        "",
        "Last updated: 29 November 2026.",
        "It goes on here.",
        "",
        "## One",
        "",
        "- the first item,",
        "  which goes on",
        "- the second item",
        "",
        "1. first step",
        "2. second step",
        "",
        "| What | Why |",
        "| --- | --- |",
        "| a name | `code` |",
        "| another | because |",
      ].join("\n"),
    );
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "heading", "list", "list", "table"]);
    expect(blocks[0]).toEqual({ kind: "heading", level: 1, text: "Title" });
    expect(blocks[1]).toEqual({ kind: "paragraph", parts: ["Last updated: 29 November 2026. It goes on here."] });
    expect(blocks[3]).toMatchObject({ ordered: false, items: [["the first item, which goes on"], ["the second item"]] });
    expect(blocks[4]).toMatchObject({ ordered: true, items: [["first step"], ["second step"]] });
    expect(blocks[5]).toMatchObject({
      head: [["What"], ["Why"]],
      rows: [
        [["a name"], [{ kind: "code", text: "code" }]],
        [["another"], ["because"]],
      ],
    });
  });

  it("reads a line that starts a page again after a list", () => {
    expect(parseMarkdown("- one\n- two\n\nAfter the list.").map((block) => block.kind)).toEqual(["list", "paragraph"]);
  });
});

describe("the two pages the app shows", () => {
  for (const file of [TERMS, PRIVACY]) {
    const name = file.split(/[\\/]/).pop();

    it(`${name} is read from its first line to its last, and no mark is left over`, async () => {
      const blocks = parseMarkdown(await readFile(file, "utf8"));
      expect(blocks[0]).toMatchObject({ kind: "heading", level: 1 });
      expect(blocks.at(-1)?.kind).toBe("paragraph");
      for (const block of blocks) {
        if (block.kind === "heading") expect(block.text.trim()).not.toBe("");
        if (block.kind === "paragraph") expect(words(block.parts).join("").trim()).not.toBe("");
        if (block.kind === "list") expect(block.items.length).toBeGreaterThan(0);
      }
      for (const word of words(blocks.flatMap((block) => (block.kind === "paragraph" ? block.parts : [])))) {
        expect(word).not.toMatch(/[*`]/);
        expect(word).not.toContain("](");
      }
    });

    it(`${name} opens only links that exist, or that the app allows to open`, async () => {
      for (const href of links(parseMarkdown(await readFile(file, "utf8")))) {
        if (/^https:\/\//.test(href)) expect(ALLOWED_LINK_HOSTS).toContain(new URL(href).hostname);
        else expect(existsSync(fileURLToPath(new URL(`../${href}`, import.meta.url)))).toBe(true);
      }
    });

    it(`${name} has tables whose rows line up with their heads`, async () => {
      for (const table of tables(parseMarkdown(await readFile(file, "utf8")))) {
        expect(table.rows.length).toBeGreaterThan(0);
        for (const row of table.rows) expect(row).toHaveLength(table.head.length);
      }
    });
  }

  it("the Privacy Policy says what is read, what is kept and where it all goes, in three tables", async () => {
    const tablesOf = (blocks: Block[]): string[] => tables(blocks).map((table) => table.head.map((cell) => words(cell).join("")).join(" | "));
    expect(tablesOf(parseMarkdown(await readFile(PRIVACY, "utf8")))).toEqual(["What is read | Why", "What | What it holds", "From | What"]);
    expect(tables(parseMarkdown(await readFile(TERMS, "utf8")))).toHaveLength(0);
  });

  it("the dates written by hand in the app are the dates on the two pages", async () => {
    // When the date on a page changes, PAGES_VERSION has to be changed with it, or the app would
    // keep an old agreement for a page that is no longer the one that was agreed to.
    expect(`${dateOn(await readFile(TERMS, "utf8"))}/${dateOn(await readFile(PRIVACY, "utf8"))}`).toBe(PAGES_VERSION);
    expect(PAGES_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/);
  });

  it("both dates together fit in what the app saves", async () => {
    expect(CONTRACTS["app/acceptTerms"].safeParse({ version: PAGES_VERSION }).success).toBe(true);
    expect(CONTRACTS["app/acceptTerms"].safeParse({ version: "" }).success).toBe(false);
    expect(CONTRACTS["app/acceptTerms"].safeParse({}).success).toBe(false);
  });

  it("a page with no date is still told apart when it changes", () => {
    const undated = "# Nothing\n\nNo date here.";
    expect(dateOn(undated)).toBe(`undated-${undated.length}`);
    const misspelt = "Last updated: 29 Novembre 2026.";
    expect(dateOn(misspelt)).toBe(`undated-${misspelt.length}`);
    expect(dateOn("Last updated: 3 January 2027. More.")).toBe("2027-01-03");
  });
});
