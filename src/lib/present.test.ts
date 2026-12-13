import { describe, expect, test } from "bun:test"
import { candlesFor, heroRanges, netFlow, pnlSeries, spotMarkers, type Series } from "./present"
import type { ActivityEntry } from "@/lib/btc/activity"

const DAY = 86_400_000
/** 2026-11-08 12:00 UTC, so "today" is 2026-11-08 whatever the machine's zone. */
const NOW = Date.UTC(2026, 10, 8, 12)
const PRICE = 100_000
const BTC = 100_000_000

function flow(daysAgo: number, netSats: number): ActivityEntry {
  return {
    txid: `tx${daysAgo}-${netSats}`,
    direction: netSats >= 0 ? "in" : "out",
    netSats,
    timeMs: NOW - daysAgo * DAY,
    pending: false,
  }
}

describe("spotMarkers", () => {
  const from = NOW - 30 * DAY
  const to = NOW

  test("keeps the biggest moves inside the window, oldest first", () => {
    const markers = spotMarkers(
      [flow(20, 5_000), flow(10, 900_000), flow(5, -200_000), flow(2, 50_000)],
      from,
      to,
      3,
    )
    expect(markers.map((m) => m.sats)).toEqual([900_000, 200_000, 50_000])
    expect(markers.map((m) => m.direction)).toEqual(["in", "out", "in"])
  })
  test("a move's size is unsigned: direction carries the sign", () => {
    const [marker] = spotMarkers([flow(3, -700_000)], from, to)
    expect(marker).toEqual({ timeMs: NOW - 3 * DAY, direction: "out", sats: 700_000 })
  })
  test("drops what happened outside the visible window", () => {
    expect(spotMarkers([flow(200, 900_000)], from, to)).toEqual([])
    expect(spotMarkers([flow(60, 900_000)], from, to)).toEqual([])
  })
  test("drops pending entries, whose timestamp is the page load", () => {
    const pending: ActivityEntry = { ...flow(1, 900_000), pending: true }
    expect(spotMarkers([pending, flow(2, 10_000)], from, to)).toEqual([
      { timeMs: NOW - 2 * DAY, direction: "in", sats: 10_000 },
    ])
  })
  test("caps the number of badges", () => {
    const many = Array.from({ length: 8 }, (_, i) => flow(i + 1, 1_000 * (i + 1)))
    expect(spotMarkers(many, from, to, 4)).toHaveLength(4)
    expect(spotMarkers(many, from, to, 0)).toEqual([])
  })
})

describe("netFlow", () => {
  test("returns one point per day, oldest first, ending today", () => {
    const result = netFlow([], PRICE, 7, NOW)
    expect(result.points).toHaveLength(7)
    expect(result.points[0].date).toBe("2026-11-02")
    expect(result.points.at(-1)?.date).toBe("2026-11-08")
    expect(result.points.every((point) => point.value === 0)).toBe(true)
    expect(result.total).toBe(0)
    expect(result.latest).toBe(0)
    expect(result.sats).toBe(0)
  })

  test("defaults to a 365-day window", () => {
    expect(netFlow([], PRICE, undefined, NOW).points).toHaveLength(365)
  })

  test("accumulates each day's net at the given price", () => {
    const result = netFlow([flow(1, BTC), flow(3, 0.5 * BTC)], PRICE, 5, NOW)
    // 2026-11-04 .. 2026-11-08: +0.5 BTC on the 5th, +1 BTC on the 7th
    expect(result.points.map((point) => Math.round(point.value))).toEqual([0, 50_000, 50_000, 150_000, 150_000])
    expect(Math.round(result.total)).toBe(150_000)
    expect(Math.round(result.sats)).toBe(1.5 * BTC)
  })

  test("sums several entries on the same day", () => {
    const sameDay = [flow(2, 0.25 * BTC), { ...flow(2, 0.25 * BTC), txid: "other" }]
    const result = netFlow(sameDay, PRICE, 3, NOW)
    expect(result.points.map((point) => Math.round(point.value))).toEqual([50_000, 50_000, 50_000])
  })

  test("outflows pull the curve down", () => {
    const result = netFlow([flow(2, 2 * BTC), flow(1, -0.5 * BTC)], PRICE, 3, NOW)
    expect(result.points.map((point) => Math.round(point.value))).toEqual([200_000, 150_000, 150_000])
    expect(Math.round(result.sats)).toBe(1.5 * BTC)
  })

  test("ignores entries older than the window or after today", () => {
    const result = netFlow([flow(30, 5 * BTC), flow(-1, 9 * BTC), flow(1, BTC)], PRICE, 3, NOW)
    expect(Math.round(result.total)).toBe(100_000)
    expect(Math.round(result.sats)).toBe(BTC)
  })

  test("latest is today's own flow, not the running total", () => {
    const result = netFlow([flow(1, BTC), flow(0, 0.1 * BTC)], PRICE, 3, NOW)
    expect(Math.round(result.latest)).toBe(10_000)
    expect(Math.round(result.total)).toBe(110_000)
  })

  test("buckets by UTC day, not by local time", () => {
    // 2026-11-08T23:30Z and 2026-11-08T00:10Z are the same UTC day
    const late = { ...flow(0, BTC), timeMs: Date.UTC(2026, 10, 8, 23, 30) }
    const early = { ...flow(0, BTC), timeMs: Date.UTC(2026, 10, 8, 0, 10) }
    const result = netFlow([late, early], PRICE, 2, NOW)
    expect(Math.round(result.latest)).toBe(200_000)
    expect(result.points).toHaveLength(2)
  })
})

describe("pnlSeries", () => {
  /** One close a day for 400 days, a dollar higher each day, ending at PRICE. */
  const series: Series = Array.from({ length: 401 }, (_, i) => [NOW - (400 - i) * DAY, PRICE - (400 - i)])

  test("defaults to the last year", () => {
    const points = pnlSeries(series, BTC, 50_000)
    expect(points).toHaveLength(366)
    expect(points[0].date).toBe("2025-11-08")
    expect(points.at(-1)?.date).toBe("2026-11-08")
  })

  test("honours an explicit window", () => {
    expect(pnlSeries(series, BTC, 50_000, 30)).toHaveLength(31)
  })

  test("prices every day's sats and holds the cost basis flat", () => {
    const points = pnlSeries(series, BTC, 50_000)
    const last = points.at(-1)
    expect(last?.values.value).toBe(PRICE)
    expect(last?.values.cost).toBe(50_000)
    // the series rises $1 a day, so a year back the value is $366 lower
    expect(Math.round(points[0].values.value)).toBe(PRICE - 365)
    expect(points.every((point) => point.values.cost === 50_000)).toBe(true)
  })

  test("the value line is an equity curve: past days exclude later inflows", () => {
    // Holds 1 BTC today; 0.5 BTC arrived 10 days ago, so before that only 0.5 BTC.
    const points = pnlSeries(series, BTC, 50_000, 365, [flow(10, 0.5 * BTC)])
    const twentyDaysAgo = points.find((p) => p.date === new Date(NOW - 20 * DAY).toISOString().slice(0, 10))
    expect(Math.round(twentyDaysAgo?.values.value ?? 0)).toBe(Math.round(0.5 * (PRICE - 20)))
    expect(points.at(-1)?.values.value).toBe(PRICE)
  })

  test("an outflow means past days held more than today", () => {
    const points = pnlSeries(series, BTC, 50_000, 365, [flow(5, -0.25 * BTC)])
    const tenDaysAgo = points.find((p) => p.date === new Date(NOW - 10 * DAY).toISOString().slice(0, 10))
    expect(Math.round(tenDaysAgo?.values.value ?? 0)).toBe(Math.round(1.25 * (PRICE - 10)))
  })
})

describe("heroRanges", () => {
  const series: Series = Array.from({ length: 800 }, (_, i) => [NOW - (799 - i) * DAY, PRICE])

  test("adds an All range of monthly closes across the whole history", () => {
    const ranges = heroRanges(series, BTC)
    expect(ranges.map((r) => r.value)).toEqual(["week", "month", "year", "all"])
    const all = ranges.find((r) => r.value === "all")
    expect(all && all.bars.length).toBeGreaterThan(12)
    expect(all && all.bars.length).toBeLessThanOrEqual(60)
    // oldest first, newest last, every bar priced at today's sats
    expect(all?.bars.at(-1)?.value).toBe(PRICE)
  })

  test("every All bar carries its own month label, newest last", () => {
    const series: Series = Array.from({ length: 800 }, (_, i) => [NOW - (799 - i) * DAY, PRICE])
    const all = heroRanges(series, BTC).find((r) => r.value === "all")
    // The axis thins the labels on screen; the data keeps one per bar so the
    // tooltip can name the month it is quoting.
    expect(all?.bars.every((bar) => bar.label !== "")).toBe(true)
    expect(all?.bars.at(-1)?.label).toMatch(/^[A-Z][a-z]{2} \d{2}$/)
  })
})

describe("candlesFor", () => {
  const series: Series = Array.from({ length: 60 }, (_, i) => [NOW - (59 - i) * DAY, PRICE - (59 - i)])

  test("never invents wicks beyond the open/close body", () => {
    for (const candle of candlesFor(series, 30 * DAY)) {
      expect(candle.high).toBe(Math.max(candle.open, candle.close))
      expect(candle.low).toBe(Math.min(candle.open, candle.close))
    }
  })
})
