import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Check, ChevronRight } from "lucide-react";
import type { CheckStatus, InstallPlan, PlannedFile } from "@shared/types";
import { changed } from "@/lib/actions";
import { describe, request } from "@/lib/api";
import { formatBytes, plural } from "@/lib/format";
import { pick, refresh, useStore, useWorking } from "@/lib/store";
import { ProgressBar } from "./Feedback";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Skeleton } from "./ui/Skeleton";
import { StatusDot } from "./ui/StatusDot";
import type { Tone } from "@/lib/status";
import { Switch } from "./ui/Switch";

/** Shows the one dialog that is open, if any. */
export function DialogHost() {
  const dialog = useStore((state) => state.dialog);
  if (!dialog) return null;
  switch (dialog.kind) {
    case "install":
      return <InstallDialog key={dialog.gameId} gameId={dialog.gameId} plan={dialog.plan} />;
    case "remove":
      return <RemoveDialog key={dialog.gameId} gameId={dialog.gameId} />;
    case "release":
      return <ReleaseDialog key={dialog.gameId} gameId={dialog.gameId} />;
    case "exe":
      return <ExeDialog key={dialog.gameId} gameId={dialog.gameId} />;
    case "forgetGame":
      return <ForgetGameDialog key={dialog.gameId} gameId={dialog.gameId} />;
    case "forgetDlssFile":
      return <ForgetDlssFileDialog />;
    default:
      return null;
  }
}

function useGameName(gameId: string): string {
  return useStore((state) => state.snapshot?.games.find((item) => item.id === gameId)?.name) ?? "This game";
}

function useDialogActions() {
  const closeDialog = useStore((state) => state.closeDialog);
  const run = useStore((state) => state.run);
  const toast = useStore((state) => state.toast);
  return { closeDialog, run, toast };
}

const CHECK_TONE: Record<CheckStatus, Tone> = { ok: "ok", warning: "warn", blocked: "bad" };

/** One line with a dot, as a loose list without lines between the rows. What is fine is
 * muted; what needs a decision is not, so the eye goes straight to it. */
function Point({ status, children, className }: { status?: CheckStatus; children: ReactNode; className?: string }) {
  return (
    <li
      className={cn(
        "flex items-start gap-3 rounded-md px-3 py-1.5",
        status === "warning" && "bg-warn/10",
        status === "blocked" && "bg-bad/10",
        status === "ok" && "text-muted-foreground",
        className,
      )}
    >
      <StatusDot tone={status ? CHECK_TONE[status] : "neutral"} className="mt-[7px]" />
      <span className="min-w-0 flex-1 text-[13px] leading-6 break-words">{children}</span>
    </li>
  );
}

function DownloadNote({ downloads }: { downloads: { label: string; bytes: number }[] }) {
  const total = downloads.reduce((sum, item) => sum + item.bytes, 0);
  return (
    <div className="mt-4 rounded-md bg-fill px-4 py-3">
      <div className="text-[13px] leading-6">First, DLSS Mate downloads {formatBytes(total)} from the makers of the files, and checks every file.</div>
      <ul className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
        {downloads.map((item) => (
          <li key={item.label}>
            {item.label}, {formatBytes(item.bytes)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Says how many files go into the folder, and shows which when asked. */
function FileSummary({ files, settingsCreated }: { files: PlannedFile[]; settingsCreated: boolean }) {
  const [open, setOpen] = useState(false);
  const copying = files.filter((file) => file.action === "write").length;
  const summary =
    copying === files.length
      ? `${plural(files.length, "file")} go into the folder${settingsCreated ? ", and a settings file is created" : ""}.`
      : copying === 0
        ? "Every file is already in place."
        : `${copying} of ${files.length} files go into the folder. The others are already in place.`;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide the files" : "Show the files"}
        </Button>
        <span className="text-[13px] leading-5 text-muted-foreground">{summary}</span>
      </div>
      {open ? (
        <ul className="mt-3 grid max-h-56 grid-cols-2 gap-x-6 gap-y-1.5 overflow-y-auto rounded-md bg-fill px-4 py-3 font-mono text-[13px] leading-5 text-muted-foreground">
          {files.map((file) => (
            <li key={file.name} className="truncate" title={file.name}>
              {file.name}
              {file.action === "keep" ? " (already there)" : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const BUSY_WORD = { Install: "Installing", Update: "Updating", "Take over": "Taking over" } as const;

/** Opens only when a game needs a decision. Everything else installs with one click.
 * The plan has already been worked out, so the list is there at once. */
function InstallDialog({ gameId, plan }: { gameId: string; plan: InstallPlan }) {
  const name = useGameName(gameId);
  const status = useStore((state) => state.snapshot?.games.find((item) => item.id === gameId)?.status);
  const { closeDialog, run, toast } = useDialogActions();
  const navigate = useStore((state) => state.navigate);
  const busy = useStore((state) => state.busy);
  const working = useWorking();
  const progress = useStore((state) => state.progress);
  const [acknowledged, setAcknowledged] = useState(false);
  const [showPassed, setShowPassed] = useState(false);

  const verb = status === "update" ? "Update" : status === "detected" ? "Take over" : "Install";
  const locked = busy === "Installing";
  const needsFile = plan.checks.some((check) => check.id === "dlss-file" && check.status === "blocked");
  const canInstall = !plan.blocked && (!plan.needsAntiCheatAck || acknowledged);
  const downloading = progress?.kind === "download";
  const copying = progress?.kind === "install";
  const settingsCreated = plan.checks.some((check) => check.id === "settings" && /created|used again/.test(check.message));
  // What needs a decision stands in view. The checks that passed are one line, and open on request.
  const where = plan.checks.find((check) => check.id === "folder" && check.status === "ok");
  const needs = plan.checks.filter((check) => check.status !== "ok");
  const passed = plan.checks.filter((check) => check.status === "ok" && check.id !== "folder");

  const install = async (): Promise<void> => {
    const result = await run("Installing", () => request("game/apply", { gameId, confirm: true, acknowledgeAntiCheat: acknowledged }), undefined, gameId);
    if (!result || result.kind !== "done") return;
    closeDialog();
    await changed(result.report, gameId);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title={`${verb} DLSS 5`}
      description={`DLSS Mate looked at ${name}. Something on this list is for you to decide, so nothing changes until you choose ${verb}.`}
      locked={locked}
      width="large"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              closeDialog();
              toast({ key: gameId, tone: "neutral", title: "Cancelled", message: `Nothing was changed in ${name}.` });
            }}
            disabled={locked}
          >
            Cancel
          </Button>
          {needsFile ? (
            <Button
              variant="primary"
              onClick={() => {
                closeDialog();
                navigate({ kind: "dlssFile" });
              }}
            >
              Add the DLSS 5 file
            </Button>
          ) : (
            <Button variant="primary" onClick={install} disabled={!canInstall || working} busy={locked ? BUSY_WORD[verb] : undefined}>
              {verb}
            </Button>
          )}
        </>
      }
    >
      <ul>
        {needs.map((check) => (
          <Point key={check.id} status={check.status}>
            {check.message}
          </Point>
        ))}
        {where ? <Point className="mt-1">{where.message}</Point> : null}
      </ul>
      {passed.length > 0 ? (
        <>
          <Button
            variant="ghost"
            aria-expanded={showPassed}
            onClick={() => setShowPassed(!showPassed)}
            className="-ml-3 mt-2 gap-1"
          >
            <ChevronRight className={cn("size-4 transition-transform duration-150", showPassed && "rotate-90")} />
            {showPassed ? `Hide the ${passed.length} checks that passed` : `Show the ${passed.length} checks that passed`}
          </Button>
          {showPassed ? (
            <ul>
              {passed.map((check) => (
                <Point key={check.id} status="ok">
                  {check.message}
                </Point>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {plan.downloads.length > 0 ? <DownloadNote downloads={plan.downloads} /> : null}
      {plan.needsAntiCheatAck ? (
        // The whole line turns the switch, so the hand shows over all of it.
        <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-md bg-fill px-4 py-3">
          <Switch checked={acknowledged} onCheckedChange={setAcknowledged} ariaLabel="Use DLSS 5 offline only" />
          <span className="text-[13px] leading-5">I will use DLSS 5 in this game offline only.</span>
        </label>
      ) : null}
      <FileSummary files={plan.files} settingsCreated={settingsCreated} />
      <p className="mt-4 text-[13px] leading-5 text-muted-foreground">
        DLSS Mate sends nothing anywhere. It only puts files into the game folder, and keeps copies in its own folder.
      </p>
      {downloading || copying ? (
        <div className="mt-4">
          <div className="mb-2 text-[13px] text-muted-foreground">{downloading ? `Downloading ${progress?.label}` : `Copying ${progress?.label}`}</div>
          <ProgressBar current={progress?.current ?? 0} total={progress?.total ?? 0} />
        </div>
      ) : null}
    </Dialog>
  );
}

/** Asks before DLSS 5 comes out of a game.
 *
 * For a game that had DLSS 5 before DLSS Mate took over, Remove takes out that copy too. So
 * the dialog says so, and offers to only stop looking after the game instead. */
function RemoveDialog({ gameId }: { gameId: string }) {
  const name = useGameName(gameId);
  const installation = useStore((state) => state.snapshot?.state.installations[gameId]);
  const { closeDialog, run, toast } = useDialogActions();
  const working = useWorking();
  const busy = useStore((state) => state.busy);

  const files = installation?.files ?? [];
  const count = files.filter((file) => file.kind !== "settings").length;
  const takenOver = installation?.history[0]?.takeover === true;

  /** Leaves DLSS 5 in the game, and only stops being responsible for it. */
  const stopLookingAfter = async (): Promise<void> => {
    const result = await run("Stopping", () => request("game/release", { gameId }), undefined, gameId);
    if (!result) return;
    closeDialog();
    toast({ key: gameId, tone: "ok", title: "DLSS Mate stopped looking after this game", message: `${name} keeps its DLSS 5, and nothing in its folder changed.` });
    await refresh();
  };

  const remove = async (): Promise<void> => {
    const report = await run("Removing", () => request("game/remove", { gameId }), undefined, gameId);
    if (!report) return;
    closeDialog();
    useStore.setState((state) => {
      const verify = { ...state.verify };
      delete verify[gameId];
      return { verify };
    });
    const left = report.keptChanged.length;
    const putBack =
      report.restored.length > 0 ? ` ${plural(report.restored.length, "file")} that ${report.restored.length === 1 ? "was" : "were"} there before DLSS Mate ${report.restored.length === 1 ? "is" : "are"} back.` : "";
    toast(
      left > 0
        ? {
            tone: "warn",
            key: gameId,
            title: "Removed, with files left alone",
            message: `DLSS Mate removed ${plural(report.removed.length, "file")} from ${name} and left ${left === 1 ? "one file" : `${left} files`} in place, because ${left === 1 ? "it changed" : "they changed"} since the install.`,
          }
        : takenOver
          ? {
              tone: "ok",
              key: gameId,
              title: "Removed",
              message: `DLSS Mate removed ${plural(report.removed.length, "file")} from ${name}, including the DLSS 5 files that were there before it took over. DLSS Mate's settings for this game are kept for the next install.`,
            }
          : {
              tone: "ok",
              key: gameId,
              title: "Removed",
              message: `DLSS Mate removed ${plural(report.removed.length, "file")} from ${name}.${putBack} The folder is as it was before DLSS Mate came, apart from DLSS Mate's settings for this game, which are kept for the next install.`,
            },
    );
    await refresh();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title="Remove DLSS 5 from this game?"
      description={takenOver ? "DLSS 5 was already in this game when DLSS Mate took over." : `${name} goes back to how it was before DLSS Mate came.`}
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog} disabled={working}>
            Cancel
          </Button>
          {takenOver ? (
            <Button onClick={stopLookingAfter} disabled={working}>
              Stop looking after it
            </Button>
          ) : null}
          <Button variant="danger" onClick={remove} disabled={count === 0 || working} busy={busy === "Removing" ? "Removing" : undefined}>
            Remove
          </Button>
        </>
      }
    >
      <ul>
        {takenOver ? (
          <>
            <Point status="warning">Remove takes the whole DLSS 5 setup out of the game, including the files that were there before DLSS Mate took over.</Point>
            <Point>To keep DLSS 5 and only stop DLSS Mate from looking after this game, choose Stop looking after it. Nothing in the folder changes then.</Point>
          </>
        ) : (
          <>
            <Point>DLSS Mate takes out the {plural(count, "file")} it put into the game folder, and its settings file.</Point>
            <Point>Anything that was in the way back then is put back.</Point>
          </>
        )}
        <Point>The settings you chose are remembered, so the next install starts where you left off.</Point>
        <Point>{takenOver ? "A file that changed since DLSS Mate took over stays where it is." : "A file that changed since the install stays where it is."}</Point>
      </ul>
    </Dialog>
  );
}

/** For a game that had DLSS 5 before DLSS Mate came: leave everything as it is, and only
 * stop being responsible for it. */
function ReleaseDialog({ gameId }: { gameId: string }) {
  const name = useGameName(gameId);
  const { closeDialog, run, toast } = useDialogActions();
  const working = useWorking();

  const release = async (): Promise<void> => {
    const result = await run("Stopping", () => request("game/release", { gameId }), undefined, gameId);
    if (!result) return;
    closeDialog();
    toast({ key: gameId, tone: "ok", title: "DLSS Mate stopped looking after this game", message: `${name} keeps its DLSS 5, and nothing in its folder changed.` });
    await refresh();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title="Stop looking after this game?"
      description={`${name} keeps its DLSS 5. DLSS Mate only stops being responsible for it.`}
      width="small"
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog} disabled={working}>
            Cancel
          </Button>
          <Button variant="primary" onClick={release} disabled={working}>
            Stop looking after it
          </Button>
        </>
      }
    >
      <ul>
        <Point>Nothing in the game folder changes.</Point>
        <Point>DLSS Mate no longer updates or removes DLSS 5 here. It can take the game over again at any time.</Point>
      </ul>
    </Dialog>
  );
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function parentFolder(path: string): string {
  const parts = path.split(/[\\/]/);
  parts.pop();
  return parts.join("\\");
}

function ExeDialog({ gameId }: { gameId: string }) {
  const name = useGameName(gameId);
  const { closeDialog, run, toast } = useDialogActions();
  const busy = useStore((state) => state.busy);
  const working = useWorking();
  const [candidates, setCandidates] = useState<string[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    request("game/detect", { gameId }).then(
      (result) => {
        if (!active) return;
        setCandidates(result.exeCandidates);
        setChosen(result.exeCandidates[0] ?? null);
      },
      (error: unknown) => {
        if (active) setProblem(describe(error));
      },
    );
    return () => {
      active = false;
    };
  }, [gameId]);

  const browse = async (): Promise<void> => {
    const path = await pick("file");
    if (!path) return;
    setCandidates((list) => (list?.includes(path) ? list : [path, ...(list ?? [])]));
    setChosen(path);
  };

  const save = async (): Promise<void> => {
    if (!chosen) return;
    const result = await run("Saving", () => request("game/setExe", { gameId, exePath: chosen }));
    if (!result) return;
    closeDialog();
    toast({ key: gameId, tone: "ok", title: "Saved", message: `DLSS Mate now works with the folder that holds ${fileName(chosen)}, for ${name}.` });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title="Choose the game's program"
      description={`DLSS Mate puts its files next to the program that really is ${name}, not next to its launcher.`}
      footer={
        <>
          <Button variant="ghost" onClick={browse} disabled={working}>
            Browse
          </Button>
          <Button variant="primary" onClick={save} disabled={chosen === null || working} busy={busy === "Saving" ? "Saving" : undefined}>
            Save
          </Button>
        </>
      }
    >
      {candidates === null && problem === null ? (
        <div className="space-y-2" aria-label="Looking for programs">
          <Skeleton className="h-[52px] w-full" />
          <Skeleton className="h-[52px] w-11/12" />
          <Skeleton className="h-[52px] w-4/5" />
        </div>
      ) : null}
      {problem !== null ? (
        <ul>
          <Point status="blocked">{problem}</Point>
        </ul>
      ) : null}
      {candidates !== null && candidates.length === 0 ? (
        <p className="text-[13px] leading-6 text-muted-foreground">No program was found in the game folder. Choose the game's program with Browse.</p>
      ) : null}
      {candidates !== null && candidates.length > 0 ? (
        <ul className="max-h-64 overflow-y-auto rounded-md border border-line p-0.5">
          {candidates.map((path) => (
            <li key={path}>
              <button
                type="button"
                onClick={() => setChosen(path)}
                aria-pressed={path === chosen}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left outline-none transition-colors hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring/50 aria-pressed:bg-fill-hover"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] leading-5">{fileName(path)}</span>
                  <span className="block truncate font-mono text-[12px] leading-[18px] text-muted-foreground">{parentFolder(path)}</span>
                </span>
                <Check className={`size-4 shrink-0 ${path === chosen ? "text-foreground" : "text-transparent"}`} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}

function ForgetGameDialog({ gameId }: { gameId: string }) {
  const name = useGameName(gameId);
  const { closeDialog, run, toast } = useDialogActions();
  const working = useWorking();
  const forget = async (): Promise<void> => {
    const result = await run("Removing", () => request("library/forgetGame", { gameId }));
    if (!result) return;
    closeDialog();
    useStore.getState().navigate({ kind: "games" });
    toast({ key: gameId, tone: "ok", title: "Taken off the list", message: `DLSS Mate no longer lists ${name}. Nothing in the game folder changed.` });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title="Take this game off the list?"
      description={`${name} disappears from the list. Nothing in its folder changes.`}
      width="small"
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog} disabled={working}>
            Cancel
          </Button>
          <Button variant="primary" onClick={forget} disabled={working}>
            Take off the list
          </Button>
        </>
      }
    >
      <ul>
        <Point>To add the game again later, choose Add game and pick its folder.</Point>
      </ul>
    </Dialog>
  );
}

function ForgetDlssFileDialog() {
  const { closeDialog, run, toast } = useDialogActions();
  const working = useWorking();
  const forget = async (): Promise<void> => {
    const result = await run("Removing", () => request("dlssFile/clear"));
    if (!result) return;
    closeDialog();
    toast({ key: "dlssFile", tone: "ok", title: "DLSS 5 file forgotten", message: "The copy DLSS Mate made of it is deleted. The next install asks for a file again." });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title="Forget the DLSS 5 file?"
      description="The copy DLSS Mate made of the file is deleted, and the next install asks for a file again."
      width="small"
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog} disabled={working}>
            Cancel
          </Button>
          <Button variant="danger" onClick={forget} disabled={working}>
            Forget this file
          </Button>
        </>
      }
    >
      <ul>
        <Point>Games that already have DLSS 5 keep their files and keep working.</Point>
      </ul>
    </Dialog>
  );
}
