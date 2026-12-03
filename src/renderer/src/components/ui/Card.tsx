import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

type CardProps = HTMLAttributes<HTMLElement>;

/** An outlined cell: a hairline around it and nothing else. No shadow, no soft fill.
 *
 * The header draws the line under itself. The first row under it draws none of its own, or the two
 * lie edge to edge and read as one thick line. */
export function Card({ children, className, ...props }: CardProps) {
  return (
    <section
      className={cn("rounded-lg border border-line bg-surface [&>header+*]:border-t-0 [&>header+ul>:first-child]:border-t-0", className)}
      {...props}
    >
      {children}
    </section>
  );
}

/** The title is a small monospace label in full strength, so it stands apart from the text under
 * it. The title and the actions share one row. A description, when there is one, is never on that
 * row: it is a sentence on a row of its own under it. It keeps 4 px from the row above and 8 px from
 * the line below, so it never comes near the first row of the card.
 * The user's rule of 30 November 2026: "the description can take full width but it never on the same
 * row with the title". On a row of its own, it runs as far as it needs, with one limit, settled on
 * 3 December 2026: it never runs beneath the action of its title. The user drew a bar about 100 px
 * before "Check the files" and wrote "the description never cross the bar i set in red for better
 * taste". The sentence ends 100 px before the action and takes a second line rather than come near
 * it, which the user chose over a shorter sentence. The same day the user found the space between
 * the title and the description too far and chose 4 px, where it was 8 px.
 * (In 0.3.9 and 0.3.10 the sentence was stopped 24 px short of an action; in 0.3.11 to 0.3.13 it
 * ran across the whole width, beneath the action.)
 * An action keeps 6 px between its outline and the lines around it: it is as far from the right
 * line of the card as from the top one. Text keeps 16 px, as everywhere in a card. */
export function CardHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    // Two columns when there is an action: the title and the description stand in the first, the
    // action in the second. The description then cannot run beneath the action.
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line py-1.5 pr-1.5 pl-4">
      <h2 className="micro col-start-1 row-start-1 flex min-h-7 items-center text-foreground">{title}</h2>
      {actions ? <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-2">{actions}</div> : null}
      {description ? (
        // 10 px here and 6 px on the header keep the description 16 px from the right line of the
        // card. With an action, it ends 88 px before the end of its column, 100 px before the action.
        <div className={cn("col-start-1 row-start-2 min-w-0 pb-0.5 text-[13px] leading-5 text-muted-foreground", actions ? "mr-[88px]" : "pr-2.5")}>
          {description}
        </div>
      ) : null}
    </header>
  );
}

/** The space under a header, with the same margins as the header.
 *
 * A body of paragraphs (`Paragraph`) keeps one distance: under the line or the row above it,
 * between its paragraphs, and above the bottom line of the card. The paragraphs are as far from
 * that line as from each other, so the first one never hangs under the header. The user's rule, in
 * their words of 2 December 2026: "adjust the red padding to align like the green highlight", with
 * the 4 px under the line of "Where it comes from" circled in red and its 12 px between the
 * paragraphs and under the last one in green. `py-3` with `space-y-3` is 12 px, `py-2` with
 * `space-y-2` is 8 px; the padding and the gap are always the same class. */
export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-4 py-3", className)}>{children}</div>;
}

/** A line with a muted label on the left and its value on the right. Text that is too long is cut
 * with an ellipsis. A control (`control`) is not: it stands at the right end of the line and keeps
 * 6 px between its outline and the lines around it, as far from the right line as from the one
 * above it. */
export function FactRow({
  label,
  children,
  mono = false,
  control = false,
}: {
  label: string;
  children: ReactNode;
  mono?: boolean;
  control?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-4 border-t border-line first:border-t-0", control ? "min-h-10 py-1 pr-1.5 pl-4" : "min-h-9 py-1.5 px-4")}>
      <span className="w-36 shrink-0 text-[13px] text-muted-foreground">{label}</span>
      {control ? (
        <span className="flex min-w-0 flex-1 justify-end">{children}</span>
      ) : (
        <span className={cn("min-w-0 flex-1 truncate text-[13px] leading-5", mono && "select-text font-mono text-xs")}>{children}</span>
      )}
    </div>
  );
}

/** A short block of text in the body of a card. Its lines are kept even, so the last one is never
 * a word or two on their own. */
export function Paragraph({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[13px] leading-5 text-muted-foreground", className)}>{children}</p>;
}

/** The title of a part of a page, with one sentence under it when one is needed. */
export function SectionTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div>
      <h2 className="text-[18px] font-medium leading-6 tracking-[-0.01em]">{title}</h2>
      {description ? <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p> : null}
    </div>
  );
}
