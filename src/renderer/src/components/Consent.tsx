import { useState } from "react";
import { Mark } from "@/components/art/Mark";
import { Document } from "@/components/Document";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { describe } from "@/lib/api";
import { PAGES, TERMS_OF_SERVICE, type Page } from "@/lib/documents";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** The first screen there is, and the only one until the person has opened both pages and agreed.
 * Until then the app has read its own saved settings and nothing else: no game folder is looked
 * at, and nothing is downloaded. The screen comes again when the date on either page changes. */
export function Consent({ onAgree }: { onAgree: () => Promise<void> }) {
  const toast = useStore((state) => state.toast);
  const [open, setOpen] = useState<Page>(TERMS_OF_SERVICE);
  const [seen, setSeen] = useState<readonly Page[]>([TERMS_OF_SERVICE]);
  const [declined, setDeclined] = useState(false);
  const [saving, setSaving] = useState(false);
  const ready = PAGES.every((page) => seen.includes(page));

  const show = (page: Page): void => {
    setOpen(page);
    if (!seen.includes(page)) setSeen([...seen, page]);
  };

  const agree = async (): Promise<void> => {
    setSaving(true);
    try {
      await onAgree();
    } catch (error) {
      toast({ tone: "bad", title: "The agreement was not saved", message: describe(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="relative flex min-w-0 flex-1 flex-col">
      {/* The empty strip at the top is the title bar: it drags the window. */}
      <div className="drag h-11 shrink-0" />
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 overflow-y-auto">
          {/* The column is exactly as tall as the window, so the page below is the only part that
              scrolls and the buttons stay in view. On a window too short for that, the column is
              taller than the window and the whole of it scrolls instead. */}
          <div className="mx-auto flex h-full w-full max-w-[760px] flex-col px-8 pb-8 pt-5">
            <div className="flex items-center gap-2 text-[13px] font-medium tracking-[-0.01em]">
              <Mark className="size-[18px]" />
              DLSS Mate
            </div>
            <h1 className="mt-5 text-[18px] font-medium leading-6 tracking-[-0.01em]">Before you start</h1>
            <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
              DLSS Mate is used at your own risk. The two short pages below say what it does with your computer, and what it never
              does. You are asked to read them once, and again when they change.
            </p>
            <p className="mt-4 rounded-md bg-fill px-4 py-3 text-[13px] leading-5">
              DLSS Mate collects nothing about you, so there is nothing to sell and no one to sell it to. It promises just as little:
              the code is open, and every line is there for you to check before you trust it with your games.
            </p>

            <Card className="mt-5 flex min-h-[280px] flex-1 flex-col overflow-hidden">
              <div role="tablist" aria-label="Pages to read" className="flex items-center gap-1.5 border-b border-line py-1.5 pl-4 pr-1.5">
                {PAGES.map((page) => {
                  const active = page.key === open.key;
                  return (
                    <button
                      key={page.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => show(page)}
                      className={cn(
                        "micro flex h-7 items-center gap-2 rounded-md border px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        active ? "border-line-strong bg-fill-hover text-foreground" : "border-line text-muted-foreground hover:border-line-strong hover:text-foreground",
                      )}
                    >
                      {page.title}
                    </button>
                  );
                })}
              </div>
              {/* The key starts each page again from its first line. */}
              <div key={open.key} role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
                <Document page={open} title={false} />
              </div>
            </Card>

            <div className="mt-5 flex items-center justify-between gap-4">
              <Button variant="ghost" onClick={() => setDeclined(true)} disabled={saving}>
                I do not agree
              </Button>
              <div className="flex items-center gap-3">
                {!ready && !saving ? <span className="text-[13px] leading-5 text-muted-foreground">Have a look at both pages first.</span> : null}
                <Button variant="primary" onClick={() => void agree()} disabled={!ready || saving} busy={saving ? "Saving" : undefined}>
                  Agree and start
                </Button>
              </div>
            </div>
            {declined ? (
              <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
                Then DLSS Mate is not for you. It has not looked at your games, and it has changed nothing on this computer. Close
                this window to leave.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </main>
  );
}
