import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** The icon of a game, read from the game's own program file. It names the game at a glance, the
 * way it does on the desktop.
 *
 * In a list every game keeps its place, icon or not, so the names line up. On a game's own page
 * the place is kept only when there is an icon. */
export function GameIcon({ gameId, className, keepPlace = true }: { gameId: string; className?: string; keepPlace?: boolean }) {
  const icon = useStore((state) => state.icons[gameId] ?? "");
  if (!icon && !keepPlace) return null;
  return (
    <span className={cn("flex size-6 shrink-0 items-center justify-center", className)} aria-hidden="true">
      {icon ? <img src={icon} alt="" draggable={false} decoding="async" className="size-6 rounded-[3px] object-contain" /> : null}
    </span>
  );
}
