import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { FOLDER_MISSING_TEXT, NEEDS_PROGRAM_TEXT, type GameView } from "@shared/types";
import { installOrUpdate, updateEverything } from "@/lib/actions";
import { request } from "@/lib/api";
import { plural, tailOf } from "@/lib/format";
import { toneFor } from "@/lib/status";
import { loadIcons, pick, useBusyGame, useStore, useWorking } from "@/lib/store";
import { GameIcon } from "@/components/GameIcon";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusDot } from "@/components/ui/StatusDot";
import { PageHeader } from "@/components/PageHeader";
import { cn } from "@/lib/utils";

type Filter = "all" | "with" | "without" | "updates" | "problems";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "with", label: "With DLSS 5" },
  { id: "without", label: "Without DLSS 5" },
  { id: "updates", label: "Updates" },
  { id: "problems", label: "Problems" },
];

function inFilter(game: GameView, filter: Filter): boolean {
  switch (filter) {
    case "with":
      return game.status === "installed" || game.status === "verified" || game.status === "update" || game.status === "detected";
    case "without":
      return game.status === "not-installed";
    case "updates":
      return game.status === "update";
    case "problems":
      return game.status === "attention";
    default:
      return true;
  }
}

/** What the list says when a filter shows nothing. */
const NOTHING_HERE: Record<Filter, { title: string; message: string }> = {
  all: { title: "No games yet", message: "Look for the Steam games on this computer, or add a game by its folder." },
  with: { title: "No game has DLSS 5", message: "None of the games in the list has DLSS 5 yet." },
  without: { title: "Every game has DLSS 5", message: "There is no game left to add it to." },
  updates: { title: "Everything is up to date", message: "Every game has the current DLSS 5 and add-on files." },
  problems: { title: "No problems", message: "No game needs your help right now." },
};

/** What a careful person wants to know before the first click, where the first click is. Each is
 * short on purpose: a note has one line, always. The third wrapped to two beside two notes of one
 * line on 30 November 2026, and the user found it ugly. The whole warning, with the risk of a ban,
 * stands in the warning box of the welcome page. */
const QUIET_NOTES = [
  "DLSS Mate sends nothing anywhere.",
  "A copy of everything it replaces is kept.",
  "With anti-cheat, play offline only.",
];

const NO_GAMES: GameView[] = [];

/** One line above the list when there is something worth doing for all games at once. */
function Banner() {
  // The saved state is read as it is. An empty list made here would be a new one on every
  // render, and React gives up on a page that asks for a new value each time.
  const games = useStore((state) => state.snapshot?.games) ?? NO_GAMES;
  const dlssFile = useStore((state) => state.snapshot?.state.dlssFile ?? null);
  const newer = useStore((state) => state.newer);
  const ready = useStore((state) => state.ready);
  const problem = useStore((state) => state.problem);
  const busy = useStore((state) => state.busy);
  const navigate = useStore((state) => state.navigate);
  const run = useStore((state) => state.run);
  const working = useWorking();

  let content: { tone: "warn" | "bad" | "neutral"; title: string; message: string; action: ReactNode } | null = null;
  const updates = games.filter((game) => game.status === "update");
  if (newer) {
    content = {
      tone: "warn",
      title: `DLSS 5 ${newer.version ?? ""} was found in ${newer.gameName}.`,
      message: "It is newer than the one in use. Every game that has DLSS 5 can move to it now, and a copy of what is replaced is kept.",
      action: (
        <Button variant="primary" onClick={() => void updateEverything(newer.path)} busy={busy === "Updating everything" ? "Updating" : undefined} disabled={working}>
          Update everything
        </Button>
      ),
    };
  } else if (updates.length > 0) {
    content = {
      tone: "warn",
      title: updates.length === 1 ? `${updates[0]?.name ?? "One game"} can be updated.` : `${updates.length} games can be updated.`,
      message:
        updates.length === 1
          ? "DLSS Mate brings it the DLSS 5 and add-on files that are current, and keeps a copy of every file it replaces."
          : "DLSS Mate brings them the DLSS 5 and add-on files that are current, and keeps a copy of every file it replaces.",
      action: (
        <Button variant="primary" onClick={() => void updateEverything()} busy={busy === "Updating everything" ? "Updating" : undefined} disabled={working}>
          Update everything
        </Button>
      ),
    };
  } else if (problem) {
    content = {
      tone: "bad",
      title: "The files could not be downloaded.",
      message: problem,
      action: (
        <Button variant="primary" disabled={working} onClick={() => void run("Trying again", () => request("components/ensure"))}>
          Try again
        </Button>
      ),
    };
  } else if (ready && games.length > 0 && !dlssFile) {
    content = {
      tone: "neutral",
      title: "DLSS Mate needs the DLSS 5 file once.",
      message: "NVIDIA ships it inside games that support DLSS 5, and DLSS Mate does not include it. Choose it from a game you own.",
      action: (
        <Button variant="primary" onClick={() => navigate({ kind: "dlssFile" })}>
          Choose a file
        </Button>
      ),
    };
  }
  if (!content) return null;
  return (
    <div role="status" className="mb-3 flex items-start gap-3 rounded-lg border border-line bg-surface py-2.5 pl-4 pr-2.5">
      <StatusDot tone={content.tone} className="mt-[7px]" />
      {/* The text centres itself in the line; the action stays at the top, as far from the top line as
          from the right one, whether the text takes one line or two. */}
      <div className="min-w-0 flex-1 self-center">
        <span className="text-[13px] font-medium">{content.title}</span> <span className="text-[13px] text-muted-foreground">{content.message}</span>
      </div>
      {content.action}
    </div>
  );
}

export function GamesPage() {
  const snapshot = useStore((state) => state.snapshot);
  const run = useStore((state) => state.run);
  const toast = useStore((state) => state.toast);
  const working = useWorking();
  const busy = useStore((state) => state.busy);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const games = useMemo(() => snapshot?.games ?? [], [snapshot]);
  // Each icon is read from its game's program file once, and kept.
  useEffect(() => {
    if (snapshot) loadIcons(snapshot.games.map((game) => game.id));
  }, [snapshot]);
  const words = query.trim().toLowerCase();
  const shown = useMemo(
    () => games.filter((game) => inFilter(game, filter) && (words === "" || game.name.toLowerCase().includes(words))),
    [games, filter, words],
  );
  const counts = useMemo(() => {
    const result: Record<Filter, number> = { all: games.length, with: 0, without: 0, updates: 0, problems: 0 };
    for (const game of games) {
      for (const item of FILTERS) {
        if (item.id !== "all" && inFilter(game, item.id)) result[item.id] += 1;
      }
    }
    return result;
  }, [games]);

  const lookForGames = async (): Promise<void> => {
    const next = await run("Looking for games", () => request("library/scan"));
    if (!next) return;
    toast(
      next.games.length > 0
        ? { tone: "ok", title: "Games found", message: `DLSS Mate found ${plural(next.games.length, "game")} in your Steam libraries.` }
        : { tone: "warn", title: "No games found", message: "Steam is not installed or lists no games. Add a game by its folder instead." },
    );
  };

  const addFromFolder = async (): Promise<void> => {
    const folder = await pick("folder");
    if (!folder) return;
    const next = await run("Adding", () => request("library/addManual", { installDir: folder }));
    if (!next) return;
    const added = next.games.find((game) => game.source === "manual" && game.installDir.toLowerCase() === folder.toLowerCase());
    toast(
      added
        ? {
            tone: added.status === "attention" ? "warn" : "ok",
            title: "Game added",
            message: added.status === "attention" ? `${added.name} is in the list. Choose its program next.` : `${added.name} is in the list now.`,
          }
        : { tone: "neutral", title: "Already in the list", message: "That folder is already in the list." },
    );
  };

  const nothing = words !== "" ? { title: "No game matches", message: "No game in the list is called like that. Try another name." } : NOTHING_HERE[filter];

  return (
    <div>
      <PageHeader
        title="Games"
        description="One click puts DLSS 5 in a game, and one click takes it out again. A game that needs a decision asks first."
        actions={
          <>
            <label className="relative">
              <span className="sr-only">Search games</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search"
                className="h-7 w-48 rounded-md border border-line bg-transparent pl-3 pr-8 text-[13px] text-foreground outline-none transition-colors placeholder:text-faint focus-visible:border-line-strong focus-visible:ring-2 focus-visible:ring-ring/40"
              />
              {query !== "" ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-[16px] leading-none text-muted-foreground outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span aria-hidden="true">×</span>
                </button>
              ) : null}
            </label>
            <Button onClick={addFromFolder} disabled={working}>
              Add game
            </Button>
          </>
        }
      />

      <div role="tablist" aria-label="Filter games" className="mt-4 flex flex-wrap items-center gap-1.5">
        {FILTERS.map((item) => {
          const active = item.id === filter;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(item.id)}
              className={cn(
                "micro flex h-7 items-center gap-2 rounded-md border px-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                active ? "border-line-strong bg-fill-hover text-foreground" : "border-line text-muted-foreground hover:border-line-strong hover:text-foreground",
              )}
            >
              {item.label}
              <span className={cn("tabular-nums", active ? "text-muted-foreground" : "text-faint")}>{counts[item.id]}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        <Banner />
        {snapshot === null ? <GamesSkeleton /> : null}
        {snapshot !== null && games.length === 0 ? (
          <EmptyState
            title="No games yet"
            message="Look for the Steam games on this computer, or add a game by its folder."
            actions={
              <>
                <Button variant="primary" onClick={lookForGames} busy={busy === "Looking for games" ? "Looking" : undefined} disabled={working}>
                  Look for games
                </Button>
                <Button onClick={addFromFolder} disabled={working}>
                  Choose a folder
                </Button>
              </>
            }
          />
        ) : null}
        {snapshot !== null && games.length > 0 && shown.length === 0 ? <EmptyState title={nothing.title} message={nothing.message} /> : null}
        {shown.length > 0 ? (
          <ul className="@container overflow-hidden rounded-lg border border-line bg-surface">
            {shown.map((game) => (
              <GameRow key={game.id} game={game} />
            ))}
          </ul>
        ) : null}
        {games.length > 0 ? (
          // The notes stand in three columns only where each has room for its whole line: the widest
          // needs 233 px, so 760 px gives every column 242 px. Below that they are stacked, one line
          // each, centred. In three columns at every width, one note wrapped while the others did not.
          <div className="@container mt-3">
            <p className="grid grid-cols-1 gap-y-0.5 text-center text-[13px] leading-5 text-muted-foreground @min-[760px]:grid-cols-3 @min-[760px]:gap-x-4">
              {QUIET_NOTES.map((note) => (
                <span key={note} className="whitespace-nowrap">
                  {note}
                </span>
              ))}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function GamesSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Loading games">
      {[46, 34, 52, 28, 40].map((width, index) => (
        <div key={index} className="flex h-11 items-center gap-3 border-t border-line pl-4 pr-2 first:border-t-0">
          <Skeleton className="h-3.5" style={{ width: `${width * 4}%` }} />
          <Skeleton className="ml-auto h-7 w-[104px] rounded-md" />
        </div>
      ))}
    </div>
  );
}

function GameRow({ game }: { game: GameView }) {
  const navigate = useStore((state) => state.navigate);
  const openDialog = useStore((state) => state.openDialog);
  const working = useWorking();
  const busy = useBusyGame(game.id);

  const needsProgram = game.status === "attention" && game.statusText === NEEDS_PROGRAM_TEXT;
  const folderMissing = game.statusText === FOLDER_MISSING_TEXT;
  const showDetails = game.status === "installed" || game.status === "verified" || folderMissing || (game.status === "attention" && !needsProgram);
  const where = game.exeDir || game.installDir;

  return (
    <li className="flex h-11 items-center gap-2 border-t border-line pl-4 pr-2 transition-colors first:border-t-0 hover:bg-fill/50">
      <button
        type="button"
        onClick={() => navigate({ kind: "game", gameId: game.id })}
        title={game.outdated.length > 0 ? game.outdated.join(", ") : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 self-stretch text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
      >
        <GameIcon gameId={game.id} />
        <span className="min-w-0 flex-1 truncate text-[13px]">{game.name}</span>
        {/* The path gives way first. Below 784 px the list has no room for it next to the name and the
            state, and the name was squeezed out of the row altogether (seen at the smallest window). */}
        <span className="hidden min-w-0 max-w-[208px] shrink-0 truncate font-mono text-xs text-faint @min-[784px]:block" title={where}>
          {tailOf(where)}
        </span>
        <span className="ml-2 flex w-[212px] shrink-0 items-center gap-2 text-[13px] leading-5 text-muted-foreground">
          <StatusDot tone={toneFor(game.status)} />
          <span className="truncate">{game.statusText}</span>
        </span>
      </button>
      <span className="flex w-[104px] shrink-0 justify-end">
        {game.status === "update" ? (
          <Button className="w-full" busy={busy ?? undefined} onClick={() => void installOrUpdate(game.id)}>
            Update
          </Button>
        ) : null}
        {game.status === "detected" ? (
          <Button className="w-full" busy={busy === "Installing" ? "Taking over" : (busy ?? undefined)} onClick={() => void installOrUpdate(game.id)}>
            Take over
          </Button>
        ) : null}
        {game.status === "not-installed" ? (
          <Button className="w-full" busy={busy ?? undefined} onClick={() => void installOrUpdate(game.id)}>
            Install
          </Button>
        ) : null}
        {needsProgram ? (
          <Button className="w-full" disabled={working} onClick={() => openDialog({ kind: "exe", gameId: game.id })}>
            Choose
          </Button>
        ) : null}
        {showDetails ? (
          <Button className="w-full" onClick={() => navigate({ kind: "game", gameId: game.id })}>
            Details
          </Button>
        ) : null}
      </span>
    </li>
  );
}
