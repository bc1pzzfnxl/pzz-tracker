"use client"

import { InfoTip } from "@/components/ui/info-tip"
import type { DateRange } from "@/lib/bench/windows"

interface DateRangeFieldProps {
  label: string
  hint: string
  value: DateRange
  min: string
  max: string
  onChange: (value: DateRange) => void
}

const INPUT_CLASS =
  "h-9 w-full min-w-0 rounded-full border border-border-soft bg-surface-white px-2.5 typo-label-02-medium tabular-nums text-fg-loud outline-none transition-[border-color,box-shadow] duration-150 ease-out pointer-fine:hover:border-border-sub focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:text-[16px]"

/** Two native date inputs: inclusive UTC start/end days for the bench range.
 *  Keeping the pair in order means a date change can never submit an empty or
 *  reversed window; the calendar bounds come from the loaded candle series. */
export function DateRangeField({ label, hint, value, min, max, onChange }: DateRangeFieldProps) {
  const change = (part: "start" | "end", next: string) => {
    if (!next) return
    if (part === "start") {
      onChange({ start: next, end: next > value.end ? next : value.end })
    } else {
      onChange({ start: next < value.start ? next : value.start, end: next })
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1">
        <span className="typo-label-02-medium text-fg-normal">{label}</span>
        <InfoTip label={label}>{hint}</InfoTip>
      </div>
      <div className="mt-2 grid min-w-0 grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="typo-label-01-regular text-fg-normal">From</span>
          <input
            type="date"
            aria-label={`${label} start date`}
            value={value.start}
            min={min}
            max={max}
            onChange={(event) => change("start", event.target.value)}
            className={INPUT_CLASS}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="typo-label-01-regular text-fg-normal">To</span>
          <input
            type="date"
            aria-label={`${label} end date`}
            value={value.end}
            min={min}
            max={max}
            onChange={(event) => change("end", event.target.value)}
            className={INPUT_CLASS}
          />
        </label>
      </div>
    </div>
  )
}
