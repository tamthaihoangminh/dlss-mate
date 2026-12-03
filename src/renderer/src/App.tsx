import { Cpu, Gamepad2, Info, Settings } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Snapshot } from "@shared/types";
import { Mark } from "@/components/art/Mark";
import { Consent } from "@/components/Consent";
import { DialogHost } from "@/components/Dialogs";
import { ProgressPill, Toasts } from "@/components/Feedback";
import { describe, request } from "@/lib/api";
import { PAGES_VERSION } from "@shared/pages";
import { useStore, type Route } from "@/lib/store";
import { cn } from "@/lib/utils";
import { DocumentPage } from "@/pages/DocumentPage";
import { DlssFilePage } from "@/pages/DlssFilePage";
import { GameDetailPage } from "@/pages/GameDetailPage";
import { GamesPage } from "@/pages/GamesPage";
import { HowItWorksPage } from "@/pages/HowItWorksPage";
import { SettingsPage } from "@/pages/SettingsPage";

let starting: Promise<void> | null = null;

/** Reads what was saved, and stops there unless the Terms of Service and the Privacy Policy have
 * been agreed to as they are now. No game folder is looked at and nothing is downloaded before
 * the person has agreed. */
function start(): Promise<void> {
  starting ??= (async () => {
    try {
      const saved = await request("app/getState");
      useStore.getState().apply(saved);
      if (saved.state.settings.termsAccepted === PAGES_VERSION) await getReady(saved);
      else useStore.setState({ consent: "needed" });
    } catch (error) {
      useStore.setState({ ready: true, consent: "given" });
      useStore.getState().toast({ tone: "bad", title: "DLSS Mate could not get ready", message: describe(error) });
    } finally {
      // Getting ready reports its progress itself, outside the usual one-action-at-a-time path,
      // so its last report has to be cleared here or it would stay on screen.
      useStore.setState({ progress: null });
    }
  })();
  return starting;
}

/** Gets ready behind what was saved: looks for new games, chooses a DLSS 5 file when none is
 * chosen, fetches the components so the first install does not wait for them, and looks for a
 * DLSS 5 file that is newer than the chosen one. */
async function getReady(saved: Snapshot): Promise<void> {
  const store = useStore.getState();
  useStore.setState({ consent: "given" });
  try {
    // The first start opens on the page that says what this is. It is also the loading screen.
    if (!saved.state.settings.seenWelcome) useStore.setState({ route: { kind: "howItWorks" }, welcome: true });
    store.apply(await request("library/scan"));
    const prepared = await request("app/prepare");
    store.apply(prepared.snapshot);
    useStore.setState({ newer: prepared.newer, problem: prepared.problem, ready: true });
    // The card is read in the background: nothing waits for it.
    void request("app/graphicsCard").then(
      (card) => useStore.setState({ card }),
      () => undefined,
    );
    if (prepared.dlssFile) {
      store.toast({
        tone: "ok",
        title: "DLSS 5 file found",
        message: `Version ${prepared.dlssFile.version}, found in ${prepared.dlssFile.from}. Every install copies this file into a game.`,
      });
    }
    if (prepared.problem) {
      store.toast({ tone: "bad", title: "The files could not be downloaded", message: prepared.problem });
    }
  } catch (error) {
    useStore.setState({ ready: true });
    store.toast({ tone: "bad", title: "DLSS Mate could not get ready", message: describe(error) });
  } finally {
    useStore.setState({ progress: null });
  }
}

/** Saves that the person agreed to the pages as they are now, then gets ready. It is called from
 * the consent screen and from nowhere else. */
async function agree(): Promise<void> {
  await request("app/acceptTerms", { version: PAGES_VERSION });
  const saved = useStore.getState().snapshot;
  if (!saved) throw new Error("DLSS Mate has not read what it saved yet.");
  const next: Snapshot = { ...saved, state: { ...saved.state, settings: { ...saved.state.settings, termsAccepted: PAGES_VERSION } } };
  useStore.getState().apply(next);
  await getReady(next);
}

function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent): void => setDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return dark;
}

/** The four pages, with an icon each: four pictures are recognised faster than four words. The
 * pages reached from Settings count as part of it. */
function Sidebar() {
  const route = useStore((state) => state.route);
  const navigate = useStore((state) => state.navigate);
  const items: { key: string; label: string; icon: typeof Gamepad2; go: Route; active: boolean }[] = [
    { key: "games", label: "Games", icon: Gamepad2, go: { kind: "games" }, active: route.kind === "games" || route.kind === "game" },
    { key: "howItWorks", label: "How it works", icon: Info, go: { kind: "howItWorks" }, active: route.kind === "howItWorks" },
    { key: "dlssFile", label: "DLSS 5 file", icon: Cpu, go: { kind: "dlssFile" }, active: route.kind === "dlssFile" },
    { key: "settings", label: "Settings", icon: Settings, go: { kind: "settings" }, active: route.kind === "settings" || route.kind === "document" },
  ];
  return (
    <aside className="flex w-52 shrink-0 flex-col border-r border-line px-3">
      <div className="drag flex h-11 shrink-0 items-center gap-2 px-1 text-[13px] font-medium tracking-[-0.01em]">
        <Mark className="size-[18px]" />
        DLSS Mate
      </div>
      <nav className="mt-1 flex flex-col gap-0.5" aria-label="Main">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-current={item.active ? "page" : undefined}
            onClick={() => navigate(item.go)}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
              item.active ? "bg-fill text-foreground" : "text-muted-foreground hover:bg-fill/60 hover:text-foreground",
            )}
          >
            <item.icon className="size-4 shrink-0" />
            {item.label}
          </button>
        ))}
      </nav>
      <div className="micro mt-auto px-2.5 pb-3 text-muted-foreground">Version {window.dlssMate?.version ?? ""}</div>
    </aside>
  );
}

function Page() {
  const route = useStore((state) => state.route);
  switch (route.kind) {
    case "game":
      return <GameDetailPage gameId={route.gameId} />;
    case "howItWorks":
      return <HowItWorksPage />;
    case "dlssFile":
      return <DlssFilePage />;
    case "settings":
      return <SettingsPage />;
    case "document":
      return <DocumentPage document={route.document} />;
    default:
      return <GamesPage />;
  }
}

/** The part of the window that is not the side bar, with the strip along the top that drags the
 * window. Windows draws its own buttons at the right end of that strip, so nothing interactive
 * goes into it. */
function Frame({ children }: { children?: ReactNode }) {
  return (
    <main className="relative flex min-w-0 flex-1 flex-col">
      <div className="drag h-11 shrink-0" />
      {children}
    </main>
  );
}

export default function App() {
  const route = useStore((state) => state.route);
  const consent = useStore((state) => state.consent);
  const theme = useStore((state) => state.snapshot?.state.settings.theme ?? "dark");
  const systemDark = useSystemDark();

  useEffect(() => {
    const resolved = theme === "system" ? (systemDark ? "dark" : "light") : theme;
    const root = document.documentElement;
    root.classList.remove("dark", "darker", "light");
    root.classList.add(resolved);
  }, [theme, systemDark]);

  useEffect(() => {
    const unsubscribe = window.dlssMate.onProgress((progress) => useStore.setState({ progress }));
    void start();
    return unsubscribe;
  }, []);

  return (
    <div className="flex h-full bg-background text-foreground">
      {consent === "needed" ? (
        <Consent onAgree={agree} />
      ) : consent === "given" ? (
        <>
          <Sidebar />
          <Frame>
            <div className="relative min-h-0 flex-1">
              {/* A new page starts at its first line, so each page gets an element of its own. */}
              <div key={route.kind === "game" ? `game:${route.gameId}` : route.kind === "document" ? `document:${route.document}` : route.kind} className="absolute inset-0 overflow-y-auto">
                <div className="relative mx-auto w-full max-w-[880px] px-8 pb-10 pt-5">
                  <Page />
                </div>
              </div>
            </div>
          </Frame>
        </>
      ) : (
        // What was saved is still being read. Nothing is shown until it is known whether the
        // person has agreed, so that the side bar does not flash before the consent screen.
        <Frame />
      )}
      <ProgressPill />
      <DialogHost />
      <Toasts />
    </div>
  );
}
