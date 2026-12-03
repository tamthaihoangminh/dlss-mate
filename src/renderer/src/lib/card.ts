import type { GraphicsCard } from "@shared/types";
import type { Tone } from "./status";

const list = (items: string[]): string =>
  items.length === 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;

/** One sentence about the card in this computer and DLSS 5. Null until the card is known.
 *
 * NVIDIA makes DLSS 5 for the RTX 50 series. The sentence names the card as Windows names it, so
 * nobody has to work out whether "theirs" is one of them. */
export function cardLine(card: GraphicsCard | null): { tone: Tone; text: string } | null {
  if (!card) return null;
  const name = card.name ?? "";
  switch (card.verdict) {
    case "ready":
      return { tone: "ok", text: `This computer's ${name} is from the series DLSS 5 is made for.` };
    case "older":
      return {
        tone: "warn",
        text: `NVIDIA makes DLSS 5 for RTX 50 series cards. This computer's ${name} is from an earlier series, so DLSS 5 may not work here.`,
      };
    case "unsuitable":
      return {
        tone: "bad",
        text:
          name.length > 0
            ? `DLSS 5 needs an NVIDIA RTX 50 series card, and this computer's ${name} is not one.`
            : `DLSS 5 needs an NVIDIA RTX 50 series card. ${card.others.length > 0 ? `This computer has ${list(card.others)} and no NVIDIA card.` : "This computer has no NVIDIA card."}`,
      };
    case "unknown":
      return {
        tone: "neutral",
        text: "DLSS Mate could not read which NVIDIA card this computer has. NVIDIA makes DLSS 5 for RTX 50 series cards.",
      };
  }
}
