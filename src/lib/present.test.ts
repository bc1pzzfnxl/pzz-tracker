import { describe, expect, test } from "bun:test"
import {
  ALLOCATION_COLORS,
  ALLOCATION_OTHERS_COLOR,
  allocationClasses,
  candlesFor,
  heroChange,
  heroRanges,
  netFlow,
  pnlSeries,
  priceMove,
  spotMarkers,
  type PortfolioRange,
  type Series,
} from "./present"
import type { ActivityEntry } from "@/lib/btc/activity"
import type { AllocationRow } from "@/lib/btc/portfolio"
import type { Spot } from "@/lib/mempool"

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
  test("keeps every move in the window by default, oldest first", () => {
    const many = Array.from({ length: 8 }, (_, i) => flow(i + 1, 1_000 * (i + 1)))
    const markers = spotMarkers(many, from, to)
    expect(markers).toHaveLength(8)
    expect(markers.map((m) => m.timeMs)).toEqual([...markers.map((m) => m.timeMs)].sort((a, b) => a - b))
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

  test("returns the full series when no days are given", () => {
    const points = pnlSeries(series, BTC, 50_000)
    expect(points).toHaveLength(401)
    expect(points[0].date).toBe(new Date(NOW - 400 * DAY).toISOString().slice(0, 10))
    expect(points.at(-1)?.date).toBe("2026-11-08")
  })

  test("starts at the earliest activity's UTC day when no days are given", () => {
    const points = pnlSeries(series, BTC, 50_000, undefined, [flow(3, 0.1 * BTC), flow(10, 0.5 * BTC)])
    expect(points).toHaveLength(11)
    expect(points[0].date).toBe(new Date(NOW - 10 * DAY).toISOString().slice(0, 10))
    expect(points.at(-1)?.date).toBe("2026-11-08")
  })

  test("falls back to the full series when days is non-finite", () => {
    expect(pnlSeries(series, BTC, 50_000, Number.NaN)).toHaveLength(401)
    expect(pnlSeries(series, BTC, 50_000, Number.POSITIVE_INFINITY)).toHaveLength(401)
  })

  test("honours an explicit window", () => {
    expect(pnlSeries(series, BTC, 50_000, 30)).toHaveLength(31)
  })

  test("prices every day's sats and holds the cost basis flat", () => {
    const points = pnlSeries(series, BTC, 50_000)
    const last = points.at(-1)
    expect(last?.values.value).toBe(PRICE)
    expect(last?.values.cost).toBe(50_000)
    // the series rises $1 a day, so 400 days back the value is $400 lower
    expect(Math.round(points[0].values.value)).toBe(PRICE - 400)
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
    // oldest first, newest last, every bar priced at today's sats
    expect(all?.bars.at(-1)?.value).toBe(PRICE)
  })

  test("All keeps more than 60 monthly bars for a long history", () => {
    const long: Series = Array.from({ length: 84 }, (_, i) => [Date.UTC(2019, i, 15), PRICE])
    const all = heroRanges(long, BTC).find((r) => r.value === "all")
    expect(all?.bars).toHaveLength(84)
    expect(all?.bars[0]?.label).toMatch(/^[A-Z][a-z]{2} \d{2}$/)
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

describe("priceMove", () => {
  const spot = { time: NOW, USD: 105, EUR: 96, GBP: 84, CAD: 141, CHF: 92, AUD: 158, JPY: 15_800 } satisfies Spot

  test("takes the last history point at or before 24 h ago", () => {
    const history: Series = [
      [NOW - 3 * DAY, 90],
      [NOW - DAY, 100],
      [NOW - 12 * 3_600_000, 102],
      [NOW, 104],
    ]
    const move = priceMove(spot, "USD", history, NOW)
    expect(move.price).toBe(105)
    expect(move.previous).toBe(100)
    expect(move.percent).toBeCloseTo(5, 10)
  })

  test("the 24 h boundary itself is included", () => {
    const history: Series = [
      [NOW - 2 * DAY, 80],
      [NOW - DAY, 100],
      [NOW - 3_600_000, 102],
    ]
    expect(priceMove(spot, "USD", history, NOW).previous).toBe(100)
  })

  test("uses the currency's own quote", () => {
    const move = priceMove(spot, "EUR", [[NOW - DAY, 96]], NOW)
    expect(move.price).toBe(96)
    expect(move.previous).toBe(96)
    expect(move.percent).toBe(0)
  })

  test("falls back to the earliest point when history is younger than a day", () => {
    const history: Series = [
      [NOW - 12 * 3_600_000, 80],
      [NOW - 3_600_000, 90],
    ]
    const move = priceMove(spot, "USD", history, NOW)
    expect(move.previous).toBe(80)
    expect(move.percent).toBeCloseTo((105 / 80 - 1) * 100, 10)
  })

  test("empty history keeps the current price as previous, so the move is flat", () => {
    expect(priceMove(spot, "USD", [], NOW)).toEqual({ price: 105, previous: 105, percent: 0 })
  })

  test("no quote and a zero previous price never divide by zero", () => {
    expect(priceMove(null, "USD", [[NOW - DAY, 100]], NOW)).toEqual({ price: 0, previous: 100, percent: -100 })
    expect(priceMove(spot, "USD", [[NOW - DAY, 0]], NOW)).toEqual({ price: 105, previous: 0, percent: 0 })
    expect(priceMove(null, "USD", [], NOW)).toEqual({ price: 0, previous: 0, percent: 0 })
  })
})

describe("heroChange", () => {
  const ranges: PortfolioRange[] = [
    { value: "week", label: "Week", changeLabel: "Last 7 d", bars: [{ label: "a", value: 100 }, { label: "b", value: 120 }] },
    { value: "month", label: "Month", changeLabel: "Last 5 w", bars: [{ label: "a", value: 200 }, { label: "b", value: 150 }] },
    { value: "year", label: "Year", changeLabel: "Last 12 mo", bars: [{ label: "a", value: 50 }, { label: "b", value: 75 }] },
    { value: "all", label: "All", changeLabel: "Since start", bars: [{ label: "a", value: 10 }, { label: "b", value: 11 }] },
  ]

  test("uses the first and last bar of the selected range", () => {
    expect(heroChange(ranges, "week", BTC, PRICE, 90)).toEqual({ amount: 20, percent: 20, label: "Last 7 d" })
    const down = heroChange(ranges, "month", BTC, PRICE, 90)
    expect(down.amount).toBe(-50)
    expect(down.percent).toBeCloseTo(-25, 10)
    expect(down.label).toBe("Last 5 w")
  })

  test("every range carries its own change caption", () => {
    const labels = ranges.map((range) => heroChange(ranges, range.value, BTC, PRICE, 90).label)
    expect(labels).toEqual(["Last 7 d", "Last 5 w", "Last 12 mo", "Since start"])
    const fromHero = heroRanges(
      Array.from({ length: 10 }, (_, i) => [NOW - (9 - i) * DAY, PRICE] as [number, number]),
      BTC,
    )
    expect(fromHero.map((range) => range.changeLabel)).toEqual(["Last 7 d", "Last 5 w", "Last 12 mo", "Since start"])
  })

  test("a zero first bar falls back to the 24 h spot move", () => {
    const zeroFirst: PortfolioRange[] = [
      { value: "week", label: "Week", changeLabel: "Last 7 d", bars: [{ label: "a", value: 0 }, { label: "b", value: 120 }] },
    ]
    const change = heroChange(zeroFirst, "week", BTC, PRICE, 80_000)
    expect(change.label).toBe("Last 24 h")
    expect(change.amount).toBe(20_000)
    expect(change.percent).toBeCloseTo(25, 10)
  })

  test("single-bar and empty ranges fall back to the 24 h spot move", () => {
    const single: PortfolioRange[] = [
      { value: "week", label: "Week", changeLabel: "Last 7 d", bars: [{ label: "a", value: 100 }] },
    ]
    const expected = { amount: 20_000, percent: 25, label: "Last 24 h" }
    expect(heroChange(single, "week", BTC, PRICE, 80_000)).toEqual(expected)
    expect(heroChange([], "week", BTC, PRICE, 80_000)).toEqual(expected)
    expect(heroChange(ranges, "missing", BTC, PRICE, 80_000)).toEqual(expected)
  })

  test("the 24 h fallback is flat when previous is zero or negative", () => {
    const change = heroChange([], "week", BTC, 100, 0)
    expect(change).toEqual({ amount: 100, percent: 0, label: "Last 24 h" })
  })
})

describe("allocationClasses", () => {
  const row = (n: number, sats: number, label?: string): AllocationRow => ({
    descriptor: `bc1qsource${n}0000000000000000000000000000000000`,
    label,
    sats,
    share: 0,
  })

  test("drops rows with no positive balance and returns nothing when all are empty", () => {
    const classes = allocationClasses([row(1, 0), row(2, 500)], PRICE)
    expect(classes.map((entry) => entry.key)).toEqual([row(2, 500).descriptor])
    expect(allocationClasses([row(1, 0)], PRICE)).toEqual([])
    expect(allocationClasses([], PRICE)).toEqual([])
  })

  test("maps the top rows and folds the rest into Others with summed sats and value", () => {
    const rows = Array.from({ length: ALLOCATION_COLORS.length + 3 }, (_, i) => row(i, (i + 1) * BTC, `Source ${i}`))
    const classes = allocationClasses(rows, PRICE)
    expect(classes).toHaveLength(ALLOCATION_COLORS.length + 1)
    expect(classes.slice(0, ALLOCATION_COLORS.length).map((entry) => entry.sats)).toEqual(
      rows.slice(0, ALLOCATION_COLORS.length).map((entry) => entry.sats),
    )
    for (const [index, entry] of classes.slice(0, ALLOCATION_COLORS.length).entries()) {
      expect(entry.key).toBe(rows[index].descriptor)
      expect(entry.label).toBe(`Source ${index}`)
      expect(entry.value).toBeCloseTo((entry.sats / BTC) * PRICE, 10)
      expect(entry.color).toBe(ALLOCATION_COLORS[index])
    }
    const folded = rows.slice(ALLOCATION_COLORS.length)
    const expectedSats = folded.reduce((sum, entry) => sum + entry.sats, 0)
    const others = classes.at(-1)
    expect(others).toEqual({
      key: "others",
      label: "Others",
      value: (expectedSats / BTC) * PRICE,
      sats: expectedSats,
      color: ALLOCATION_OTHERS_COLOR,
    })
  })

  test("Others appears only when there is a remainder to fold", () => {
    const exact = Array.from({ length: ALLOCATION_COLORS.length }, (_, i) => row(i, BTC))
    const noneLeft = allocationClasses(exact, PRICE)
    expect(noneLeft).toHaveLength(ALLOCATION_COLORS.length)
    expect(noneLeft.some((entry) => entry.key === "others")).toBe(false)

    const withExtra = allocationClasses([...exact, row(99, BTC)], PRICE)
    expect(withExtra.at(-1)?.key).toBe("others")
    expect(withExtra.at(-1)?.sats).toBe(BTC)
  })

  test("every rendered row, including Others, gets a unique colour", () => {
    const rows = Array.from({ length: 20 }, (_, i) => row(i, (20 - i) * BTC))
    const classes = allocationClasses(rows, PRICE)
    const colours = classes.map((entry) => entry.color)
    expect(new Set(colours).size).toBe(classes.length)
    expect(ALLOCATION_COLORS).not.toContain(ALLOCATION_OTHERS_COLOR)
  })

  test("the limit can lower the kept rows but never exceeds the palette", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(i, (12 - i) * BTC))
    const two = allocationClasses(rows, PRICE, { limit: 2 })
    expect(two.map((entry) => entry.key)).toEqual([row(0, 0).descriptor, row(1, 0).descriptor, "others"])
    expect(two[2].sats).toBe(rows.slice(2).reduce((sum, entry) => sum + entry.sats, 0))

    const huge = allocationClasses(rows, PRICE, { limit: 100 })
    expect(huge).toHaveLength(ALLOCATION_COLORS.length + 1)
    expect(new Set(huge.map((entry) => entry.color)).size).toBe(huge.length)
  })

  test("falls back to the short descriptor when a row has no label", () => {
    const rows = [row(1, BTC), row(2, BTC, "Cold storage")]
    const classes = allocationClasses(rows, PRICE)
    expect(classes[0].label).toBe("bc1qso…0000")
    expect(classes[1].label).toBe("Cold storage")
  })
})
