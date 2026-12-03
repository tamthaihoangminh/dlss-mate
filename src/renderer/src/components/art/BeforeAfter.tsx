import { useEffect, useRef, useState } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { SCENES, type Scene } from "@/components/art/scenes";
import { StatusDot } from "@/components/ui/StatusDot";
import { cn } from "@/lib/utils";

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** One view of a game twice: without DLSS 5 as the whole picture, with it to the right of the line.
 *
 * The line starts in the middle, then moves on its own between 30 % and 70 %, so both sides always
 * stay in view, and it lingers longer on the side with DLSS 5. It can be dragged. It moves only
 * while this is the view that is shown. */
function View({ scene, shown }: { scene: Scene; shown: boolean }) {
  const area = useRef<HTMLDivElement>(null);
  const withDlss = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const areaElement = area.current;
    const withElement = withDlss.current;
    const handleElement = handle.current;
    if (!areaElement || !withElement || !handleElement || !shown) return;

    // Where the line is, from the left edge (0) to the right one (1).
    let position = 0.5;
    let from = position;
    let towards = position;
    let started = 0;
    let moving = false;
    let holdUntil = performance.now() + 1600;
    let direction = -1;
    let dragging = false;
    let request = 0;

    const paint = (): void => {
      const at = `${(position * 100).toFixed(2)}%`;
      withElement.style.clipPath = `inset(0 0 0 ${at})`;
      handleElement.style.left = at;
    };

    const tick = (now: number): void => {
      request = requestAnimationFrame(tick);
      if (document.hidden || now < holdUntil) return;
      if (!moving) {
        from = position;
        // Both sides always stay visible, so it is a comparison and not a slide show.
        towards = direction > 0 ? 0.7 : 0.3;
        started = now;
        moving = true;
      }
      const progress = Math.min(1, (now - started) / 2400);
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      position = from + (towards - from) * eased;
      paint();
      if (progress >= 1) {
        moving = false;
        direction = -direction;
        // The side with DLSS 5 gets longer than the other.
        holdUntil = now + (direction > 0 ? 3200 : 1700);
      }
    };

    const place = (event: PointerEvent): void => {
      const box = areaElement.getBoundingClientRect();
      position = clamp((event.clientX - box.left) / box.width);
      moving = false;
      holdUntil = performance.now() + 2800;
      direction = position < 0.5 ? 1 : -1;
      paint();
    };

    const down = (event: PointerEvent): void => {
      dragging = true;
      areaElement.setPointerCapture(event.pointerId);
      place(event);
    };
    const move = (event: PointerEvent): void => {
      if (dragging) place(event);
    };
    const up = (): void => {
      dragging = false;
    };

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) request = requestAnimationFrame(tick);
    paint();
    areaElement.addEventListener("pointerdown", down);
    areaElement.addEventListener("pointermove", move);
    areaElement.addEventListener("pointerup", up);
    areaElement.addEventListener("pointercancel", up);
    return () => {
      cancelAnimationFrame(request);
      areaElement.removeEventListener("pointerdown", down);
      areaElement.removeEventListener("pointermove", move);
      areaElement.removeEventListener("pointerup", up);
      areaElement.removeEventListener("pointercancel", up);
    };
  }, [shown]);

  return (
    <div ref={area} className={cn("absolute inset-0", !shown && "invisible")}>
      {/* Without: the whole picture. */}
      <img
        src={scene.off}
        alt=""
        draggable={false}
        decoding="async"
        fetchPriority={shown ? "high" : "auto"}
        className="absolute inset-0 h-full w-full max-w-none object-cover"
      />

      {/* With: the same view with DLSS 5 switched on, shown to the right of the line. */}
      <div ref={withDlss} className="absolute inset-0" style={shown ? { willChange: "clip-path" } : undefined}>
        <img
          src={scene.on}
          alt=""
          draggable={false}
          decoding="async"
          fetchPriority={shown ? "high" : "auto"}
          className="absolute inset-0 h-full w-full max-w-none object-cover"
        />
      </div>

      <div ref={handle} className="pointer-events-none absolute inset-y-0 -translate-x-1/2" style={{ left: "50%" }}>
        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/85 shadow-[0_0_14px_rgba(255,255,255,0.65)]" />
        <div className="absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#151515] shadow-lg">
          <ChevronsLeftRight className="size-4" />
        </div>
      </div>
    </div>
  );
}

/** Shows what DLSS 5 does, in three views of Red Dead Redemption 2 in photo mode, the camera held
 * still: DLSS 5 switched off for one picture and on for the other. Nothing is done to the pictures
 * beyond cutting them to the shape of the frame, so the difference is the game's and DLSS 5's, not
 * ours.
 *
 * One view is shown at a time. Under the picture stands its `caption`, ending in a `hint` that is
 * kept whole, so the sentence breaks only before the hint and never inside it. Under that is a row
 * of tabs that chooses the view. A view is changed only when both of its pictures are decoded, so
 * nothing flashes and the two never change apart. */
export function BeforeAfter({ caption, hint }: { caption: string; hint: string }) {
  const frame = useRef<HTMLDivElement>(null);
  // The view asked for last, so that two quick clicks end on the second.
  const wanted = useRef(0);
  const [shown, setShown] = useState(0);

  const show = async (index: number): Promise<void> => {
    wanted.current = index;
    const pictures = frame.current?.querySelectorAll("img") ?? [];
    await Promise.all(Array.from(pictures, (picture) => picture.decode().catch(() => undefined)));
    setShown(wanted.current);
  };

  return (
    <>
      <div
        ref={frame}
        role="img"
        aria-label={SCENES[shown]?.about}
        className="relative aspect-[960/420] cursor-ew-resize touch-none select-none overflow-hidden rounded-lg border border-line-strong bg-surface-high"
      >
        {SCENES.map((scene, index) => (
          <View key={scene.id} scene={scene} shown={index === shown} />
        ))}

        <div className="micro pointer-events-none absolute left-3 top-3 rounded-sm bg-black/65 px-2 py-1 text-white">
          Without DLSS 5
        </div>
        <div className="micro pointer-events-none absolute right-3 top-3 flex items-center gap-2 rounded-sm bg-black/65 py-1 pl-2 pr-2 text-white">
          <StatusDot tone="ok" />
          With DLSS 5
        </div>
      </div>

      <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
        {caption} <span className="inline-block">{hint}</span>
      </p>

      <div role="tablist" aria-label="Which view is shown" className="mt-2 flex flex-wrap items-center gap-1.5">
        {SCENES.map((scene, index) => {
          const active = index === shown;
          return (
            <button
              key={scene.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => void show(index)}
              className={cn(
                "micro flex h-7 items-center rounded-md border px-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                active ? "border-line-strong bg-fill-hover text-foreground" : "border-line text-muted-foreground hover:border-line-strong hover:text-foreground",
              )}
            >
              {scene.name}
            </button>
          );
        })}
      </div>
    </>
  );
}
