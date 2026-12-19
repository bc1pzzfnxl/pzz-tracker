"use client";

import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const PULSE_MIN_OPACITY = 0.55;

export type ShimmeringTextProps = Omit<
  ComponentProps<typeof m.span>,
  "children"
> & {
  /** The text to render with the pulsing loading effect. */
  text: string;
  /**
   * Duration in seconds for one opacity pulse cycle.
   * @defaultValue 1.5
   */
  duration?: number;
  /**
   * Pause the pulse (e.g. when the loading label leaves the viewport).
   * @defaultValue false
   */
  paused?: boolean;
  /**
   * Legacy alias for `paused`.
   * @defaultValue false
   */
  isStopped?: boolean;
};

export function ShimmeringText({
  text,
  duration = 1.5,
  isStopped = false,
  paused = false,
  className,
  style,
  ...props
}: ShimmeringTextProps) {
  const reducedMotion = useReducedMotion();
  const stopped = isStopped || paused || reducedMotion === true;

  // Loading label pulse: opacity is compositor-friendly, unlike a clipped
  // gradient whose background-position repaints the text every frame. Stopped
  // and reduced-motion states hold the text at full opacity.
  return (
    <LazyMotion features={domAnimation}>
      <m.span
        animate={
          stopped
            ? { opacity: 1 }
            : { opacity: [PULSE_MIN_OPACITY, 1, PULSE_MIN_OPACITY] }
        }
        className={cn(
          "inline-block select-none whitespace-nowrap leading-none",
          "[--color:var(--muted-foreground)]",
          className
        )}
        initial={{ opacity: stopped ? 1 : PULSE_MIN_OPACITY }}
        style={{
          color: "var(--color)",
          ...style,
        }}
        transition={
          stopped
            ? { duration: duration * 0.5, ease: "easeOut" }
            : {
                duration,
                ease: "easeInOut",
                repeat: Number.POSITIVE_INFINITY,
                repeatType: "loop",
              }
        }
        {...props}
      >
        {text}
      </m.span>
    </LazyMotion>
  );
}
