// Explicit UTC calendar days for the benchmark window. Dates are YYYY-MM-DD
// strings (the value of an <input type="date">) compared against daily UTC
// candles; runs slice the series at the selected end date and still keep
// pre-window candles for indicator warmup.

import type { Ohlc } from "./engine"

export interface DateRange {
  /** Inclusive UTC calendar day, YYYY-MM-DD. */
  start: string
  /** Inclusive UTC calendar day, YYYY-MM-DD. */
  end: string
}

/** Inclusive candle indices in the full loaded series. */
export interface WindowBounds {
  start: number
  end: number
}

/** At least 30 simulated days after max(window start, strategy warmup). */
export const MIN_WINDOW_DAYS = 30

/** Default range length: two years when the loaded series allows it. */
export const DEFAULT_WINDOW_DAYS = 730

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** UTC calendar day key for a candle timestamp. */
export function dayKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

function dayTime(day: string): number | null {
  if (!DATE_RE.test(day)) return null
  const time = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(time) ? time : null
}

/** First and last UTC days covered by the loaded candles. */
export function candleDayRange(candles: readonly Pick<Ohlc, "time">[]): { min: string; max: string } | null {
  if (candles.length === 0) return null
  let min = candles[0]!.time
  let max = candles[0]!.time
  for (const candle of candles) {
    if (candle.time < min) min = candle.time
    if (candle.time > max) max = candle.time
  }
  return { min: dayKey(min), max: dayKey(max) }
}

/** The range the bench opens on: the last two years of candles (or all of them). */
export function defaultDateRange(candles: readonly Pick<Ohlc, "time">[]): DateRange | null {
  if (candles.length === 0) return null
  const end = candles.length - 1
  const start = Math.max(0, end - (DEFAULT_WINDOW_DAYS - 1))
  return { start: dayKey(candles[start]!.time), end: dayKey(candles[end]!.time) }
}

/** Resolve inclusive UTC dates to inclusive candle indices. Invalid or
 *  non-overlapping dates return null instead of silently clamping to a
 *  different window. */
export function windowBounds(candles: readonly Pick<Ohlc, "time">[], range: DateRange): WindowBounds | null {
  if (candles.length === 0) return null
  const startMs = dayTime(range.start)
  const endMs = dayTime(range.end)
  if (startMs === null || endMs === null || startMs > endMs) return null

  let start = -1
  for (let i = 0; i < candles.length; i++) {
    if (candles[i]!.time >= startMs) {
      start = i
      break
    }
  }
  if (start < 0) return null

  let end = -1
  for (let i = candles.length - 1; i >= 0; i--) {
    if (candles[i]!.time <= endMs) {
      end = i
      break
    }
  }
  if (end < start) return null
  return { start, end }
}

/** The simulation start: the selected window start, floored at the strategy
 *  warmup so pre-window candles can warm indicators without letting either
 *  portfolio compound early. */
export function windowStartIndex(bounds: WindowBounds, warmup: number): number {
  return Math.max(bounds.start, warmup)
}

/** Whether the selected date range leaves at least 30 simulated days after the
 *  later of its start and the strategy warmup. */
export function fitsWindow(bounds: WindowBounds, warmup: number): boolean {
  return bounds.end + 1 - windowStartIndex(bounds, warmup) >= MIN_WINDOW_DAYS
}

/** Calendar days between the selected start day and the first simulated
 *  candle, i.e. how much of the requested range was consumed by warmup. */
export function skippedWarmupDays(selectedStart: string, firstSimulatedTime: number): number {
  const startMs = dayTime(selectedStart)
  if (startMs === null || !Number.isFinite(firstSimulatedTime)) return 0
  return Math.max(0, Math.round((firstSimulatedTime - startMs) / 86_400_000))
}
