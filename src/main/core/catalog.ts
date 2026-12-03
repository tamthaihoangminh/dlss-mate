import { z } from "zod";
import catalogJson from "../../../resources/components.json";
import type { Catalog, CatalogFile, ComponentKey } from "@shared/types";

const hex64 = z.string().regex(/^[0-9a-f]{64}$/);
/** A plain file name: letters, digits, dots, underscores and dashes, starting with a letter
 * or digit. Nothing that could be a path, or "." or "..". */
const plainFileName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const FileSchema = z.object({
  entry: z.string().min(1),
  output: z.string().regex(plainFileName),
  sha256: hex64,
  signer: z.string().min(1).nullable(),
});

const ComponentSchema = z.object({
  label: z.string().min(1),
  version: z.string().min(1),
  publisher: z.string().min(1),
  sourcePage: z.url(),
  url: z.url(),
  fileName: z.string().regex(plainFileName),
  sha256: hex64,
  bytes: z.number().int().positive(),
  container: z.literal("zip"),
  signed: z.boolean().optional(),
  files: z.array(FileSchema).min(1),
});

const CatalogSchema = z.object({
  schemaVersion: z.literal(1),
  notes: z.string(),
  components: z.object({
    reshade: ComponentSchema,
    streamline: ComponentSchema,
    addon: ComponentSchema,
  }),
  dlssFile: z.object({ output: z.string().regex(plainFileName), signer: z.string().min(1) }),
  knownHashes: z.record(z.string(), hex64),
});

export interface CatalogOutput {
  component: ComponentKey;
  name: string;
  sha256: string;
  signer: string | null;
}

export const COMPONENT_KEYS: readonly ComponentKey[] = ["reshade", "streamline", "addon"];

/** Everything DLSS Mate may place in a game folder, in installation order. */
export function catalogOutputs(catalog: Catalog): CatalogOutput[] {
  return COMPONENT_KEYS.flatMap((component) =>
    catalog.components[component].files.map((file: CatalogFile) => ({
      component,
      name: file.output,
      sha256: file.sha256,
      signer: file.signer,
    })),
  );
}

/** Reads the catalogue that is compiled into the app and refuses to run on an inconsistent one.
 * A name that appears twice, or a download address that is not HTTPS, would be a mistake in
 * the catalogue itself, and it is caught here rather than while a game is being modified. */
export function loadCatalog(): Catalog {
  const parsed = CatalogSchema.safeParse(catalogJson);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`The component catalogue is invalid: ${issue ? `${issue.path.join(".")}: ${issue.message}` : "unknown"}`);
  }
  const catalog: Catalog = parsed.data;
  for (const key of COMPONENT_KEYS) {
    const component = catalog.components[key];
    if (new URL(component.url).protocol !== "https:") {
      throw new Error(`The download address of the ${key} component is not HTTPS.`);
    }
  }
  const names = [...catalogOutputs(catalog).map((output) => output.name), catalog.dlssFile.output, "ReShade.ini"];
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
    throw new Error("The component catalogue uses one file name for two different files.");
  }
  // Each download is kept under its own name, so two of them cannot overwrite each other.
  const downloadNames = COMPONENT_KEYS.map((key) => catalog.components[key].fileName.toLowerCase());
  if (new Set(downloadNames).size !== downloadNames.length) {
    throw new Error("The component catalogue uses one file name for two downloads.");
  }
  return catalog;
}
