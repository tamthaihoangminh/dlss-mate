import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadCatalog, catalogOutputs, COMPONENT_KEYS } from "../src/main/core/catalog";
import { defaultState, StateSchema, StateStore } from "../src/main/core/state";

describe("the saved state", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dlss-mate-state-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("starts empty when nothing was saved yet", async () => {
    const store = new StateStore(join(root, "state.json"));
    expect(await store.load()).toEqual(defaultState());
  });

  it("saves a change whole, and reads it back on the next start", async () => {
    const file = join(root, "state.json");
    const store = new StateStore(file);
    await store.load();
    await store.update((draft) => {
      draft.settings.theme = "light";
      draft.games.push({ id: "steam-1", name: "A game", source: "steam", installDir: "C:\\Games\\A", exeDir: "C:\\Games\\A", exeName: "A.exe" });
    });
    const again = new StateStore(file);
    expect((await again.load()).settings.theme).toBe("light");
    expect(again.current.games).toHaveLength(1);
    expect(JSON.parse(await readFile(file, "utf8")).version).toBe(1);
  });

  it("tells its listeners about a change", async () => {
    const store = new StateStore(join(root, "state.json"));
    await store.load();
    const seen: string[] = [];
    const unsubscribe = store.onChange((state) => seen.push(state.settings.theme));
    await store.update((draft) => {
      draft.settings.theme = "darker";
    });
    unsubscribe();
    await store.update((draft) => {
      draft.settings.theme = "dark";
    });
    expect(seen).toEqual(["darker"]);
  });

  it("sets a damaged file aside instead of using it, and tells about it", async () => {
    const file = join(root, "state.json");
    await writeFile(file, "{ not json");
    const warnings: string[] = [];
    const store = new StateStore(file, (message) => warnings.push(message));
    expect(await store.load()).toEqual(defaultState());
    const names = await readdir(root);
    expect(names.some((name) => name.startsWith("state.json.unreadable-"))).toBe(true);
    expect(warnings).toHaveLength(1);
  });

  it("sets aside a file from a newer version rather than guessing at its meaning", async () => {
    const file = join(root, "state.json");
    const future = JSON.stringify({ ...defaultState(), version: 2 });
    expect(StateSchema.safeParse(JSON.parse(future)).success).toBe(false);
    await writeFile(file, future);
    const store = new StateStore(file);
    expect(await store.load()).toEqual(defaultState());
  });

  it("refuses to save a change that breaks its rules, and keeps what it had", async () => {
    const file = join(root, "state.json");
    const store = new StateStore(file);
    await store.load();
    await expect(
      store.update((draft) => {
        draft.settings.theme = "neon" as never;
      }),
    ).rejects.toThrow();
    expect(store.current.settings.theme).toBe("dark");
    expect(await readFile(file, "utf8").catch(() => null)).toBeNull();
  });
});

describe("the component catalogue that ships with the app", () => {
  it("loads, is consistent, and names every file exactly once", () => {
    const catalog = loadCatalog();
    const outputs = catalogOutputs(catalog);
    expect(outputs).toHaveLength(13);
    expect(COMPONENT_KEYS.map((key) => catalog.components[key].files.length)).toEqual([1, 11, 1]);
    expect(outputs[0]).toMatchObject({ component: "reshade", name: "dxgi.dll" });
    const names = [...outputs.map((output) => output.name), catalog.dlssFile.output, "ReShade.ini"];
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
    for (const key of COMPONENT_KEYS) {
      const component = catalog.components[key];
      expect(new URL(component.url).protocol).toBe("https:");
      expect(component.sha256).toMatch(/^[0-9a-f]{64}$/);
      for (const file of component.files) {
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(file.entry).not.toContain("..");
      }
    }
    // The NVIDIA files are held to the signature check. ReShade and the add-on are not signed,
    // which the catalogue says plainly, so the app never claims more than a pinned hash for them.
    for (const output of outputs) {
      expect(output.signer === "NVIDIA Corporation").toBe(output.component === "streamline");
    }
    expect(catalog.components.addon.signed).toBe(false);
    expect(catalog.components.reshade.signed).toBe(false);
    expect(catalog.components.streamline.signed ?? true).toBe(true);
  });
});
