import { z } from "zod";
import type { CardVerdict, GraphicsCard } from "@shared/types";

/** One card as Electron lists it. Only the maker's number and the name are read. */
export interface CardDevice {
  vendorId?: number;
  deviceString?: string;
}

/** The part of Electron's answer that matters, checked like everything that comes from outside. */
const GPU_INFO = z.object({
  gpuDevice: z.array(z.object({ vendorId: z.number().optional(), deviceString: z.string().optional() })).optional(),
});

/** The cards in what Electron reports about the graphics hardware. Anything else reads as no cards. */
export function cardDevicesFrom(info: unknown): CardDevice[] {
  const parsed = GPU_INFO.safeParse(info);
  return parsed.success ? (parsed.data.gpuDevice ?? []) : [];
}

/** NVIDIA's number as a card maker. */
const NVIDIA = 0x10de;

/** The best verdict first: when a computer has more than one NVIDIA card, the one that can run
 * DLSS 5 speaks for the computer. */
const BEST_FIRST: CardVerdict[] = ["ready", "older", "unknown", "unsuitable"];

/** Whether one NVIDIA card can run DLSS 5, from its name alone.
 *
 * NVIDIA makes DLSS 5 for the RTX 50 series. The RTX PRO cards of that series carry the word
 * Blackwell instead of a number; the series before it were Ada, Ampere and Turing. A card of a
 * newer series than 50 counts as ready too. */
export function classifyCard(name: string): CardVerdict {
  const numbered = /\bRTX[ -]?(\d{2})\d{2}\b/i.exec(name)?.[1];
  if (numbered !== undefined) return Number(numbered) >= 50 ? "ready" : "older";
  if (/blackwell/i.test(name)) return "ready";
  if (!/\bRTX\b/i.test(name)) return "unsuitable";
  // An RTX card named only by a generation DLSS Mate does not know yet.
  return /generation/i.test(name) && !/ada|lovelace|ampere|turing/i.test(name) ? "unknown" : "older";
}

const isNvidia = (device: CardDevice): boolean => device.vendorId === NVIDIA || /nvidia/i.test(device.deviceString ?? "");

/** A name as Windows gives it, or an empty string for the stand-in card Windows names when it
 * has none. */
function named(devices: CardDevice[]): string[] {
  const names = devices.map((device) => (device.deviceString ?? "").trim()).filter((name) => name.length > 0 && !/basic render/i.test(name));
  return [...new Set(names)];
}

/** Picks the NVIDIA card out of every card in the computer, and says whether it can run DLSS 5.
 * Nothing is changed and no other program is started: the list comes from Electron itself. */
export function pickGraphicsCards(devices: CardDevice[]): GraphicsCard {
  const nvidiaNames = named(devices.filter(isNvidia));
  const others = named(devices).filter((name) => !nvidiaNames.includes(name));
  if (nvidiaNames.length === 0) {
    return { name: null, verdict: devices.some(isNvidia) ? "unknown" : "unsuitable", others };
  }
  const ranked = [...nvidiaNames].sort((a, b) => BEST_FIRST.indexOf(classifyCard(a)) - BEST_FIRST.indexOf(classifyCard(b)));
  const name = ranked[0] ?? null;
  return { name, verdict: name === null ? "unknown" : classifyCard(name), others };
}
