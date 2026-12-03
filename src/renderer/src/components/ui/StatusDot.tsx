import type { ReactNode } from "react";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

const TONE = {
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  neutral: "bg-neutral-dot",
  off: "bg-faint",
} as const;

/** A small plain dot. It is the only form a status takes in a list, and it does not glow. */
export function StatusDot({ tone, className }: { tone: Tone; className?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-[7px] shrink-0 rounded-full", TONE[tone], className)} />;
}

type TagTone = "neutral" | "accent" | "ok";

const TAG = {
  neutral: "border-line bg-fill text-muted-foreground",
  accent: "border-accent bg-accent text-accent-foreground",
  ok: "border-transparent bg-ok-tint text-ok",
} as const;

/** A few words in a small rectangle: the name of a thing, or a state that is worth a glance.
 * It is set in the small monospace capitals. */
export function Tag({ tone = "neutral", children, className }: { tone?: TagTone; children: string; className?: string }) {
  return <span className={cn("micro inline-flex h-6 shrink-0 items-center gap-1.5 rounded-sm border px-2", TAG[tone], className)}>{children}</span>;
}

/** A state as a few words in a tinted pill with its dot, as on the first-start page. */
export function StatusPill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-2 rounded-full border px-2.5 text-[13px] leading-4",
        tone === "ok" ? "border-ok/20 bg-ok-tint text-ok" : "border-line bg-fill text-muted-foreground",
        className,
      )}
    >
      <StatusDot tone={tone} />
      {children}
    </span>
  );
}
