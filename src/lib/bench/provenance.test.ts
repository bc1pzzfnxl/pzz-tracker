import { describe, expect, test } from "bun:test"
import { describeProvenance, isStaleSeries, needsDayRevalidate } from "./provenance"
import type { Ohlc } from "./engine-types"

const last = Date.UTC(2026, 11, 29)
const now = Date.UTC(2026, 11, 30, 22, 10)
const candles: Ohlc[] = [
  { time: last - 86_400_000, open: 1, high: 1, low: 1, close: 1 },
  { time: last, open: 1, high: 1, low: 1, close: 1 },
]
const fetchedAt = now

describe("describeProvenance", () => {
  test("names Binance, its real OHLC candles, closed coverage, fetch time and cache state", () => {
    const copy = describeProvenance({ source: "binance", candles, fetchedAt, cache: "hit", at: fetchedAt + 1000 }, now)
    expect(copy.tone).toBe("normal")
    expect(copy.stale).toBe(false)
    expect(copy.notes).toBe("")
    expect(copy.text).toBe(
      "Source: Binance · daily OHLC candles · closed through Dec 29, 2026 · 2 candles · fetched Dec 30, 2026, 22:10 UTC (edge cache)",
    )
  })

  test("marks the mempool fallback and its flat OHLC as a warning", () => {
    const copy = describeProvenance({ source: "mempool", candles, fetchedAt, cache: "miss", at: fetchedAt }, now)
    expect(copy.tone).toBe("warning")
    expect(copy.text).toContain("Source: mempool · daily closes, flat OHLC (no wicks)")
    expect(copy.text).toContain("(fresh fetch)")
    expect(copy.notes).toContain("mempool fallback")
  })

  test("labels a refreshed response and falls back to the client load time when fetchedAt is absent", () => {
    const refreshed = describeProvenance({ source: "binance", candles, fetchedAt, cache: "bypass", at: fetchedAt }, now)
    expect(refreshed.text).toContain("(refreshed)")
    const legacy = describeProvenance({ source: "binance", candles, fetchedAt: null, cache: null, at: fetchedAt }, now)
    expect(legacy.text).toContain("loaded Dec 30, 2026, 22:10 UTC")
    expect(legacy.text).not.toContain("(")
  })

  test("warns when the latest closed candle is more than a day old", () => {
    const old: Ohlc[] = [
      { time: last - 86_400_000, open: 1, high: 1, low: 1, close: 1 },
      { time: Date.UTC(2026, 11, 20), open: 1, high: 1, low: 1, close: 1 },
    ]
    const copy = describeProvenance({ source: "binance", candles: old, fetchedAt, cache: "miss", at: fetchedAt }, now)
    expect(copy.tone).toBe("warning")
    expect(copy.stale).toBe(true)
    expect(copy.text).toContain("stale: latest closed candle over a day old")
    expect(copy.notes).toContain("is over a day old")
  })

  test("handles a series without candles", () => {
    const copy = describeProvenance({ source: "binance", candles: [], fetchedAt, cache: "miss", at: fetchedAt }, now)
    expect(copy.text).toContain("no candles")
    expect(copy.stale).toBe(false)
  })
})

describe("isStaleSeries", () => {
  test("accepts a candle that closed today and flags one older than a day plus grace", () => {
    expect(isStaleSeries(candles, now)).toBe(false)
    expect(isStaleSeries([{ time: last - 2 * 86_400_000 }], now)).toBe(true)
  })
})

describe("needsDayRevalidate", () => {
  test("is false on the same UTC day and true after the UTC day rolls over", () => {
    const entry = { fetchedAt, at: fetchedAt }
    expect(needsDayRevalidate(entry, Date.UTC(2026, 11, 30, 23, 59))).toBe(false)
    expect(needsDayRevalidate(entry, Date.UTC(2026, 11, 31, 0, 1))).toBe(true)
  })
})
