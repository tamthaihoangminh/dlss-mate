import { useMemo } from "react";
import { OutgoingLink } from "@/components/ui/OutgoingLink";
import { addressOf, type Page } from "@/lib/documents";
import { parseMarkdown, type Block, type Inline } from "@/lib/markdown";
import { cn } from "@/lib/utils";

/** One line of a page, with its bold, its names, its code and its links. */
function Line({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((part, index) => {
        if (typeof part === "string") return part;
        if (part.kind === "bold") return <strong key={index} className="font-medium text-foreground">{part.text}</strong>;
        if (part.kind === "name") return <span key={index} className="text-foreground">{part.text}</span>;
        if (part.kind === "code") return <code key={index} className="rounded-sm bg-fill px-1 py-0.5 font-mono text-xs text-foreground">{part.text}</code>;
        return (
          <OutgoingLink key={index} href={addressOf(part.href)}>
            {part.text}
          </OutgoingLink>
        );
      })}
    </>
  );
}

function Table({ head, rows }: { head: Inline[][]; rows: Inline[][][] }) {
  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-line">
      <table className="w-full border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            {head.map((cell, column) => (
              <th key={column} scope="col" className={cn("micro border-b border-line px-3 py-2.5 font-normal text-foreground", column === 0 && "w-2/5")}>
                <Line parts={cell} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, line) => (
            <tr key={line}>
              {row.map((cell, column) => (
                <td
                  key={column}
                  className={cn(
                    "border-b border-line px-3 py-2.5 align-top text-[13px] leading-5",
                    column === 0 ? "text-foreground" : "text-muted-foreground",
                    line === rows.length - 1 && "border-b-0",
                  )}
                >
                  <Line parts={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function one(block: Block) {
  switch (block.kind) {
    case "heading":
      if (block.level === 1) return <h1 className="mt-4 text-[18px] font-medium leading-6 tracking-[-0.01em] text-foreground">{block.text}</h1>;
      if (block.level === 2) return <h2 className="mt-4 text-[15px] font-medium leading-6 text-foreground">{block.text}</h2>;
      return <h3 className="mt-3 text-[13px] font-medium leading-5 text-foreground">{block.text}</h3>;
    case "paragraph":
      return (
        <p>
          <Line parts={block.parts} />
        </p>
      );
    case "list":
      return block.ordered ? (
        <ol className="mt-1 list-decimal space-y-1.5 pl-5 marker:text-muted-foreground marker:tabular-nums">
          {block.items.map((item, index) => (
            <li key={index}>
              <Line parts={item} />
            </li>
          ))}
        </ol>
      ) : (
        <ul className="mt-1 list-disc space-y-1.5 pl-5 marker:text-faint">
          {block.items.map((item, index) => (
            <li key={index}>
              <Line parts={item} />
            </li>
          ))}
        </ul>
      );
    case "table":
      return <Table head={block.head} rows={block.rows} />;
  }
}

/** One of the two pages of the app, as text: read from its file in the repository, so it is the
 * page that is on GitHub. The title of the page is left out where one is already standing above
 * it. Its sentences are muted, its headings and what they name are in full strength, and a link
 * leaves the app. */
export function Document({ page, title = true }: { page: Page; title?: boolean }) {
  const blocks = useMemo(() => parseMarkdown(page.text), [page.text]);
  return (
    <div className="space-y-2 text-[13px] leading-5 text-muted-foreground [&>*:first-child]:mt-0">
      {blocks.map((block, index) => {
        if (block.kind === "heading" && block.level === 1 && !title) return null;
        return <div key={index}>{one(block)}</div>;
      })}
    </div>
  );
}
