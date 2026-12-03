import { readFile, rename } from "node:fs/promises";
import { z } from "zod";
import { writeFileAtomically } from "./fsx";

const hex64 = z.string().regex(/^[0-9a-f]{64}$/);

const GameSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  source: z.enum(["steam", "manual"]),
  installDir: z.string().min(1),
  steamAppId: z.string().optional(),
  exeDir: z.string(),
  exeName: z.string(),
});

const InstalledFileSchema = z.object({
  name: z.string().min(1),
  component: z.string().min(1),
  sha256: hex64,
  bytes: z.number().int().nonnegative(),
  kind: z.enum(["binary", "settings"]),
});

const FileChangeSchema = z.object({
  name: z.string().min(1),
  from: hex64.nullable(),
  to: hex64.nullable(),
});

const HistorySchema = z.object({
  id: z.string().min(1),
  at: z.string().min(1),
  action: z.enum(["install", "update"]),
  takeover: z.boolean().default(false),
  updated: z.number().int().nonnegative().default(0),
  dlssVersion: z.string().nullable(),
  changes: z.array(FileChangeSchema),
});

const InstallationSchema = z.object({
  gameId: z.string().min(1),
  exeDir: z.string().min(1),
  hookMode: z.enum(["upscaled", "present"]),
  installedAt: z.string().min(1),
  files: z.array(InstalledFileSchema),
  componentVersions: z.record(z.string(), z.string()),
  // A record from before these existed has neither; both then start out empty.
  history: z.array(HistorySchema).default([]),
  acknowledgedAntiCheat: z.boolean().default(false),
  lastVerifiedAt: z.string().optional(),
  lastVerifyOk: z.boolean().optional(),
});

const DlssFileSchema = z.object({
  path: z.string().min(1),
  originalPath: z.string().min(1),
  sourceLabel: z.string().min(1),
  version: z.string(),
  sha256: hex64,
  bytes: z.number().int().positive(),
  addedAt: z.string().min(1),
});

export const StateSchema = z.object({
  version: z.literal(1),
  games: z.array(GameSchema),
  installations: z.record(z.string(), InstallationSchema),
  dlssFile: DlssFileSchema.nullable(),
  // A record from before the welcome page existed has no mark for it, so it is shown once. One from
  // before the Terms of Service were shown in the app has no agreement, so they are shown once.
  settings: z.object({
    theme: z.enum(["dark", "darker", "light", "system"]),
    seenWelcome: z.boolean().default(false),
    termsAccepted: z.string().max(80).nullable().default(null),
  }),
});

export type StoredState = z.infer<typeof StateSchema>;

export function defaultState(): StoredState {
  return { version: 1, games: [], installations: {}, dlssFile: null, settings: { theme: "dark", seenWelcome: false, termsAccepted: null } };
}

/** Everything DLSS Mate remembers lives in one JSON file. It is read once, validated with the
 * schema above, and always rewritten whole through a temporary file. If the file is damaged
 * or comes from a newer version it is set aside, never silently reused. */
export class StateStore {
  private state: StoredState | null = null;
  private readonly listeners = new Set<(state: StoredState) => void>();

  constructor(
    private readonly file: string,
    private readonly warn: (message: string) => void = () => undefined,
  ) {}

  onChange(listener: (state: StoredState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async load(): Promise<StoredState> {
    if (this.state) return this.state;
    try {
      this.state = StateSchema.parse(JSON.parse(await readFile(this.file, "utf8")));
    } catch (error) {
      const missing = (error as { code?: unknown }).code === "ENOENT";
      if (!missing) {
        const aside = `${this.file}.unreadable-${Date.now()}`;
        await rename(this.file, aside).catch(() => undefined);
        this.warn(`The saved state could not be read and was set aside as ${aside}.`);
      }
      this.state = defaultState();
    }
    return this.state;
  }

  get current(): StoredState {
    if (!this.state) throw new Error("State was read before it was loaded.");
    return this.state;
  }

  /** Applies one change to a copy, validates the copy, saves it, and only then makes it current. */
  async update(change: (draft: StoredState) => void): Promise<StoredState> {
    const draft = structuredClone(this.current);
    change(draft);
    const next = StateSchema.parse(draft);
    await writeFileAtomically(this.file, `${JSON.stringify(next, null, 2)}\n`);
    this.state = next;
    for (const listener of this.listeners) listener(next);
    return next;
  }
}
