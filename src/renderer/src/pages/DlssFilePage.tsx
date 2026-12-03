import { useState } from "react";
import type { DlssCandidate } from "@shared/types";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, FactRow, Paragraph } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusDot, Tag } from "@/components/ui/StatusDot";
import { PageHeader } from "@/components/PageHeader";
import { request } from "@/lib/api";
import { formatDate, formatBytes, plural } from "@/lib/format";
import { pick, useStore, useWorking } from "@/lib/store";

/** How sure Windows is about where a file comes from, in one short phrase. */
function describeSignature(candidate: DlssCandidate): string {
  if (candidate.signature.ok) return "Windows confirmed it comes from NVIDIA";
  if (candidate.signature.status === "NotSigned") return "not signed, so Windows cannot confirm where it comes from";
  if (candidate.signature.status === "Valid") return `signed by ${candidate.signature.signer ?? "someone else"}, not NVIDIA`;
  return candidate.signature.message ?? "Windows could not check the signature";
}

function CandidateRow({ candidate }: { candidate: DlssCandidate }) {
  const run = useStore((state) => state.run);
  const toast = useStore((state) => state.toast);
  const working = useWorking();
  const busy = useStore((state) => state.busy);
  const dlssFile = useStore((state) => state.snapshot?.state.dlssFile ?? null);
  const signed = candidate.signature.ok;
  const inUse = dlssFile !== null && dlssFile.sha256 === candidate.sha256;

  const use = async (): Promise<void> => {
    const result = await run("Adding", () => request("dlssFile/set", { path: candidate.path }));
    if (result) {
      useStore.setState((state) => (state.newer?.path === candidate.path ? { newer: null } : {}));
      toast({
        tone: "ok",
        title: "DLSS 5 file chosen",
        message: `Installs use version ${candidate.version ?? "unknown"} from ${candidate.gameName} from now on. Games that already have DLSS 5 keep their file until you update them.`,
      });
    }
  };

  return (
    <li className="flex items-center gap-3 border-t border-line px-4 py-2.5">
      <StatusDot tone={signed ? "ok" : "bad"} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-[13px]">{candidate.gameName}</span>
          {inUse ? (
            <Tag>Same file as in use</Tag>
          ) : null}
        </div>
        <div className="select-text truncate font-mono text-[12px] leading-[18px] text-faint" title={candidate.path}>
          {candidate.path}
        </div>
        <div className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
          Version {candidate.version ?? "unknown"}, {formatBytes(candidate.bytes)}, {describeSignature(candidate)}
        </div>
      </div>
      {inUse ? null : (
        <Button disabled={!signed || working} busy={!signed ? undefined : busy === "Adding" ? "Adding" : undefined} onClick={use}>
          Use this file
        </Button>
      )}
    </li>
  );
}

export function DlssFilePage() {
  const dlssFile = useStore((state) => state.snapshot?.state.dlssFile ?? null);
  const gameCount = useStore((state) => state.snapshot?.games.length ?? 0);
  const run = useStore((state) => state.run);
  const toast = useStore((state) => state.toast);
  const openDialog = useStore((state) => state.openDialog);
  const working = useWorking();
  const busy = useStore((state) => state.busy);
  const [results, setResults] = useState<DlssCandidate[] | null>(null);
  const [searched, setSearched] = useState(false);
  const [noNewer, setNoNewer] = useState(false);

  const search = async (): Promise<void> => {
    setResults(null);
    setNoNewer(false);
    setSearched(true);
    const found = await run("Searching", () => request("dlssFile/scanGames", { gameIds: useStore.getState().snapshot?.games.map((game) => game.id) ?? [] }));
    if (!found) {
      setSearched(false);
      return;
    }
    setResults(found);
    if (found.length === 0) {
      toast({ tone: "neutral", title: "Nothing found", message: "None of your games has the DLSS 5 file. Choose it from a game you own that ships it." });
    }
  };

  const choose = async (): Promise<void> => {
    const path = await pick("file");
    if (!path) return;
    setNoNewer(false);
    setSearched(true);
    const found = await run("Checking", () => request("dlssFile/inspect", { path }));
    if (!found) {
      setSearched(false);
      return;
    }
    setResults([found]);
  };

  /** Looks through the games for a version newer than the one in use, and always answers. */
  const lookForNewer = async (): Promise<void> => {
    const found = await run("Looking for a newer version", () => request("dlssFile/findNewer"));
    if (!found) return;
    setSearched(true);
    if (found.newer) {
      setNoNewer(false);
      setResults([found.newer]);
      useStore.setState({ newer: found.newer });
      toast({
        tone: "warn",
        title: "A newer DLSS 5 file was found",
        message: `Version ${found.newer.version ?? "unknown"} is in ${found.newer.gameName}. Update everything on the Games page to move your games to it.`,
      });
    } else {
      // The answer stands on the page, so it is not said a second time as a message.
      setResults(null);
      setNoNewer(true);
    }
  };

  const noneNewer =
    results !== null && results.length > 0 && dlssFile !== null && results.every((candidate) => candidate.version === dlssFile.version);

  return (
    <div>
      <PageHeader
        title="DLSS 5 file"
        description="The file NVIDIA ships inside some games. DLSS Mate finds it in your games, and never downloads it."
        stacked
        actions={
          <>
            <Button
              onClick={lookForNewer}
              disabled={working || gameCount === 0 || !dlssFile}
              busy={busy === "Looking for a newer version" ? "Looking" : undefined}
              title="Looks in your games for a DLSS 5 file that is newer than the one in use"
            >
              Look for a newer one
            </Button>
            <Button
              onClick={search}
              disabled={working || gameCount === 0}
              busy={busy === "Searching" ? "Searching" : undefined}
              title="Lists every DLSS 5 file in your games, so that you can choose the one installs use"
            >
              Find the file in my games
            </Button>
            <Button variant={dlssFile ? "secondary" : "primary"} onClick={choose} disabled={working}>
              Choose a file…
            </Button>
          </>
        }
      />

      <div className="mt-4 space-y-3">
        {dlssFile ? (
          <Card>
            <CardHeader
              title="In use"
              description="Every install copies this file into the game folder."
              actions={
                <Button variant="danger-text" onClick={() => openDialog({ kind: "forgetDlssFile" })} disabled={working}>
                  Forget this file
                </Button>
              }
            />
            <FactRow label="Comes from NVIDIA">
              Yes. Windows confirmed its signature.
            </FactRow>
            <FactRow label="Version">{dlssFile.version || "Unknown"}</FactRow>
            <FactRow label="First found in">{dlssFile.sourceLabel}</FactRow>
            <FactRow label="Size">{formatBytes(dlssFile.bytes)}</FactRow>
            <FactRow label="Added on">{formatDate(dlssFile.addedAt)}</FactRow>
            <FactRow label="Fingerprint" mono>
              <span className="select-text break-all">{dlssFile.sha256}</span>
            </FactRow>
          </Card>
        ) : null}

        {noNewer ? (
          <Card>
            <CardBody className="flex items-center gap-4 py-4">
              <div className="min-w-0">
                <div className="text-[13px] font-medium leading-5">No newer version in your games</div>
                <div className="mt-0.5 text-[13px] leading-6 text-muted-foreground">
                  None of the games in the list has a DLSS 5 file newer than version {dlssFile?.version ?? "unknown"}, the one in use.
                </div>
              </div>
            </CardBody>
          </Card>
        ) : null}

        {searched && results === null && !noNewer ? (
          <Card aria-label="Searching">
            {[0, 1].map((index) => (
              <div key={index} className="flex items-center gap-3 border-t border-line px-4 py-2.5 first:border-t-0">
                <Skeleton className="size-2 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </Card>
        ) : null}

        {results !== null && results.length === 0 ? (
          <EmptyState
            title="No DLSS 5 file found"
            message="None of the games in the list has it. Choose the file from a game you own that ships DLSS 5."
            actions={
              <Button variant="primary" onClick={choose} disabled={working}>
                Choose a file…
              </Button>
            }
          />
        ) : null}

        {results !== null && results.length > 0 ? (
          <Card>
            <CardHeader
              title="Found"
              description={
                <>
                  {plural(results.length, "file")}. Only a file that Windows confirms comes from NVIDIA can be used.
                  {noneNewer ? ` None is newer than version ${dlssFile?.version}, the one in use.` : ""}
                </>
              }
            />
            <ul>
              {results.map((candidate) => (
                <CandidateRow key={candidate.path} candidate={candidate} />
              ))}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardHeader title="Where it comes from" />
          <CardBody className="space-y-3">
            <Paragraph>
              NVIDIA ships DLSS 5 as a file named nvngx_dlssnr.dll inside the games that support it. It is not offered for download on its
              own, and DLSS Mate does not include it.
            </Paragraph>
            <Paragraph>
              Take it from a game you own: let DLSS Mate look through your games, or choose the file yourself. DLSS Mate accepts it only
              when Windows confirms the signature of NVIDIA Corporation, then keeps a copy of its own.
            </Paragraph>
            <Paragraph>A newer version of the file works in older games too. Choose it the same way, and installs use it from then on.</Paragraph>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
