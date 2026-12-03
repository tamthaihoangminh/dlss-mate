import { cn } from "@/lib/utils";

/** The outline of a rounded square, as one path. */
function roundedSquare(x: number, y: number, size: number, radius: number): string {
  const inner = size - 2 * radius;
  return [
    `M${x + radius} ${y}`,
    `h${inner} a${radius} ${radius} 0 0 1 ${radius} ${radius}`,
    `v${inner} a${radius} ${radius} 0 0 1 -${radius} ${radius}`,
    `h-${inner} a${radius} ${radius} 0 0 1 -${radius} -${radius}`,
    `v-${inner} a${radius} ${radius} 0 0 1 ${radius} -${radius} z`,
  ].join(" ");
}

/** The border of a rounded square: the outside and the inside as one path, filled evenly. */
function frame(x: number, y: number, size: number, thickness: number): string {
  return `${roundedSquare(x, y, size, 18)} ${roundedSquare(x + thickness, y + thickness, size - 2 * thickness, 3)}`;
}

/** The mark of DLSS Mate, drawn the same way as the app icon: two frames, one behind the
 * other, as in a before-and-after comparison, and the small green status dot.
 *
 * The frame in front covers part of the one behind, so it is filled with whatever it sits
 * on. Set `--mark-bg` on a parent when that is not the background of the page. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" fill="none" className={cn("shrink-0", className)} aria-hidden="true">
      <path d={frame(56, 86, 114, 15)} fill="currentColor" fillOpacity="0.38" fillRule="evenodd" />
      <rect x="80" y="50" width="126" height="126" rx="24" fill="var(--mark-bg, var(--background))" />
      <path d={frame(86, 56, 114, 15)} fill="currentColor" fillRule="evenodd" />
      <circle cx="193" cy="63" r="35" fill="var(--mark-bg, var(--background))" />
      <circle cx="193" cy="63" r="21" fill="var(--ok)" />
    </svg>
  );
}
