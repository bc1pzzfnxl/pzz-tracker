"use client"

import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import * as React from "react"

import { useIsomorphicLayoutEffect, useReducedMotion } from "@/hooks/use-chart-motion"
import { useControllableState } from "@/hooks/use-controllable-state"
import { cn } from "@/lib/utils"

type ChartSegmentedControlItem = {
  value: string
  label: React.ReactNode
  /** Required when `label` is an icon. */
  "aria-label"?: string
  disabled?: boolean
}

type ChartSegmentedControlProps = Omit<React.ComponentProps<"div">, "defaultValue" | "dir" | "onChange"> & {
  items: ChartSegmentedControlItem[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  /** Figma Type: "default" (14px corners, soft grey labels) or "rounded" (pill, darker labels). */
  variant?: "default" | "rounded"
  /**
   * Figma State: "text" segments share the width; "icon" segments are 56px wide and the control hugs them; "fit"
   * segments hug their labels (16px padding) and the control hugs them.
   */
  size?: "text" | "icon" | "fit"
  /** Slide duration in ms. High-frequency controls (global nav) want it shorter than chart ranges. */
  duration?: number
}

/**
 * The Keitoto "Segment Control" (Week / Month / Year). One segment is always selected; the white thumb glides to it
 * with a composited transform animation (WAAPI), so the slide keeps running while a pane switch paints. Arrow keys
 * move between segments (Radix ToggleGroup).
 */
function ChartSegmentedControl({
  items,
  value: valueProp,
  defaultValue,
  onValueChange,
  variant = "default",
  size = "text",
  duration = 200,
  className,
  ...props
}: ChartSegmentedControlProps) {
  const [value, setValue] = useControllableState({ value: valueProp, defaultValue: defaultValue ?? items[0]?.value ?? "", onChange: onValueChange })
  const index = items.findIndex((item) => item.value === value)
  const count = Math.max(items.length, 1)
  const fit = size === "fit"
  const root = React.useRef<HTMLDivElement>(null)
  const thumb = React.useRef<HTMLSpanElement>(null)
  const lastIndex = React.useRef(index)
  const running = React.useRef<Animation | null>(null)
  const reduced = useReducedMotion()

  React.useEffect(
    () => () => {
      running.current?.cancel()
    },
    [],
  )

  // The thumb is positioned by CSS (so the server render is already right); a change glides it from where it was.
  // Only `transform` animates, through WAAPI, so the slide stays on the compositor while the page paints the next
  // pane. Segments of different widths ("fit") keep their own thumb: the arriving pill stretches from the old box
  // (translate + scaleX from its left edge) instead of animating `width`, which would reflow and repaint on the main
  // thread every frame.
  useIsomorphicLayoutEffect(() => {
    const from = lastIndex.current
    lastIndex.current = index
    if (reduced || from === index || from < 0 || index < 0) return
    const ease = "cubic-bezier(0.23, 1, 0.32, 1)"
    const settle = (animation: Animation) => {
      running.current = animation
      animation.addEventListener("finish", () => {
        animation.cancel()
        if (running.current === animation) running.current = null
      })
    }
    if (fit) {
      const segments = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-slot="chart-segmented-control-item"]') ?? [])
      const before = segments[from]
      const after = segments[index]
      const next = after?.querySelector<HTMLElement>('[data-slot="chart-segmented-control-thumb"]')
      const prev = before?.querySelector<HTMLElement>('[data-slot="chart-segmented-control-thumb"]')
      if (!before || !after || !next || !prev) return
      running.current?.cancel()
      const fromBox = prev.getBoundingClientRect()
      const toBox = next.getBoundingClientRect()
      if (toBox.width <= 0) return
      const dx = fromBox.left - toBox.left
      const sx = fromBox.width / toBox.width
      settle(
        next.animate(
          [
            { transform: `translateX(${dx}px) scaleX(${sx})` },
            { transform: "translateX(0) scaleX(1)" },
          ],
          { duration, easing: ease },
        ),
      )
      return
    }
    const el = thumb.current
    if (!el) return
    // A click mid-glide continues from where the pill is now: read the live transform before replacing the animation.
    let inFlight = 0
    const live = getComputedStyle(el).transform
    if (live && live !== "none") inFlight = new DOMMatrixReadOnly(live).m41
    running.current?.cancel()
    settle(
      el.animate(
        [
          { transform: `translateX(${(from - index) * el.offsetWidth + inFlight}px)` },
          { transform: "translateX(0)" },
        ],
        { duration, easing: ease },
      ),
    )
  }, [index, reduced, fit, duration])

  const rounded = variant === "rounded"
  return (
    <ToggleGroupPrimitive.Root
      ref={root}
      type="single"
      value={value}
      onValueChange={(next) => next && setValue(next)}
      data-slot="chart-segmented-control"
      data-variant={variant}
      className={cn(
        "relative flex items-center p-px",
        rounded ? "rounded-full bg-surface-base" : "rounded-[14px] bg-surface-disable",
        (size === "icon" || fit) && "w-fit",
        className,
      )}
      {...props}
    >
      {!fit && index >= 0 && (
        <span
          ref={thumb}
          aria-hidden
          data-slot="chart-segmented-control-thumb"
          className={cn(
            "pointer-events-none absolute inset-y-px bg-surface-white shadow-[0_1px_2px_var(--thumb-shadow),0_0_0_1px_var(--border-soft)]",
            rounded ? "rounded-full" : "rounded-xl",
          )}
          style={{ left: `calc(1px + ${index} * (100% - 2px) / ${count})`, width: `calc((100% - 2px) / ${count})` }}
        />
      )}
      {items.map((item) => (
        <ToggleGroupPrimitive.Item
          key={item.value}
          value={item.value}
          aria-label={item["aria-label"]}
          disabled={item.disabled}
          data-slot="chart-segmented-control-item"
          className={cn(
            "group/segment relative flex items-center justify-center rounded-xl py-[9px] whitespace-nowrap outline-none transition-colors duration-200",
            "typo-label-03-medium data-[state=on]:typo-label-03-semibold data-[state=on]:text-fg-loud",
            "focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-50",
            rounded ? "text-fg-normal data-[state=off]:hover:text-fg-loud" : "text-fg-soft data-[state=off]:hover:text-fg-normal",
            size === "icon" ? "w-14 px-5" : fit ? "shrink-0 px-3 sm:px-4" : "min-w-0 flex-1 px-2 sm:px-4",
            fit && (rounded ? "rounded-full" : "rounded-xl"),
          )}
        >
          {fit ? (
            <>
              <span
                aria-hidden
                data-slot="chart-segmented-control-thumb"
                className={cn(
                  "pointer-events-none absolute inset-y-0 left-0 w-full origin-left bg-surface-white opacity-0 shadow-[0_1px_2px_var(--thumb-shadow),0_0_0_1px_var(--border-soft)] group-data-[state=on]/segment:opacity-100",
                  rounded ? "rounded-full" : "rounded-xl",
                )}
              />
              {/* hug-w: whole-pixel widths, like Figma's text boxes */}
              <span className="hug-w relative flex items-center">{item.label}</span>
            </>
          ) : (
            item.label
          )}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  )
}

export { ChartSegmentedControl, type ChartSegmentedControlItem, type ChartSegmentedControlProps }
