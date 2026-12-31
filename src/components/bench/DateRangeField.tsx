"use client"

import * as React from "react"
import { CalendarRange, ChevronDown } from "lucide-react"
import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
  DatePicker,
  DatePickerContent,
  DatePickerPreset,
  DatePickerTrigger,
  type DatePickerValue,
} from "@/components/ui/date-picker"
import { InfoTip } from "@/components/ui/info-tip"
import { APP_LOCALE } from "@/lib/locale"
import { formatDay } from "@/lib/chart-format"
import type { DateRange } from "@/lib/bench/windows"

interface DateRangeFieldProps {
  label: string
  hint: string
  value: DateRange
  min: string
  max: string
  onChange: (value: DateRange) => void
}

const DAY_MS = 86_400_000
const SHORT_DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }
const LONG_DAY: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", year: "numeric" }

function shiftDay(day: string, days: number): string {
  const time = Date.parse(`${day}T00:00:00Z`)
  if (!Number.isFinite(time)) return day
  return new Date(time + days * DAY_MS).toISOString().slice(0, 10)
}

function clampDay(day: string, min: string, max: string): string {
  if (min && day < min) return min
  if (max && day > max) return max
  return day
}

/** A single pill trigger opening a styled range calendar: inclusive UTC start
 *  and end days bounded by the loaded candle series, with quick presets.
 *  Picking the second day commits the range; presets commit in one click. */
export function DateRangeField({ label, hint, value, min, max, onChange }: DateRangeFieldProps) {
  const [open, setOpen] = React.useState(false)
  const [month, setMonth] = React.useState(() => value.end.slice(0, 7))

  // Re-sync the displayed month whenever the range changes from outside
  // (reset, profile switch, preset) so reopening lands on the selected end.
  React.useEffect(() => {
    if (!open) setMonth(value.end.slice(0, 7))
  }, [value.end, open])

  const presets = React.useMemo(() => {
    if (!min || !max || min > max) return []
    const all: Array<{ label: string; value: [string, string] }> = [
      { label: "Last year", value: [clampDay(shiftDay(max, -364), min, max), max] },
      { label: "Last 2 years", value: [clampDay(shiftDay(max, -729), min, max), max] },
      { label: "All dates", value: [min, max] },
    ]
    return all.filter((preset) => preset.value[0] < preset.value[1])
  }, [min, max])

  const changeOpen = (next: boolean) => {
    if (next) setMonth(value.end.slice(0, 7))
    setOpen(next)
  }

  const onValueChange = (next: DatePickerValue) => {
    if (!Array.isArray(next)) return
    const [start, end] = next
    if (typeof start === "string" && typeof end === "string" && start <= end) {
      onChange({ start, end })
    }
  }

  const shortRange = `${formatDay(value.start, SHORT_DAY)} – ${formatDay(value.end, SHORT_DAY)}`
  const longRange = `${formatDay(value.start, LONG_DAY)} to ${formatDay(value.end, LONG_DAY)}`

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1">
        <span className="typo-label-02-medium text-fg-normal">{label}</span>
        <InfoTip label={label}>{hint}</InfoTip>
      </div>
      <div className="mt-2">
        <DatePicker
          mode="range"
          locale={APP_LOCALE}
          value={[value.start, value.end]}
          onValueChange={onValueChange}
          min={min}
          max={max}
          open={open}
          onOpenChange={changeOpen}
          month={month}
          onMonthChange={(next) => setMonth(next)}
          weekStartsOn={1}
          weekdayFormat="two-letter"
          monthFormat="short"
        >
          <DatePickerTrigger aria-label={`${label}: ${longRange}. Choose dates`}>
            <span className="flex min-w-0 items-center gap-2">
              <CalendarRange aria-hidden size={14} strokeWidth={2} className="shrink-0 text-fg-normal" />
              <span className="truncate tabular-nums">{shortRange}</span>
            </span>
            <ChevronDown
              aria-hidden
              size={14}
              strokeWidth={2}
              className="shrink-0 text-fg-normal transition-transform duration-150 ease-out group-data-open:rotate-180 motion-reduce:transition-none"
            />
          </DatePickerTrigger>
          <DatePickerContent side="bottom" align="start" sideOffset={8} collisionPadding={12}>
            <div className="flex items-center justify-between gap-1">
              <CalendarPrevious aria-label="Previous month" />
              <div className="flex min-w-0 items-center gap-1">
                <CalendarMonthSelect aria-label="Month" />
                <CalendarYearSelect aria-label="Year" />
              </div>
              <CalendarNext aria-label="Next month" />
            </div>
            <CalendarHeading className="sr-only" />
            <CalendarGrid>
              <CalendarWeekdays>
                {(index) => <CalendarWeekday index={index} />}
              </CalendarWeekdays>
              <CalendarWeeks>
                {(cell) => <CalendarDay value={cell.date} />}
              </CalendarWeeks>
            </CalendarGrid>
            {presets.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border-soft pt-2">
                {presets.map((preset) => (
                  <DatePickerPreset key={preset.label} value={preset.value}>
                    {preset.label}
                  </DatePickerPreset>
                ))}
              </div>
            ) : null}
          </DatePickerContent>
        </DatePicker>
      </div>
    </div>
  )
}
