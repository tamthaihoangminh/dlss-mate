import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useStore, type Route } from "@/lib/store";

const BACK =
  "-ml-2 mb-3 inline-flex h-7 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50";

/** The way back to the page above, named after it. */
export function BackLink({ to, children }: { to: Route; children: ReactNode }) {
  const navigate = useStore((state) => state.navigate);
  return (
    <button type="button" onClick={() => navigate(to)} className={BACK}>
      <ArrowLeft className="size-4" />
      {children}
    </button>
  );
}
