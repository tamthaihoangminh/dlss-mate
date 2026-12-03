import { useEffect, useRef, useState } from "react";
import { Shimmer } from "@/components/ui/Shimmer";
import { StatusDot } from "@/components/ui/StatusDot";

export type Piece = "dlss" | "reshade" | "addon" | "streamline";
export type PieceState = "ready" | "waiting" | "missing";

interface PiecesTableProps {
  /** What state each piece is in right now, when that is known. */
  states?: Partial<Record<Piece, PieceState>>;
}

/** The four pieces that go into a game, each with the file DLSS Mate places, what it is for,
 * where it comes from, and how it is checked. */
const PIECES: { id: Piece; name: string; file: string; purpose: string; source: string; check: string }[] = [
  { id: "dlss", name: "DLSS 5 file", file: "nvngx_dlssnr.dll", purpose: "DLSS 5 itself", source: "from a game you own", check: "Windows confirmed NVIDIA" },
  { id: "reshade", name: "ReShade", file: "dxgi.dll", purpose: "The panel the Home key opens", source: "from reshade.me", check: "fingerprint matches" },
  {
    id: "addon",
    name: "RenoDX add-on",
    file: "renodx-dlss.addon64",
    purpose: "Connects the panel to DLSS 5",
    source: "from the RenoDX community",
    check: "fingerprint matches",
  },
  {
    id: "streamline",
    name: "NVIDIA Streamline",
    file: "sl.common.dll and 10 more",
    purpose: "NVIDIA's helper files",
    source: "from NVIDIA",
    check: "Windows confirmed NVIDIA",
  },
];

const ROW =
  "grid grid-cols-[minmax(0,1fr)_176px] items-center gap-x-4 border-b border-line px-4 py-2.5 last:border-b-0 sm:grid-cols-[248px_minmax(0,1fr)_196px] sm:gap-x-6";

/** What goes into a game, as the thing itself: a game's folder with the four pieces in it, and
 * what DLSS Mate knows about each. The ticks draw themselves, one after the other, when the
 * table comes into view: that is the checking, in one movement. */
export function PiecesTable({ states = {} }: PiecesTableProps) {
  const table = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const element = table.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const stateOf = (id: Piece): PieceState => states[id] ?? "ready";
  const all = PIECES.map((piece) => stateOf(piece.id));
  const missing = all.includes("missing");
  const waiting = all.includes("waiting");

  return (
    <div ref={table} className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex h-10 items-center justify-between gap-4 border-b border-line px-4">
        <span className="micro truncate text-foreground">Your game's folder</span>
        <span className="micro flex shrink-0 items-center gap-2 text-muted-foreground">
          {waiting ? <Shimmer>checking</Shimmer> : <StatusDot tone={missing ? "warn" : "ok"} />}
          {waiting ? null : missing ? "a piece is still needed" : "all checked"}
        </span>
      </div>

      <ul>
        {PIECES.map((piece, index) => {
          const state = stateOf(piece.id);
          return (
            <li key={piece.id} className={ROW}>
              <span className="min-w-0">
                <span className="block truncate text-[13px] leading-5">{piece.name}</span>
                <span className="block truncate font-mono text-xs leading-[18px] text-muted-foreground" title={piece.file}>
                  {piece.file}
                </span>
              </span>
              <span className="min-w-0 max-sm:hidden">
                <span className="block truncate text-[13px] leading-5 text-muted-foreground">{piece.purpose}</span>
                <span className="block truncate text-[13px] leading-[18px] text-faint">{piece.source}</span>
              </span>
              <span className="flex items-center justify-end gap-2 text-[13px] leading-[18px] text-muted-foreground max-sm:col-span-2 max-sm:justify-start">
                {state === "ready" ? (
                  <>
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 text-ok" aria-hidden="true">
                      <path
                        d="M3.5 8.5l3 3 6-7"
                        style={{
                          strokeDasharray: 16,
                          strokeDashoffset: seen ? 0 : 16,
                          transition: `stroke-dashoffset 520ms cubic-bezier(0.2, 0.8, 0.2, 1) ${seen ? index * 170 : 0}ms`,
                        }}
                      />
                    </svg>
                    {piece.check}
                  </>
                ) : state === "waiting" ? (
                  <Shimmer>checking</Shimmer>
                ) : (
                  <>
                    <StatusDot tone="warn" />
                    still needed
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-line bg-fill/40 px-4 py-2 text-[13px] leading-5">
        <span className="font-mono">ReShade.ini</span>
        <span className="text-muted-foreground">created by DLSS Mate, with the settings that switch DLSS 5 on</span>
      </div>
    </div>
  );
}
