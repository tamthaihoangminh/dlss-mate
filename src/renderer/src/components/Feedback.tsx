import { X } from "lucide-react";
import { Button } from "./ui/Button";
import { Shimmer } from "./ui/Shimmer";
import { StatusDot } from "./ui/StatusDot";
import { useStore } from "@/lib/store";

/** Messages that rise in at the bottom right of the window, in the corner where they are expected
 * and where they cover no title and no text, and leave on their own. The newest is the lowest,
 * nearest the corner. */
export function Toasts() {
  const toasts = useStore((state) => state.toasts);
  const dismissToast = useStore((state) => state.dismissToast);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(380px,calc(100vw-32px))] flex-col-reverse gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line-strong bg-surface-high p-3 pr-2 animate-rise-in"
        >
          <StatusDot tone={toast.tone} className="mt-[6px]" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium leading-5">{toast.title}</div>
            <div className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{toast.message}</div>
          </div>
          {toast.action ? (
            <Button
              className="shrink-0"
              onClick={() => {
                dismissToast(toast.id);
                toast.action?.run();
              }}
            >
              {toast.action.label}
            </Button>
          ) : null}
          {/* As far from the top of the message as from its right side: 8 px each. */}
          <Button variant="ghost" size="icon" aria-label="Dismiss" onClick={() => dismissToast(toast.id)} className="-mt-1 text-muted-foreground">
            <X />
          </Button>
        </div>
      ))}
    </div>
  );
}

/** A thin bar that fills while a file downloads or is copied. */
export function ProgressBar({ current, total }: { current: number; total: number }) {
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round((current / total) * 100))) : 100;
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-[3px] w-full overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** What each running action is, in a sentence. The word a button shows is the key. */
const BUSY_TEXT: Record<string, string> = {
  Installing: "Putting the files in place",
  "Updating everything": "Updating every game",
  Removing: "Taking DLSS 5 out",
  Restoring: "Putting the previous files back",
  Checking: "Checking the files",
  "Looking for games": "Looking for games",
  Adding: "Adding the game",
  Searching: "Looking through the games",
  "Looking for a newer version": "Looking for a newer DLSS 5 file",
  Opening: "Opening the folder",
  Saving: "Saving",
  "Trying again": "Trying again",
  Stopping: "Stopping",
};

const PILL =
  "no-drag pointer-events-none fixed left-1/2 top-2 z-[65] flex w-[520px] -translate-x-1/2 items-center overflow-hidden rounded-md border border-line-strong bg-surface-high";

/** One line at the top of the window while something long is under way, and a note while a
 * Windows window for choosing a folder or a file is open.
 *
 * A download or a copy shows how far it is. Anything else only says what is happening, in
 * text that shimmers. It waits a moment before it appears, so a quick action shows nothing. */
export function ProgressPill() {
  const progress = useStore((state) => state.progress);
  const busy = useStore((state) => state.busy);
  const picking = useStore((state) => state.picking);
  // A take-over puts nothing in place: it only looks at the files that are already there.
  const takingOver = useStore(
    (state) => state.busy === "Installing" && state.snapshot?.games.find((game) => game.id === state.busyGameId)?.status === "detected",
  );

  if (picking) {
    return (
      <div role="status" className={`${PILL} animate-fade-in`}>
        <span className="truncate px-3 py-1.5 text-[13px] leading-5">
          {picking === "folder"
            ? "A folder window is open. Choose the game's folder there, or cancel to come back."
            : "A file window is open. Choose the file there, or cancel to come back."}
        </span>
      </div>
    );
  }

  const downloading = progress?.kind === "download";
  const copying = progress?.kind === "install";
  const percent = downloading && progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : null;
  const text = progress
    ? downloading
      ? `Downloading ${progress.label}`
      : copying
        ? `Copying ${progress.label} ${Math.min(progress.current, progress.total)} of ${progress.total}`
        : progress.kind === "scan"
          ? `Looking through ${progress.label}`
          : `Checking ${progress.label}`
    : busy
      ? (takingOver ? "Checking the files that are already there" : (BUSY_TEXT[busy] ?? busy))
      : null;
  if (text === null) return null;

  return (
    <div role="status" className={`${PILL} animate-fade-in-delayed`}>
      <span className="min-w-0 flex-1 truncate px-3 py-1.5 text-[13px] leading-5">{downloading || copying ? text : <Shimmer>{text}</Shimmer>}</span>
      {downloading || copying ? (
        <span className="flex w-20 shrink-0 items-center gap-2 pr-3">
          <ProgressBar current={progress?.current ?? 0} total={progress?.total ?? 0} />
          {percent !== null ? <span className="w-8 text-right text-[13px] tabular-nums text-muted-foreground">{percent}%</span> : null}
        </span>
      ) : null}
    </div>
  );
}
