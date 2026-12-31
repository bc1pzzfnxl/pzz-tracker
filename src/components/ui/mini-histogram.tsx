"use client"

// Compact labelled histogram used by wallet tiles: small bars in a fixed
// height strip, one label under each bucket, and a screen-reader sentence.

import * as React from "react"

export interface MiniHistogramBucket {
  label: string
  count: number
}

function MiniHistogram({
  buckets,
  maxHeight = 30,
  minHeight = 2,
  minNonEmptyHeight = 6,
  srLabel,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  buckets: MiniHistogramBucket[]
  maxHeight?: number
  minHeight?: number
  minNonEmptyHeight?: number
  srLabel?: string
}) {
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count))
  return (
    <div data-slot="mini-histogram" className={className} {...props}>
      <div className="flex h-12 items-end gap-2" aria-hidden>
        {buckets.map((bucket) => (
          <div key={bucket.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="typo-label-01-regular tabular-nums text-fg-soft">
              {bucket.count > 0 ? bucket.count : ""}
            </span>
            <div
              className="w-full rounded-t-md bg-data/80"
              style={{
                height: `${Math.max(bucket.count > 0 ? minNonEmptyHeight : minHeight, (bucket.count / max) * maxHeight)}px`,
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2" aria-hidden>
        {buckets.map((bucket) => (
          <p key={bucket.label} className="typo-label-01-regular min-w-0 flex-1 truncate text-center text-fg-soft">
            {bucket.label}
          </p>
        ))}
      </div>
      {srLabel ? <span className="sr-only">{srLabel}</span> : null}
    </div>
  )
}

export { MiniHistogram }
