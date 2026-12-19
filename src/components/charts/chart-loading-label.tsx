"use client";

import { m, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { ShimmeringText } from "../shimmering-text";
import {
  LINE_LOADING_PULSE_EASE,
  LOADING_LABEL_EXIT_S,
  LOADING_LABEL_EXIT_Y_PX,
} from "./line-loading-timing";

export interface ChartLoadingLabelProps {
  /** Label shown centered over the chart. */
  text?: string;
  className?: string;
  /** Animate down, fade, and blur during loading → ready handoff. */
  exiting?: boolean;
}

export function ChartLoadingLabel({
  text = "Loading",
  className,
  exiting = false,
}: ChartLoadingLabelProps) {
  const prefersReducedMotion = useReducedMotion();

  if (!text.trim()) {
    return null;
  }

  return (
    <m.div
      // Reduced motion: fade opacity only, with no vertical movement or blur.
      animate={
        prefersReducedMotion
          ? { opacity: exiting ? 0 : 1 }
          : {
              y: exiting ? LOADING_LABEL_EXIT_Y_PX : 0,
              opacity: exiting ? 0 : 1,
              filter: exiting ? "blur(2px)" : "blur(0px)",
            }
      }
      aria-live="polite"
      className={cn(
        "pointer-events-none absolute inset-0 flex items-center justify-center",
        className
      )}
      initial={false}
      role="status"
      transition={
        prefersReducedMotion
          ? { duration: 0.18, ease: [...LINE_LOADING_PULSE_EASE] }
          : {
              duration: LOADING_LABEL_EXIT_S,
              ease: [...LINE_LOADING_PULSE_EASE],
            }
      }
    >
      <ShimmeringText
        className="whitespace-nowrap font-medium text-sm tracking-normal [--color:var(--muted-foreground)]"
        text={text}
      />
    </m.div>
  );
}

export default ChartLoadingLabel;
