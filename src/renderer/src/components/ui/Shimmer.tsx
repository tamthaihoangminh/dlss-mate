import { cn } from "@/lib/utils";

/** Text for a moment of waiting: "Installing". Never a spinner. */
export function Shimmer({ children, className }: { children: string; className?: string }) {
  return <span className={cn("text-shimmer", className)}>{children}</span>;
}
