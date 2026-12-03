import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { cn } from "@/lib/utils";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** The one filled button sits at the end of this row. */
  footer?: ReactNode;
  /** Set while the dialog must not be closed, during an install for example. */
  locked?: boolean;
  width?: "small" | "medium" | "large";
  children: ReactNode;
}

const WIDTH = { small: "max-w-[440px]", medium: "max-w-[540px]", large: "max-w-[660px]" };

/** A dialog: an outlined panel over a dimmed page. Its close button comes first, so Escape and
 * the scrim dismiss it, and the footer holds one filled button that commits.
 *
 * The title and the buttons stay where they are. Only the middle scrolls, when there is more
 * in it than fits, so the way forward is never pushed out of sight. */
export function Dialog({ open, onOpenChange, title, description, footer, locked = false, width = "medium", children }: DialogProps) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!locked) onOpenChange(next);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-scrim fixed inset-0 z-40 animate-fade-in" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[calc(100vw-48px)] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-high outline-none animate-pop-in",
            WIDTH[width],
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 px-5 pt-5">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-[18px] font-medium leading-6 tracking-[-0.01em]">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close" disabled={locked} className="-mr-1 -mt-1">
                <X />
              </Button>
            </DialogPrimitive.Close>
          </div>
          <div className={cn("mt-4 min-h-0 flex-1 overflow-y-auto px-5", footer ? undefined : "pb-5")}>{children}</div>
          {/* The buttons of the footer keep 16 px from the line above them and from the right side
              of the dialog, as they do from the line below. */}
          {footer ? <div className="mt-5 flex shrink-0 items-center justify-end gap-2 border-t border-line py-4 pl-5 pr-4">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
