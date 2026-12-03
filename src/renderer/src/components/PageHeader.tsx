import type { ReactNode } from "react";

/** The title of a page, one sentence under it, and what can be done here: at its right, or
 * under it when there is a lot to be done on a page (`stacked`). */
export function PageHeader({ title, description, actions, stacked = false }: { title: string; description?: string; actions?: ReactNode; stacked?: boolean }) {
  return (
    <header className={stacked ? undefined : "flex flex-wrap items-end justify-between gap-x-6 gap-y-3"}>
      <div className="min-w-0">
        <h1 className="text-[18px] font-medium leading-6 tracking-[-0.01em]">{title}</h1>
        {description ? <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? (
        <div className={stacked ? "mt-4 flex flex-wrap items-center gap-2" : "flex shrink-0 flex-wrap items-center justify-end gap-2"}>{actions}</div>
      ) : null}
    </header>
  );
}
