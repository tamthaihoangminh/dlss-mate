import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import type { ComponentState, Theme } from "@shared/types";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, FactRow, Paragraph } from "@/components/ui/Card";
import { PageHeader } from "@/components/PageHeader";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusDot } from "@/components/ui/StatusDot";
import { describe, request } from "@/lib/api";
import { LINK } from "@/components/ui/OutgoingLink";
import type { DocumentKey } from "@/lib/documents";
import { formatBytes, plural } from "@/lib/format";
import { useStore, useWorking } from "@/lib/store";

const THEMES: { value: Theme; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "darker", label: "Darker" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

/** A link to one of the two pages of the app, which opens as a page of its own. */
function PageLink({ document, children }: { document: DocumentKey; children: string }) {
  const navigate = useStore((state) => state.navigate);
  return (
    <button type="button" onClick={() => navigate({ kind: "document", document })} className={LINK}>
      {children}
    </button>
  );
}

function ComponentLine({ component }: { component: ComponentState }) {
  const openPage = async (): Promise<void> => {
    try {
      await request("app/openExternal", { url: component.sourcePage });
    } catch (error) {
      useStore.getState().toast({ tone: "bad", title: "The page did not open", message: describe(error) });
    }
  };
  const state = component.ready ? "Checked" : component.downloaded ? "Downloaded, not checked" : "Not downloaded yet";
  return (
    <li className="flex items-start gap-3 border-t border-line px-4 py-2.5">
      <StatusDot tone={component.ready ? "ok" : "off"} className="mt-2" />
      <div className="min-w-0 flex-1">
        {/* Most names in the catalogue already carry their version. */}
        <div className="text-[13px] leading-5">
          {component.label}
          {component.label.includes(component.version) ? null : <span className="text-muted-foreground"> {component.version}</span>}
        </div>
        <div className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
          {component.publisher}
          {component.signed ? "" : ", which does not sign its files, so the fingerprint is the whole check."}
        </div>
      </div>
      <span className="shrink-0 pl-4 text-[13px] text-muted-foreground">{state}</span>
      <Button size="icon" variant="ghost" aria-label={`Open the page of ${component.publisher}`} onClick={openPage} className="-my-1.5 text-faint">
        <ExternalLink />
      </Button>
    </li>
  );
}

export function SettingsPage() {
  const theme = useStore((state) => state.snapshot?.state.settings.theme ?? "dark");
  const run = useStore((state) => state.run);
  const toast = useStore((state) => state.toast);
  const working = useWorking();
  const busy = useStore((state) => state.busy);
  const [components, setComponents] = useState<ComponentState[] | null>(null);
  const [backups, setBackups] = useState<{ files: number; bytes: number } | null>(null);
  const [folder, setFolder] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    request("components/status").then(
      (result) => {
        if (active) setComponents(result);
      },
      (error: unknown) => {
        if (active) toast({ tone: "bad", title: "Components could not be checked", message: describe(error) });
      },
    );
    request("backups/usage").then(
      (result) => {
        if (active) setBackups(result);
      },
      () => undefined,
    );
    request("app/dataFolder").then(
      (result) => {
        if (active) setFolder(result);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [toast]);

  const changeTheme = async (value: string): Promise<void> => {
    const next = value as Theme;
    useStore.setState((state) =>
      state.snapshot ? { snapshot: { ...state.snapshot, state: { ...state.snapshot.state, settings: { ...state.snapshot.state.settings, theme: next } } } } : {},
    );
    try {
      await request("app/setTheme", { theme: next });
    } catch (error) {
      toast({ tone: "bad", title: "The theme was not saved", message: describe(error) });
    }
  };

  const checkNow = async (): Promise<void> => {
    const result = await run("Checking", () => request("components/ensure"));
    if (!result) return;
    setComponents(result);
    toast({
      tone: "ok",
      title: "Files checked",
      message: "ReShade, NVIDIA Streamline and the RenoDX add-on are complete, and each file matches its fingerprint.",
    });
  };

  const openDataFolder = async (): Promise<void> => {
    await run("Opening", () => request("app/openDataFolder"));
  };

  const version = window.dlssMate.version;

  return (
    <div>
      <PageHeader title="Settings" description="How DLSS Mate looks, and what it keeps on this computer." />

      <div className="mt-4 space-y-3">
        <Card>
          <CardHeader title="Appearance" />
          <FactRow label="Theme" control>
            <Select value={theme} onValueChange={(value) => void changeTheme(value)} options={THEMES} ariaLabel="Theme" className="w-[104px]" />
          </FactRow>
        </Card>

        <Card>
          <CardHeader
            title="Files DLSS Mate downloads"
            description="ReShade, NVIDIA Streamline and the RenoDX add-on: downloaded once from their makers, and checked against a fingerprint."
            actions={
              <Button onClick={checkNow} disabled={working} busy={busy === "Checking" ? "Checking" : undefined}>
                Check the files
              </Button>
            }
          />
          {components === null ? (
            <div className="space-y-3 px-5 py-4" aria-label="Checking components">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-9 w-full" />
              ))}
            </div>
          ) : (
            <ul>
              {components.map((component) => (
                <ComponentLine key={component.key} component={component} />
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Data folder"
            actions={
              <Button onClick={openDataFolder} disabled={working}>
                Open folder
              </Button>
            }
          />
          <CardBody className="space-y-2 py-2">
            <Paragraph>
              DLSS Mate keeps its list of games, the downloaded files, a copy of the DLSS 5 file, the settings of each game and a
              log here.
            </Paragraph>
            {folder ? (
              <p className="select-text truncate font-mono text-[12px] leading-5 text-faint" title={folder}>
                {folder}
              </p>
            ) : null}
            <Paragraph>
              {backups && backups.files > 0
                ? `It also keeps ${plural(backups.files, "copy")} of replaced files, ${formatBytes(backups.bytes)}, so that a game can be put back. They go when there is nothing left to restore.`
                : "When DLSS Mate replaces a file, it keeps a copy here so that the game can be put back. No copy is kept right now, because no file has been replaced yet."}
            </Paragraph>
            <Paragraph>Nothing is sent anywhere. The only downloads are the three sets of files above, from their makers.</Paragraph>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="About" />
          <FactRow label="Version">{version}</FactRow>
          <FactRow label="Licence">MIT, open source</FactRow>
          <CardBody className="space-y-2 py-2">
            <Paragraph>
              DLSS Mate is used at your own risk, and it collects nothing about you. Please read the{" "}
              <PageLink document="terms">Terms of Service</PageLink> and the <PageLink document="privacy">Privacy Policy</PageLink>.
            </Paragraph>
            <Paragraph>DLSS Mate is not made by NVIDIA. DLSS is a trademark of NVIDIA Corporation.</Paragraph>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
