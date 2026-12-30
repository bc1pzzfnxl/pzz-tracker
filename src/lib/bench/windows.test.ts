import { describe, expect, test } from "bun:test"
import {
  candleDayRange,
  dayKey,
  defaultDateRange,
  fitsWindow,
  skippedWarmupDays,
  windowBounds,
  windowStartIndex,
} from "./windows"

const DAY = 86_400_000
const ORIGIN = Date.UTC(2024, 0, 1)

function candles(count: number) {
  return Array.from({ length: count }, (_, index) => ({ time: ORIGIN + index * DAY }))
}

function yearsRange(list: ReturnType<typeof candles>, years: number) {
  const start = Math.max(0, list.length - Math.round(years * 365))
  return { start: dayKey(list[start]!.time), end: dayKey(list[list.length - 1]!.time) }
}

describe("bench date ranges", () => {
  test("days are UTC calendar keys and the calendar follows the loaded candles", () => {
    const list = candles(10)
    expect(dayKey(list[0]!.time)).toBe("2024-01-01")
    expect(candleDayRange(list)).toEqual({ min: "2024-01-01", max: "2024-01-10" })
    expect(candleDayRange([])).toBeNull()
  })

  test("opens on the last two years of candles, or all of them when shorter", () => {
    const wide = candles(1500)
    expect(defaultDateRange(wide)).toEqual(yearsRange(wide, 2))
    const short = candles(100)
    expect(defaultDateRange(short)).toEqual({ start: "2024-01-01", end: "2024-04-09" })
    expect(defaultDateRange([])).toBeNull()
  })

  test("resolves inclusive dates to inclusive candle indices", () => {
    const list = candles(1500)
    expect(windowBounds(list, { start: "2024-01-11", end: "2024-04-19" })).toEqual({ start: 10, end: 109 })
    // Dates before/after the loaded history clamp to the outer candles.
    expect(windowBounds(list, { start: "2000-01-01", end: "2030-01-01" })).toEqual({ start: 0, end: 1499 })
    // A date range with no overlap, reversed dates, or malformed dates is invalid.
    expect(windowBounds(list, { start: "2030-01-01", end: "2030-02-01" })).toBeNull()
    expect(windowBounds(list, { start: "2024-06-01", end: "2024-01-01" })).toBeNull()
    expect(windowBounds(list, { start: "not-a-date", end: "2024-01-01" })).toBeNull()
    expect(windowBounds([], { start: "2024-01-01", end: "2024-01-02" })).toBeNull()
  })

  test("keeps pre-window candles for warmup but floors the simulation start", () => {
    const list = candles(1500)
    const bounds = windowBounds(list, yearsRange(list, 2))!
    expect(windowStartIndex(bounds, 55)).toBe(770)
    expect(windowStartIndex(bounds, 1399)).toBe(1399)
    expect(windowStartIndex({ start: 40, end: 1499 }, 20)).toBe(40)
  })

  test("skippedWarmupDays reports the days between the selected start and the first simulated candle", () => {
    const list = candles(1500)
    expect(skippedWarmupDays("2024-01-01", list[55]!.time)).toBe(55)
    expect(skippedWarmupDays("2024-01-01", list[0]!.time)).toBe(0)
    expect(skippedWarmupDays("not-a-date", list[3]!.time)).toBe(0)
    expect(skippedWarmupDays("2024-01-10", list[3]!.time)).toBe(0)
  })

  test("needs at least 30 simulated days after the later of the window start and warmup", () => {
    expect(fitsWindow({ start: 0, end: 29 }, 0)).toBe(true)
    expect(fitsWindow({ start: 0, end: 28 }, 0)).toBe(false)
    expect(fitsWindow({ start: 0, end: 110 }, 80)).toBe(true)
    expect(fitsWindow({ start: 0, end: 108 }, 80)).toBe(false)
    // 200W warmup on a two-year range still leaves the full simulated window.
    expect(fitsWindow({ start: 770, end: 1499 }, 1399)).toBe(true)
  })
})
