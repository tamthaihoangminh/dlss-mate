import type { ReactNode } from "react";
import { describe, request } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** How a link inside a sentence looks, whether it leaves the app or opens a page of the app. */
export const LINK =
  "rounded-sm text-foreground underline decoration-line-strong underline-offset-2 outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50";

/** A link inside a sentence, which leaves the app: it opens in the browser. When that fails, it
 * says so, like anything else.
 *
 * It is an ordinary link and not a button, so that it runs with the sentence: a comma or a full
 * stop after it stays on the same line. */
export function OutgoingLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      title="Opens in your browser"
      onClick={(event) => {
        // The page never goes anywhere: the browser opens the address instead.
        event.preventDefault();
        request("app/openExternal", { url: href }).catch((error: unknown) => {
          useStore.getState().toast({ tone: "bad", title: "The page did not open", message: describe(error) });
        });
      }}
      className={cn(LINK, className)}
    >
      {children}
    </a>
  );
}
