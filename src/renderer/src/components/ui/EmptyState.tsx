import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  message: string;
  actions?: ReactNode;
}

/** What a page shows when there is nothing in it yet: a title that says what is missing, a
 * sentence, and the way forward when there is one. Words alone: nothing here needs a picture. */
export function EmptyState({ title, message, actions }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-line bg-surface px-6 py-10 text-center">
      <h2 className="text-[13px] font-medium leading-5">{title}</h2>
      <p className="mt-1 max-w-sm text-[13px] leading-5 text-muted-foreground">{message}</p>
      {actions ? <div className="mt-5 flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
