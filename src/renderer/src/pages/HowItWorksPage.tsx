import { TriangleExclamationPoint } from "lucide-react";
import { BeforeAfter } from "@/components/art/BeforeAfter";
import { PiecesTable, type Piece, type PieceState } from "@/components/art/PiecesTable";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ProgressBar } from "@/components/Feedback";
import { Shimmer } from "@/components/ui/Shimmer";
import { StatusPill } from "@/components/ui/StatusDot";
import { request } from "@/lib/api";
import { cardLine } from "@/lib/card";
import { formatBytes } from "@/lib/format";
import { useStore } from "@/lib/store";

const FEATURES: { title: string; text: string }[] = [
  { title: "Finds your games", text: "Every Steam game on this computer, and any folder you add." },
  {
    title: "Checks every file",
    text: "Each file must match the fingerprint DLSS Mate keeps for it. Windows must confirm that NVIDIA's files come from NVIDIA.",
  },
  { title: "A way back", text: "A copy of everything it replaces is kept. Remove takes DLSS 5 out again." },
];

const IN_GAME = [
  "Start the game. If it warns once about a new file, dxgi.dll, that is ReShade: choose OK.",
  "If the game has DLSS of its own, keep its upscaling or anti-aliasing set to DLSS in the graphics menu. Without it, DLSS 5 waits and nothing changes.",
  "Press the Home key. A small panel opens over the game. DLSS 5 is on already, so leave the panel as it is.",
  "To see what DLSS 5 does, set Hook Method to Off for a moment, then put it back. Keep Use Exposure Value off: with it on, the picture turns into noise.",
];

const GOOD_TO_KNOW = [
  "Nothing is sent anywhere. There is no account and no tracking. The only downloads are the three sets of files above, from their makers.",
  "It does not need administrator rights.",
];

/** The one line that can cost an account. It never looks like the lines around it. */
const THE_WARNING =
  "In a game with an anti-cheat system, play offline only. Changed files and online play can get an account banned.";

/** The name of a part of the page, in the small capitals: the way a drawing names a part. */
function Tag({ children }: { children: string }) {
  return <span className="micro inline-flex h-6 items-center rounded-sm bg-accent px-2 text-accent-foreground">{children}</span>;
}

/** What DLSS 5 is and what DLSS Mate does with it, on one page in plain words, led by its type.
 *
 * On a first start it is also the loading screen: it says what is getting ready and how far
 * that is, and nobody has to wait for it. Later it can be opened again from the side. */
export function HowItWorksPage() {
  const welcome = useStore((state) => state.welcome);
  const ready = useStore((state) => state.ready);
  const problem = useStore((state) => state.problem);
  const progress = useStore((state) => state.progress);
  const busy = useStore((state) => state.busy);
  const dlssFile = useStore((state) => state.snapshot?.state.dlssFile ?? null);
  const navigate = useStore((state) => state.navigate);
  const run = useStore((state) => state.run);
  const card = useStore((state) => state.card);
  const aboutCard = cardLine(card);

  const downloading = progress?.kind === "download";
  const pieces: Partial<Record<Piece, PieceState>> = {
    dlss: dlssFile ? "ready" : ready ? "missing" : "waiting",
    reshade: problem ? "missing" : ready ? "ready" : "waiting",
    addon: problem ? "missing" : ready ? "ready" : "waiting",
    streamline: problem ? "missing" : ready ? "ready" : "waiting",
  };

  const leave = async (): Promise<void> => {
    await request("app/setSeenWelcome").catch(() => undefined);
    navigate({ kind: "games" });
  };

  const tryAgain = async (): Promise<void> => {
    const result = await run("Trying again", () => request("components/ensure"));
    if (result) useStore.setState({ problem: null, ready: true });
  };

  return (
    <div className="max-w-[760px]">
      <div className="pt-1">
        {welcome ? (
          <div role="status" className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-2">
            {problem ? (
              <>
                <StatusPill tone="bad">The files could not be downloaded</StatusPill>
                <span className="text-[13px] leading-5 text-muted-foreground">{problem}</span>
                <Button disabled={busy !== null} onClick={tryAgain} busy={busy === "Trying again" ? "Trying again" : undefined}>
                  Try again
                </Button>
              </>
            ) : ready ? (
              <>
                <StatusPill tone={dlssFile ? "ok" : "warn"}>{dlssFile ? "Ready" : "One thing is missing"}</StatusPill>
                {dlssFile ? (
                  <span className="text-[13px] leading-5 text-muted-foreground">
                    The DLSS 5 file was found in {dlssFile.sourceLabel}, version {dlssFile.version}. Every install copies it into a game.
                  </span>
                ) : (
                  <>
                    <span className="text-[13px] leading-5 text-muted-foreground">The DLSS 5 file, which every install needs.</span>
                    <Button onClick={() => navigate({ kind: "dlssFile" })}>
                      Choose the file
                    </Button>
                  </>
                )}
              </>
            ) : (
              <>
                <StatusPill tone="neutral">
                  <Shimmer>{downloading ? "Getting the files ready" : "Getting ready"}</Shimmer>
                </StatusPill>
                <span className="text-[13px] leading-5 text-muted-foreground">
                  {downloading
                    ? `A one-time download of ${formatBytes(progress?.total ?? 0)}, checked piece by piece. You do not have to wait for it.`
                    : "DLSS Mate gets its files once, in the background. You do not have to wait for it."}
                </span>
              </>
            )}
          </div>
        ) : null}

        <h1 className="mt-5 text-[44px] font-medium leading-[1.05] tracking-[-0.035em]">Put DLSS 5 in your games.</h1>
        <p className="mt-4 max-w-[600px] text-[15px] leading-6 text-muted-foreground">
          DLSS 5 is a new way for NVIDIA graphics cards to draw a game. It does not sharpen the picture, it redraws it, so roads, trees and
          faces look closer to real life. Games have no button for it. DLSS Mate adds it in one click, checks every file, and can take it out
          again.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button variant="primary" size="large" onClick={() => void leave()}>
            Go to my games
          </Button>
          {welcome && !ready && !problem && downloading ? (
            <div className="w-56">
              <ProgressBar current={progress?.current ?? 0} total={progress?.total ?? 0} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-8">
        <BeforeAfter
          caption="Red Dead Redemption 2 in photo mode, the camera held still: DLSS 5 off on the left, on on the right."
          hint="Drag the line."
        />
      </div>

      <dl className="mt-10 grid grid-cols-3 divide-x divide-line border-y border-line">
        {FEATURES.map(({ title, text }) => (
          <div key={title} className="px-5 py-4 first:pl-0 last:pr-0">
            <dt className="text-[15px] font-medium leading-5">{title}</dt>
            <dd className="mt-1 text-[13px] leading-5 text-muted-foreground">{text}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-12">
        <Tag>The pieces</Tag>
        <h2 className="mt-3 text-[18px] font-medium leading-6 tracking-[-0.01em]">What goes into a game</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
          DLSS 5 needs four pieces next to the game's program. DLSS Mate gets them, checks each one, and puts them in the game's folder.
        </p>
        <div className="mt-4">
          <PiecesTable states={pieces} />
        </div>
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
          ReShade, NVIDIA Streamline and the RenoDX add-on are downloaded once from their makers, and checked against a fingerprint fixed in
          the app. The DLSS 5 file comes from a game you own, and only when Windows confirms that it is NVIDIA's. DLSS Mate never downloads it.
        </p>
        <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
          A fingerprint is a number worked out from a file's whole contents. If a file changes by one letter, its fingerprint changes, so a
          file can only pass by being exactly the one DLSS Mate expects.
        </p>
      </section>

      <section className="mt-12">
        <Tag>In the game</Tag>
        <h2 className="mt-3 text-[18px] font-medium leading-6 tracking-[-0.01em]">What to do once DLSS 5 is in</h2>
        <Card className="mt-4">
          <CardBody className="py-4">
            <ol className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {IN_GAME.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-mono text-xs text-foreground">{index + 1}</span>
                  <span className="min-w-0 text-[13px] leading-5">{step}</span>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </section>

      <section className="mt-12">
        <Tag>Good to know</Tag>
        <ul className="mt-4 grid gap-x-8 gap-y-2 text-[13px] leading-5 text-muted-foreground sm:grid-cols-2">
          {GOOD_TO_KNOW.map((text) => (
            <li key={text.slice(0, 40)}>{text}</li>
          ))}
          {/* The card in this computer, in full strength when it is not the kind DLSS 5 is made for. */}
          <li key="card" className={aboutCard && (aboutCard.tone === "warn" || aboutCard.tone === "bad") ? "text-foreground" : undefined}>
            {aboutCard?.text ?? "DLSS 5 needs an NVIDIA RTX 50 series card."}
          </li>
          <li key="directx">DLSS 5 needs a DirectX 11 or DirectX 12 game. How well it works differs from game to game.</li>
        </ul>
        <p className="mt-3 flex items-start gap-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2.5 text-[13px] leading-5">
          <TriangleExclamationPoint className="mt-0.5 size-4 shrink-0 text-warn" />
          <span>{THE_WARNING}</span>
        </p>
        <p className="mt-10 text-[13px] leading-5 text-faint">DLSS Mate is not made by NVIDIA. DLSS is a trademark of NVIDIA Corporation.</p>
      </section>
    </div>
  );
}
