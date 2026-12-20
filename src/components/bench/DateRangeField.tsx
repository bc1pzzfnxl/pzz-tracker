"use client"

import { InfoTip } from "@/components/ui/info-tip"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { DateRange } from "@/lib/bench/windows"

interface DateRangeFieldProps {
  label: string
  hint: string
  value: DateRange
  min: string
  max: string
  onChange: (value: DateRange) => void
}

const DATE_INPUT_CLASS =
  "rounded-full border-border-soft bg-surface-white px-2.5 tabular-nums hover:border-border-sub focus-visible:border-accent"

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
        <Field className="min-w-0 gap-1">
          <FieldLabel>From</FieldLabel>
          <Input
            type="date"
            aria-label={`${label} start date`}
            value={value.start}
            min={min}
            max={max}
            onChange={(event) => change("start", event.target.value)}
            className={DATE_INPUT_CLASS}
          />
        </Field>
        <Field className="min-w-0 gap-1">
          <FieldLabel>To</FieldLabel>
          <Input
            type="date"
            aria-label={`${label} end date`}
            value={value.end}
            min={min}
            max={max}
            onChange={(event) => change("end", event.target.value)}
            className={DATE_INPUT_CLASS}
          />
        </Field>
      </div>
    </div>
  )
}
