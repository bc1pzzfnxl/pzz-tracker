"use client"

// Shared chart legend: keep every plot's series key on the same list rhythm
// while callers only pass the label and the colour swatch classes.

import * as React from "react"

import { cn } from "@/lib/utils"

export interface ChartLegendItem {
  label: string
  /** Tailwind classes for the swatch, e.g. "size-2 rounded-full bg-accent". */
  swatch: string
  /** Optional custom swatch element; overrides the class swatch when present. */
  mark?: React.ReactNode
}

function ChartLegend({
  items,
  className,
  ...props
}: Omit<React.ComponentProps<"ul">, "children"> & { items: ChartLegendItem[] }) {
  if (items.length === 0) return null
  return (
    <ul
      data-slot="chart-legend"
      className={cn(
        "mb-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 typo-label-01-regular text-fg-normal",
        className,
      )}
      {...props}
    >
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.mark ?? <span aria-hidden="true" className={cn("shrink-0", item.swatch)} />}
          {item.label}
        </li>
      ))}
    </ul>
  )
}

export { ChartLegend }
