import type { GameStatus } from "@shared/types";

/** Colours of the small status dots. They are the only place a status shows its colour. */
export type Tone = "ok" | "warn" | "bad" | "neutral" | "off";

export function toneFor(status: GameStatus): Tone {
  switch (status) {
    case "verified":
      return "ok";
    case "detected":
    case "update":
      return "warn";
    case "attention":
      return "bad";
    case "installed":
      return "neutral";
    default:
      return "off";
  }
}

/** Names of the pieces, as shown next to a file. */
const COMPONENT_LABELS: Record<string, string> = {
  reshade: "ReShade",
  streamline: "NVIDIA Streamline",
  addon: "RenoDX add-on",
  dlss: "DLSS 5",
  settings: "Settings",
};

export function componentLabel(component: string): string {
  return COMPONENT_LABELS[component] ?? component;
}

export function hookLabel(hookMode: "upscaled" | "present"): string {
  return hookMode === "upscaled" ? "Upscaled" : "Present";
}
