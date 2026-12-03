import type { ChangeReport, VerifyReport } from "@shared/types";
import { request } from "./api";
import { plural } from "./format";
import { EVERY_GAME, refresh, useStore } from "./store";

function gameName(gameId: string): string {
  return useStore.getState().snapshot?.games.find((game) => game.id === gameId)?.name ?? "This game";
}

/** Installs DLSS 5 in a game, takes one over, or brings one up to date, with one click.
 *
 * If anything needs a decision first, the dialog opens instead and nothing is changed. */
export async function installOrUpdate(gameId: string): Promise<void> {
  const store = useStore.getState();
  const result = await store.run(
    "Installing",
    () => request("game/apply", { gameId, confirm: false, acknowledgeAntiCheat: false }),
    undefined,
    gameId,
  );
  if (!result) return;
  if (result.kind === "confirm") {
    store.openDialog({ kind: "install", gameId, plan: result.plan });
    return;
  }
  await changed(result.report, gameId);
}

/** Says what a change did. After an update, the message offers to undo it. */
export async function changed(report: ChangeReport, gameId: string): Promise<void> {
  const store = useStore.getState();
  const name = gameName(gameId);
  if (report.action === "install") {
    store.toast({
      key: gameId,
      tone: "ok",
      title: report.takeover ? "DLSS Mate took over" : "DLSS 5 installed",
      message: report.takeover
        ? report.replaced.length > 0
          ? `${name} keeps its DLSS 5. DLSS Mate brought ${plural(report.replaced.length, "file")} up to date, and now keeps DLSS 5 up to date there.`
          : `${name} keeps its DLSS 5, and nothing in its folder changed. DLSS Mate now keeps DLSS 5 up to date there.`
        : report.replaced.length > 0
          ? `DLSS 5 is in ${name}. Every file was checked as it was placed, and a copy of the ${plural(report.replaced.length, "file")} it replaced is kept.`
          : `DLSS 5 is in ${name}, and every file was checked as it was placed. Start the game and press the Home key.`,
    });
  } else {
    store.toast({
      key: EVERY_GAME,
      tone: "ok",
      title: "Updated",
      message: report.dlssVersion ? `DLSS 5 ${report.dlssVersion} and the current files are in ${name}.` : `${name} now has the current files.`,
      action: { label: "Undo", run: () => void restorePrevious(gameId) },
    });
  }
  await refresh();
}

/** Compares every file DLSS Mate placed in a game with what it placed there. */
export async function verifyGame(gameId: string): Promise<void> {
  const name = gameName(gameId);
  const result = await useStore.getState().run("Checking", () => request("game/verify", { gameId }), undefined, gameId);
  if (!result) return;
  const report: VerifyReport = result;
  useStore.setState((state) => ({ verify: { ...state.verify, [gameId]: report } }));
  const changedFiles = report.files.filter((file) => file.status !== "ok").length;
  useStore.getState().toast(
    report.ok
      ? { key: gameId, tone: "ok", title: "All files unchanged", message: `Every file DLSS Mate put into ${name} is still exactly the same.` }
      : {
          key: gameId,
          tone: "bad",
          title: "Files changed",
          message: `${plural(changedFiles, "file")} in ${name} ${changedFiles === 1 ? "is" : "are"} not as DLSS Mate put ${changedFiles === 1 ? "it" : "them"} there. The list shows which.`,
        },
  );
  await refresh();
}

/** Puts a game back to how it was before the last change. */
export async function restorePrevious(gameId: string): Promise<void> {
  const name = gameName(gameId);
  const report = await useStore.getState().run("Restoring", () => request("game/revert", { gameId }), undefined, gameId);
  if (!report) return;
  useStore.getState().toast(
    report.leftAlone.length > 0
      ? {
          key: gameId,
          tone: "warn",
          title: "Restored, with files left alone",
          message: `${name} is back to how it was before the last change, apart from ${plural(report.leftAlone.length, "file")} that changed since.`,
        }
      : { key: gameId, tone: "ok", title: "Restored", message: `${name} is back to how it was before the last change.` },
  );
  await refresh();
}

/** Stops looking after a game. Nothing in its folder is touched. */
export async function releaseGame(gameId: string): Promise<void> {
  const name = gameName(gameId);
  const result = await useStore.getState().run("Stopping", () => request("game/release", { gameId }), undefined, gameId);
  if (!result) return;
  useStore.getState().toast({
    key: gameId,
    tone: "ok",
    title: "DLSS Mate stopped looking after this game",
    message: `${name} keeps its DLSS 5, and nothing in its folder changed.`,
  });
  await refresh();
}

/** Brings every game that has an update up to date. A game that needs a decision is left alone. */
export async function updateEverything(dlssPath?: string): Promise<void> {
  const store = useStore.getState();
  const report = await store.run("Updating everything", () => request("game/updateAll", dlssPath ? { dlssPath } : {}), undefined, EVERY_GAME);
  if (!report) return;
  if (dlssPath) useStore.setState({ newer: null });
  if (report.updated.length > 0) {
    const who = report.updated.length === 1 ? (report.updated[0] ?? "One game") : `${report.updated.length} games`;
    store.toast({
      key: EVERY_GAME,
      tone: "ok",
      title: "Updated",
      message: `${who} now ${report.updated.length === 1 ? "has" : "have"} DLSS 5 ${report.dlssVersion ?? ""} and the current files.`,
    });
  }
  if (report.skipped.length > 0) {
    store.toast({
      key: EVERY_GAME,
      tone: "warn",
      title: report.updated.length > 0 ? "Some games were left alone" : "Nothing was updated",
      message: report.skipped.map((item) => `${item.name}: ${item.reason}`).join(" "),
    });
  }
  if (report.updated.length === 0 && report.skipped.length === 0) {
    store.toast({ key: EVERY_GAME, tone: "neutral", title: "Everything is up to date", message: "No game needs an update right now." });
  }
  await refresh();
}
