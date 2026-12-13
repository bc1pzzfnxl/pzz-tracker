"use client"

// Vendored from Panelo UI (templates/panelo-admin/src/components/ui/slider.tsx), MIT.
// Adaptations: cn from @/lib/utils, an `aria-label` prop forwarded to the thumb
// (the bench labels every slider), surface tokens mapped to this project's
// (track bg-surface-subdued, fill bg-positive, thumb ring-focus), and the
// template's `data-horizontal:` classes made explicit — this SDK version sets
// `data-orientation`, not `data-horizontal`, so those utilities never applied
// and the track collapsed to zero size. Horizontal only, our only use.

import * as React from "react"
import { Slider as SliderPrimitive, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider"

import { cn } from "@/lib/utils"

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  onValueChange,
  onValueCommit,
  "aria-label": ariaLabel,
  ...props
}: Omit<React.ComponentProps<typeof SliderPrimitive<number[]>>, "onValueChange" | "onValueCommit"> & {
  onValueChange?: (value: number[]) => void
  onValueCommit?: (value: number[]) => void
}) {
  const _values = React.useMemo(
    () => (Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min, max]),
    [value, defaultValue, min, max],
  )

  return (
    <SliderPrimitive<number[]>
      data-slot="slider"
      defaultValue={value === undefined ? _values : undefined}
      value={value}
      min={min}
      max={max}
      onValueChange={(next) => onValueChange?.(next)}
      onValueCommit={(next) => onValueCommit?.(next)}
      className={cn("relative flex w-full touch-none items-center select-none data-disabled:opacity-50", className)}
      {...props}
    >
      {/* Stands in for Radix's root as the flex box the track grows in. */}
      <SliderControl className="flex w-full items-center">
        {/* ui-sdk places thumbs inside the track, so the clipping that rounds
            the range moves to an inner box of the same size. */}
        <SliderTrack data-slot="slider-track" className="relative h-1.5 w-full grow rounded-full bg-surface-subdued">
          <div className="absolute inset-0 overflow-hidden rounded-full">
            <SliderIndicator className="absolute h-full bg-positive select-none" render={<div data-slot="slider-range" />} />
          </div>
          {Array.from({ length: _values.length }, (_, index) => (
            <SliderThumb
              data-slot="slider-thumb"
              key={index}
              index={index}
              aria-label={ariaLabel}
              className="relative block size-4 shrink-0 rounded-full border border-border-sub bg-surface-white shadow-sm ring-focus/50 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-3 has-focus-visible:ring-3 has-focus-visible:outline-hidden active:ring-3 disabled:pointer-events-none disabled:opacity-50"
            />
          ))}
        </SliderTrack>
      </SliderControl>
    </SliderPrimitive>
  )
}

export { Slider }
