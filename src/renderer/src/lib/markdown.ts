/** Reads the two pages the app shows before it is used: the Terms of Service and the Privacy
 * Policy. It understands what those pages are written in, and nothing else: headings, paragraphs,
 * lists with bullets or numbers, tables, and inside a line bold, a name in single asterisks, code
 * and links. A reader that does little cannot do much wrong. */

export type Inline =
  | string
  | { kind: "bold"; text: string }
  /** A word between single asterisks, which names something on the screen: *Remove*. */
  | { kind: "name"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type Block =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; parts: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] };

const HEADING = /^(#{1,3}) (.+)$/;
const BULLET = /^\s*- (.+)$/;
const NUMBER = /^\s*\d+\. (.+)$/;
const ROW = /^\s*\|(.+)\|\s*$/;
const DIVIDER = /^\s*\|[\s:|-]+\|\s*$/;
const INLINE = /\*\*(.+?)\*\*|(?<![*\w])\*(?!\s)([^*]+?)(?<!\s)\*(?!\*)|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|<(https:\/\/[^>\s]+)>/g;

/** One line of text, into its parts. */
export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    const at = match.index ?? 0;
    const [whole, bold, name, code, label, href, bare] = match;
    if (at > end) parts.push(text.slice(end, at));
    if (bold !== undefined) parts.push({ kind: "bold", text: bold });
    else if (name !== undefined) parts.push({ kind: "name", text: name });
    else if (code !== undefined) parts.push({ kind: "code", text: code });
    else if (href !== undefined) parts.push({ kind: "link", text: label ?? href, href });
    else if (bare !== undefined) parts.push({ kind: "link", text: bare, href: bare });
    else parts.push(whole);
    end = at + whole.length;
  }
  if (end < text.length) parts.push(text.slice(end));
  return parts;
}

/** A line of text with nothing left of its marks, for a title. */
export function plainText(text: string): string {
  return parseInline(text)
    .map((part) => (typeof part === "string" ? part : part.text))
    .join("");
}

const cells = (row: string): Inline[][] => row.split("|").map((cell) => parseInline(cell.trim()));

/** A whole page, into its blocks. */
export function parseMarkdown(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[][] } | null = null;

  const closeParagraph = (): void => {
    if (paragraph.length === 0) return;
    blocks.push({ kind: "paragraph", parts: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  const closeList = (): void => {
    if (!list) return;
    blocks.push({ kind: "list", ordered: list.ordered, items: list.items.map((item) => parseInline(item.join(" "))) });
    list = null;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      closeParagraph();
      closeList();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      closeParagraph();
      closeList();
      const level = (heading[1]?.length ?? 1) as 1 | 2 | 3;
      blocks.push({ kind: "heading", level, text: plainText(heading[2] ?? "") });
      continue;
    }
    // A table starts with a row of names and a line that divides them from the rows under them.
    const row = ROW.exec(line)?.[1];
    if (row !== undefined && lines[index + 1] !== undefined && DIVIDER.test(lines[index + 1] ?? "")) {
      closeParagraph();
      closeList();
      const head = cells(row);
      const rows: Inline[][][] = [];
      for (index += 2; index < lines.length && ROW.test(lines[index] ?? ""); index += 1) rows.push(cells(ROW.exec(lines[index] ?? "")?.[1] ?? ""));
      index -= 1;
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    const item = BULLET.exec(line)?.[1] ?? NUMBER.exec(line)?.[1];
    if (item !== undefined) {
      closeParagraph();
      const ordered = NUMBER.test(line);
      if (!list || list.ordered !== ordered) {
        closeList();
        list = { ordered, items: [] };
      }
      list.items.push([item]);
      continue;
    }
    // A line that starts further in is the rest of the item before it.
    if (list && /^\s/.test(line)) {
      list.items.at(-1)?.push(line.trim());
      continue;
    }
    paragraph.push(line.trim());
  }
  closeParagraph();
  closeList();
  return blocks;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The date a page was last updated, read from its line under the title: "Last updated: 29 November
 * 2026." gives "2026-11-29". A page with no such line is told apart by its length instead, so that
 * it is shown again when it changes. */
export function dateOn(text: string): string {
  const found = /^Last updated: (\d{1,2}) ([A-Za-z]+) (\d{4})/m.exec(text);
  const month = found ? MONTHS.indexOf(found[2] ?? "") + 1 : 0;
  if (!found || month === 0) return `undated-${text.length}`;
  return `${found[3]}-${String(month).padStart(2, "0")}-${String(found[1]).padStart(2, "0")}`;
}
