"use client"

// Horizontal share bar used by the allocation ledger and any proportional
// summary: one segment per visible item, sized by its exact share.

import * as React from "react"

import { cn } from "@/lib/utils"

export interface ShareBarSegment {
  key: string
  share: number
  color: string
}

function ShareBar({
  segments,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & { segments: ShareBarSegment[] }) {
  return (
    <div
      data-slot="share-bar"
      aria-hidden
      className={cn("flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-surface-soft", className)}
      {...props}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          className="h-full first:rounded-l-full last:rounded-r-full"
          style={{ width: `${segment.share}%`, backgroundColor: segment.color }}
        />
      ))}
    </div>
  )
}

export { ShareBar }
