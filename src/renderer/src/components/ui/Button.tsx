import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Shimmer } from "./Shimmer";

const button = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium outline-none select-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-primary bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
        secondary: "border-line-strong bg-transparent text-foreground hover:bg-fill active:bg-fill-hover",
        ghost: "border-transparent bg-transparent text-muted-foreground hover:bg-fill hover:text-foreground",
        accent: "border-accent bg-accent text-accent-foreground hover:bg-accent/90 active:bg-accent/80",
        danger: "border-danger bg-danger text-white hover:bg-danger/90 active:bg-danger/80",
        "danger-text": "border-danger/40 bg-transparent text-danger-text hover:bg-danger/10",
      },
      size: {
        default: "h-7 px-3 text-[13px]",
        large: "h-10 px-4 text-[13px]",
        icon: "h-7 w-7 px-0",
      },
    },
    defaultVariants: { variant: "secondary", size: "default" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof button> & {
  /** While set, the button cannot be pressed and shows this word in text that shimmers.
   * It stays as readable as it was, so nobody has to squint at what is happening. */
  busy?: string;
};

/** A button: a rectangle with sharp corners. There are two kinds in view at most, one filled
 * (`primary`) and one outlined (`secondary`).
 *
 * Every button is 28 px tall, the same as the fields and the lists it stands in, so one line of
 * controls is one line. In the 40 px header of a card that leaves 6 px between its outline and the
 * lines above and below it. The only taller one is `large`, for the one button the welcome page
 * leads with. */
export function Button({ className, variant, size, type = "button", busy, disabled, children, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={busy !== undefined ? true : undefined}
      disabled={disabled || busy !== undefined}
      className={cn(button({ variant, size }), busy !== undefined && "disabled:opacity-100", className)}
      {...props}
    >
      {busy !== undefined ? <Shimmer>{busy}</Shimmer> : children}
    </button>
  );
}
