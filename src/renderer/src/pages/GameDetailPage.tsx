import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  FOLDER_MISSING_TEXT,
  NEEDS_PROGRAM_TEXT,
  type FileCheck,
  type HistoryEntry,
  type HookMode,
  type Installation,
  type InstalledFile,
  type VerifyReport,
} from "@shared/types";
import { installOrUpdate, restorePrevious, verifyGame } from "@/lib/actions";
import { request } from "@/lib/api";
import { cardLine } from "@/lib/card";
import { formatDate, formatBytes, plural, tailOf } from "@/lib/format";
import { componentLabel, hookLabel, toneFor, type Tone } from "@/lib/status";
import { useBusyGame, useStore, useWorking } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { BackLink } from "@/components/ui/BackLink";
import { Card, CardBody, CardHeader, FactRow } from "@/components/ui/Card";
import { GameIcon } from "@/components/GameIcon";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusDot } from "@/components/ui/StatusDot";

const SETTINGS_FILE = "ReShade.ini";

const CHECK_TEXT: Record<FileCheck["status"], string> = { ok: "OK", changed: "Changed", missing: "Missing" };
const CHECK_TONE: Record<FileCheck["status"], Tone> = { ok: "ok", changed: "warn", missing: "bad" };

/** What to do once the game is running, in the order it comes. */
function inGameSteps(hookMode: HookMode): string[] {
  return [
    "Start the game. If it warns once about a new file, dxgi.dll, that is ReShade: choose OK.",
    ...(hookMode === "upscaled"
      ? ["In the game's graphics menu, keep upscaling or anti-aliasing set to DLSS. Without it, DLSS 5 waits and nothing changes."]
      : []),
    "Press the Home key to open the add-on panel. If nothing opens, press Home again.",
    `DLSS 5 is on already. Leave Hook Method as it is (${hookLabel(hookMode)}).`,
    "To see what it does, set Hook Method to Off for a moment, then put it back.",
    "Keep Use Exposure Value off. With it on, the image turns into noise.",
  ];
}

const PART_ORDER = ["dlss", "reshade", "addon", "streamline", "settings"];

/** The strongest state of a group of files: what is wrong wins. */
function worstOf(tones: Tone[]): Tone {
  if (tones.includes("bad")) return "bad";
  if (tones.includes("warn")) return "warn";
  if (tones.includes("off")) return "off";
  return tones[0] ?? "off";
}

/** The files DLSS Mate placed, grouped by the part they belong to. A part with one file is one
 * line. A part with several, such as NVIDIA Streamline, is one line that opens to show them,
 * and opens by itself when something in it is not right. */
function FileGroups({ files, installation, report }: { files: InstalledFile[]; installation: Installation; report: VerifyReport | null }) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const groups = PART_ORDER.map((component) => ({
    component,
    rows: files
      .filter((file) => file.component === component)
      .map((file) => ({ file, state: fileState(file, installation, report) })),
  })).filter((group) => group.rows.length > 0);

  return (
    <ul>
      {groups.map((group) => {
        const tone = worstOf(group.rows.map((row) => row.state.tone));
        const key = group.component;
        const only = group.rows[0];
        if (group.rows.length === 1 && only) {
          const { file, state } = only;
          const isDlss = file.component === "dlss";
          return (
            <li key={key} className="flex min-h-10 items-center gap-3 border-t border-line px-4 py-2">
              <StatusDot tone={tone} />
              <span className={`min-w-0 flex-1 truncate font-mono text-xs leading-5 ${isDlss ? "text-foreground" : "text-foreground/85"}`} title={file.name}>
                {file.name}
              </span>
              <span className={`w-32 shrink-0 truncate text-[13px] ${isDlss ? "text-ok" : "text-muted-foreground"}`}>{componentLabel(file.component)}</span>
              <span className="w-16 shrink-0 text-right text-[13px] tabular-nums text-muted-foreground">{formatBytes(file.bytes)}</span>
              <span className="w-24 shrink-0 text-right text-[13px] text-muted-foreground">{state.text}</span>
            </li>
          );
        }
        const expanded = toggled[key] ?? (tone === "warn" || tone === "bad" || tone === "off");
        const bytes = group.rows.reduce((sum, row) => sum + row.file.bytes, 0);
        const notOk = group.rows.filter((row) => row.state.text !== "OK").length;
        return (
          <li key={key} className="border-t border-line">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setToggled((state) => ({ ...state, [key]: !expanded }))}
              className="flex h-10 w-full items-center gap-2.5 pl-5 pr-4 text-left outline-none transition-colors hover:bg-fill/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
            >
              <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-90")} />
              <StatusDot tone={tone} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{componentLabel(key)}</span>
              <span className="shrink-0 text-[13px] text-muted-foreground">
                {plural(group.rows.length, "file")}, {formatBytes(bytes)}, {notOk === 0 ? "all OK" : `${notOk} to look at`}
              </span>
            </button>
            {expanded ? (
              <ul className="pb-1">
                {group.rows.map(({ file, state }) => (
                  <li key={file.name} className="flex h-9 items-center gap-3 pl-[52px] pr-4">
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-foreground/85" title={file.name}>
                      {file.name}
                    </span>
                    <span className="w-16 shrink-0 text-right text-[13px] tabular-nums text-muted-foreground">{formatBytes(file.bytes)}</span>
                    <span className="flex w-24 shrink-0 items-center justify-end gap-2 text-[13px] text-muted-foreground">
                      <StatusDot tone={state.tone} />
                      {state.text}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** What to do when the game looks as if DLSS 5 were not there, for each way that can show. */
function ifNothingHappens(hookMode: HookMode, card: ReturnType<typeof cardLine>): { tone: Tone; text: string }[] {
  return [
    ...(card ? [{ tone: card.tone, text: card.text }] : []),
    {
      tone: "neutral",
      text: "The panel does not open: close the game and start it again. If it still stays shut, the files may be next to a starter program instead of the game itself. Remove, choose the game's own program, then Install again.",
    },
    {
      tone: "neutral",
      text:
        hookMode === "upscaled"
          ? "The panel opens, but the picture stays the same: in the panel, Hook Method must not be Off. In the game's graphics menu, DLSS must be on."
          : "The panel opens, but the picture stays the same: in the panel, Hook Method must not be Off.",
    },
    { tone: "neutral", text: "Still nothing? Remove puts the game back to how it was. Nothing of DLSS Mate stays in the game folder." },
  ];
}

/** The steps as short rows, one line each, the way a checklist reads at a glance. Under them, closed,
 * is what to do when nothing happens: it is for the person left alone, and in the way of nobody else. */
function InGameSteps({ hookMode }: { hookMode: HookMode }) {
  const [open, setOpen] = useState(false);
  const card = useStore((state) => state.card);
  const help = ifNothingHappens(hookMode, cardLine(card));
  return (
    <ul>
      {inGameSteps(hookMode).map((step) => (
        <li key={step} className="flex min-h-10 items-center gap-3 border-t border-line px-4 py-2 text-[13px] leading-5 first:border-t-0">
          <StatusDot tone="neutral" />
          <span className="min-w-0 flex-1">{step}</span>
        </li>
      ))}
      <li className="border-t border-line">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex h-10 w-full items-center gap-2.5 pl-5 pr-4 text-left text-[13px] text-muted-foreground outline-none transition-colors hover:bg-fill/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <ChevronRight className={cn("size-4 shrink-0 transition-transform duration-150", open && "rotate-90")} />
          If nothing happens in the game
        </button>
        {open ? (
          <ul className="pb-2">
            {help.map(({ tone, text }) => (
              <li key={text} className="flex items-start gap-3 py-1.5 pl-[52px] pr-4 text-[13px] leading-5 text-muted-foreground">
                <StatusDot tone={tone} className="mt-[7px]" />
                <span className="min-w-0 flex-1">{text}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </li>
    </ul>
  );
}

interface FileState {
  tone: Tone;
  text: string;
}

/** Whether one file is still as DLSS Mate placed it. A file is checked as it is placed, and
 * by "Check files" after that. The settings file is the user's to change. */
function fileState(file: InstalledFile, installation: Installation, report: VerifyReport | null): FileState {
  if (file.kind === "settings") return { tone: "neutral", text: "Yours to edit" };
  const check = report?.files.find((item) => item.name === file.name);
  if (check) return { tone: CHECK_TONE[check.status], text: CHECK_TEXT[check.status] };
  return installation.lastVerifyOk ? { tone: "ok", text: "OK" } : { tone: "off", text: "Not checked yet" };
}

/** What one change DLSS Mate made to this folder was, in a few words. */
function describeChange(entry: HistoryEntry): { what: string; detail: string } {
  const changed = entry.changes.filter((change) => change.name !== SETTINGS_FILE);
  const settings = entry.changes.some((change) => change.name === SETTINGS_FILE);
  if (entry.takeover) {
    return {
      what: "DLSS Mate took over",
      detail:
        entry.updated > 0
          ? `${plural(entry.updated, "file")} brought up to date, with copies kept`
          : "DLSS 5 was already there. Nothing in the folder was changed",
    };
  }
  if (entry.action === "install") {
    const added = changed.filter((change) => change.from === null).length;
    const replaced = changed.filter((change) => change.from !== null).length;
    return {
      what: "DLSS 5 installed",
      detail: [
        `${plural(added, "file")} added`,
        replaced > 0 ? `${plural(replaced, "file")} replaced, with copies kept` : "",
        settings ? "and a settings file created" : "",
      ]
        .filter(Boolean)
        .join(", "),
    };
  }
  return {
    what: entry.dlssVersion ? `Moved to DLSS 5 ${entry.dlssVersion}` : "Brought up to date",
    detail: entry.changes.length > 0 ? `${plural(entry.changes.length, "file")} replaced, with copies kept` : "Nothing in the folder was changed",
  };
}

export function GameDetailPage({ gameId }: { gameId: string }) {
  const snapshot = useStore((state) => state.snapshot);
  const navigate = useStore((state) => state.navigate);
  const openDialog = useStore((state) => state.openDialog);
  const working = useWorking();
  const busy = useBusyGame(gameId);
  const report = useStore((state) => state.verify[gameId] ?? null);

  const game = snapshot?.games.find((item) => item.id === gameId);
  const installation = snapshot?.state.installations[gameId] ?? null;

  if (!snapshot || !game) {
    return (
      <div>
        <BackLink to={{ kind: "games" }}>Games</BackLink>
        <EmptyState
          title="Game not found"
          message="This game is not in the list anymore. Look for games again."
          actions={
            <Button variant="primary" onClick={() => navigate({ kind: "games" })}>
              Back to games
            </Button>
          }
        />
      </div>
    );
  }

  const name = game.name;
  const folder = game.exeDir || game.installDir;
  const folderMissing = game.statusText === FOLDER_MISSING_TEXT;
  const needsProgram = game.statusText === NEEDS_PROGRAM_TEXT;
  const canStart = game.status === "not-installed" || game.status === "detected" || game.status === "update";
  const verb = game.status === "update" ? "Update" : game.status === "detected" ? "Take over" : "Install";
  const workingWord = busy === "Installing" ? (verb === "Take over" ? "Taking over" : verb === "Update" ? "Updating" : "Installing") : busy;
  const history = installation?.history ?? [];
  const latest = history.at(-1) ?? null;
  const canRestore = history.length > 1;
  const takenOver = history[0]?.takeover === true;
  const dlssVersion =
    [...history].reverse().find((entry) => entry.dlssVersion)?.dlssVersion ??
    (snapshot.state.dlssFile && installation?.files.some((file) => file.name === "nvngx_dlssnr.dll" && file.sha256 === snapshot.state.dlssFile?.sha256)
      ? snapshot.state.dlssFile.version
      : null);
  // The DLSS 5 file is the one that matters, so it comes first.
  const files = [...(installation?.files ?? [])].sort((a, b) => Number(b.component === "dlss") - Number(a.component === "dlss"));

  const openFolder = async (): Promise<void> => {
    await useStore.getState().run("Opening", () => request("library/openFolder", { path: folder }));
  };

  return (
    <div>
      <BackLink to={{ kind: "games" }}>Games</BackLink>

      {/* The title keeps its room. When the row is too narrow for it next to the buttons, the buttons
          go to a second row at the right, and do not cut the title (seen at the smallest window). */}
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-[20rem] max-w-full flex-1">
          <div className="flex items-center gap-2.5">
            <GameIcon gameId={gameId} keepPlace={false} />
            <h1 className="truncate text-[18px] font-medium leading-6 tracking-[-0.01em]" title={name}>
              {name}
            </h1>
            <StatusDot tone={toneFor(game.status)} />
            <span className="shrink-0 text-[13px] text-muted-foreground">{game.statusText}</span>
          </div>
          <p className="select-text mt-1 truncate font-mono text-[12px] leading-[18px] text-faint" title={folder}>
            {tailOf(folder)}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Button onClick={openFolder} disabled={folderMissing || working}>
            Open folder
          </Button>
          {needsProgram ? (
            <Button variant="primary" onClick={() => openDialog({ kind: "exe", gameId })} disabled={working}>
              Choose program
            </Button>
          ) : null}
          {canStart ? (
            <Button variant="primary" onClick={() => void installOrUpdate(gameId)} busy={workingWord ?? undefined}>
              {verb}
            </Button>
          ) : null}
          {installation && !folderMissing ? (
            <>
              {canRestore ? (
                <Button onClick={() => void restorePrevious(gameId)} busy={workingWord ?? undefined} title="Put this game back to how it was before the last change">
                      Restore previous
                </Button>
              ) : null}
              <Button variant="danger-text" onClick={() => openDialog({ kind: "remove", gameId })} disabled={working}>
                Remove
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <div className="mt-4 space-y-3">
        {installation || game.status === "detected" ? (
          <Card>
            <CardHeader title="In the game" description="What to do once the game is running, in the order it comes." />
            <InGameSteps hookMode={installation?.hookMode ?? (game.hasDlss ? "upscaled" : "present")} />
          </Card>
        ) : null}

        {!installation && !folderMissing && !needsProgram ? (
          <Card>
            <CardHeader title={`What ${verb} does`} />
            <CardBody>
              <ul className="space-y-2">
                {game.status === "not-installed" ? (
                  <>
                    <Line>DLSS Mate puts ReShade, NVIDIA Streamline, the RenoDX add-on and the DLSS 5 file next to {game.exeName}.</Line>
                    <Line>
                      {game.hasDlss
                        ? "This game has DLSS of its own, which lets DLSS 5 see how everything in the picture moves."
                        : "This game has no DLSS of its own, so DLSS 5 redraws the finished picture. That is a newer and less tested way for it to work."}
                    </Line>
                    <Line>A copy is kept of anything that was in the way. Remove puts it back.</Line>
                  </>
                ) : (
                  <>
                    <Line>DLSS 5 is already in this game, put there by someone else.</Line>
                    {game.outdated.length === 0 ? (
                      <Line>Every file is already the one DLSS Mate would put there. {verb} changes nothing in the folder.</Line>
                    ) : (
                      <>
                        <Line>
                          {plural(game.outdated.length, "file")} older or different, and {game.outdated.length === 1 ? "it is" : "each one is"} replaced with a
                          copy kept:
                        </Line>
                        {game.outdated.map((file) => (
                          <li key={file} className="truncate pl-5 font-mono text-[13px] leading-5 text-muted-foreground">
                            {file}
                          </li>
                        ))}
                      </>
                    )}
                    <Line>From then on DLSS Mate keeps DLSS 5 up to date here, and can take it out again with Remove.</Line>
                    <Line>DLSS Mate only takes out what it looks after. Until then there is no Remove, and the DLSS 5 that is in the game stays as it is.</Line>
                  </>
                )}
              </ul>
            </CardBody>
          </Card>
        ) : null}

        {installation ? (
          <Card>
            <CardHeader
              title="Files in the game folder"
              description={
                report
                  ? `Checked ${formatDate(report.checkedAt)}.`
                  : installation.lastVerifiedAt
                    ? takenOver
                      ? `Checked when DLSS Mate took over, ${formatDate(installation.lastVerifiedAt)}.`
                      : `Each one was checked as it was placed, ${formatDate(installation.lastVerifiedAt)}.`
                    : "Not checked yet."
              }
              actions={
                <Button onClick={() => void verifyGame(gameId)} busy={busy === "Checking" ? "Checking" : undefined} disabled={working || folderMissing}>
                  Check files
                </Button>
              }
            />
            <FileGroups files={files} installation={installation} report={report} />
          </Card>
        ) : null}

        {history.length > 0 ? (
          <Card>
            <CardHeader
              title="Changes"
              description={
                canRestore && latest
                  ? `Restore previous puts ${name} back to how it was before ${formatDate(latest.at)}.`
                  : takenOver
                    ? "DLSS Mate can stop looking after this game without touching its DLSS 5."
                    : undefined
              }
              actions={
                takenOver ? (
                  <Button onClick={() => openDialog({ kind: "release", gameId })} disabled={working}>
                    Stop looking after it
                  </Button>
                ) : undefined
              }
            />
            <ul>
              {[...history].reverse().map((entry) => {
                const change = describeChange(entry);
                return (
                  <li key={entry.id} className="flex min-h-10 items-center gap-3 border-t border-line px-4 py-2">
                    <StatusDot tone="neutral" />
                    <span className="shrink-0 text-[13px]">{change.what}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{change.detail}</span>
                    <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{formatDate(entry.at)}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardHeader
            title="Details"
            actions={
              <>
                {game.source === "manual" && !installation ? (
                  <Button variant="ghost" onClick={() => openDialog({ kind: "forgetGame", gameId })} disabled={working}>
                    Take off the list
                  </Button>
                ) : null}
                {/* The program can be changed only while nothing is in the folder: the files went in next to it. */}
                {!installation && !folderMissing && !needsProgram ? (
                  <Button onClick={() => openDialog({ kind: "exe", gameId })} disabled={working}>
                    Change program
                  </Button>
                ) : null}
              </>
            }
          />
          <FactRow label="Found through">{game.source === "steam" ? "Steam" : "A folder you added"}</FactRow>
          {installation ? <FactRow label="Managed since">{formatDate(installation.installedAt)}</FactRow> : null}
          {installation ? <FactRow label="DLSS 5 version">{dlssVersion ?? "Not known"}</FactRow> : null}
          {installation ? <FactRow label="Hook Method">{hookLabel(installation.hookMode)}</FactRow> : null}
          <FactRow label="Game program" mono>
            <span className="select-text">{game.exeDir ? `${game.exeDir}\\${game.exeName}` : "Not chosen"}</span>
          </FactRow>
          {installation ? (
            <FactRow label="Versions">
              {Object.entries(installation.componentVersions)
                .map(([key, version]) => `${componentLabel(key)} ${version}`)
                .join(", ")}
            </FactRow>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

function Line({ children }: { children: ReactNode }) {
  return <li className="text-[13px] leading-6 text-muted-foreground">{children}</li>;
}
