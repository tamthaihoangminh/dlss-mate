import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface SkeletonProps {
  className?: string;
  style?: CSSProperties;
}

/** A soft block in the place of content that is still loading. */
export function Skeleton({ className, style }: SkeletonProps) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded bg-fill", className)} style={style} />;
}
