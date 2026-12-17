import { describe, expect, test } from "bun:test"
import {
  BLOCKCHAIN_ORIGIN,
  blockchainSpot,
  coinbaseCandles,
  esploraFees,
  extractHistoricalPrices,
  mempoolDailyCandles,
  mempoolFees,
  parseCoinbaseCandles,
  parseCoinbaseCloses,
  parseTickerToSpot,
  tickerRatio,
  type FetchLike,
  type Ticker,
} from "./market"

describe("tickerRatio", () => {
  test("converts USD-priced BTC to a non-pair currency", () => {
    const ticker: Ticker = { USD: { last: 100_000 }, CAD: { last: 137_000 } }
    expect(tickerRatio(ticker, "CAD")).toBeCloseTo(1.37)
  })

  test("missing currency yields 0 and missing USD divides by 1", () => {
    expect(tickerRatio({ USD: { last: 100_000 } }, "JPY")).toBe(0)
    expect(tickerRatio({ CAD: { last: 5 } }, "CAD")).toBe(5)
  })
})

describe("parseCoinbaseCandles", () => {
  // [time, low, high, open, close, volume], newest first, seconds
  const rows = [
    [1_700_000_200, 10, 40, 20, 30, 5],
    [1_700_000_100, 1, 4, 2, 3, 7],
  ]

  test("maps low/high/open/close fields, seconds to ms, oldest first, keeps volume", () => {
    expect(parseCoinbaseCandles(rows, 2, 300)).toEqual([
      { time: 1_700_000_100_000, open: 4, high: 8, low: 2, close: 6, volume: 7 },
      { time: 1_700_000_200_000, open: 40, high: 80, low: 20, close: 60, volume: 5 },
    ])
  })

  test("limit keeps the newest rows before reversing and defaults missing volume to 0", () => {
    const limited = parseCoinbaseCandles([[60, 10, 20, 12, 18]], 1, 1)
    expect(limited).toEqual([{ time: 60_000, open: 12, high: 20, low: 10, close: 18, volume: 0 }])
    expect(parseCoinbaseCandles(rows, 1, 1)).toHaveLength(1)
    expect(parseCoinbaseCandles(rows, 1, 1)[0].time).toBe(1_700_000_200_000)
  })
})

describe("parseCoinbaseCloses", () => {
  test("emits close points sorted oldest-first with time kept in seconds and ratio applied", () => {
    const rows = [
      [1_700_000_200, 999, 999, 999, 30, 1],
      [1_700_000_100, 999, 999, 999, 20, 1],
    ]
    const prices = parseCoinbaseCloses(rows, "CAD", 1.5)
    expect(prices).toEqual([
      { time: 1_700_000_100, CAD: 30 },
      { time: 1_700_000_200, CAD: 45 },
    ])
  })
})

describe("extractHistoricalPrices", () => {
  const points = [{ time: 1, USD: 10 }]

  test("accepts both the wrapped and bare payload shapes", () => {
    expect(extractHistoricalPrices({ prices: points })).toEqual(points)
    expect(extractHistoricalPrices(points)).toEqual(points)
  })

  test("rejects non-array payloads", () => {
    expect(() => extractHistoricalPrices({ prices: "nope" })).toThrow("upstream shape changed")
    expect(() => extractHistoricalPrices({})).toThrow("upstream shape changed")
    expect(() => extractHistoricalPrices(null)).toThrow("upstream shape changed")
  })
})

describe("mempoolDailyCandles", () => {
  const BASE_DAY = 20_000

  function buildPoints(days: number) {
    const points: Array<{ time: number; USD?: number }> = []
    for (let i = 0; i < days; i++) {
      const dayStart = (BASE_DAY + i) * 86_400
      points.push(
        { time: dayStart + 6 * 3600, USD: 200 + i },
        { time: dayStart + 3600, USD: 100 + i },
        { time: dayStart + 9 * 3600, USD: -1 },
        { time: dayStart + 10 * 3600, USD: Number.NaN },
      )
    }
    // newest first, like mempool's history payload
    return points.reverse()
  }

  test("buckets hourly points by UTC day, keeps last valid close, flat OHLC, boundary order and limit", () => {
    const candles = mempoolDailyCandles(buildPoints(40), 35)
    expect(candles).toHaveLength(35)
    expect(candles[0]).toEqual({
      time: (BASE_DAY + 5) * 86_400_000,
      open: 205,
      high: 205,
      low: 205,
      close: 205,
    })
    const last = candles[candles.length - 1]
    expect(last.time).toBe((BASE_DAY + 39) * 86_400_000)
    expect(last.close).toBe(239)
    expect(candles.every((c) => c.open === c.close && c.high === c.close && c.low === c.close)).toBe(true)
    for (let i = 1; i < candles.length; i++) expect(candles[i].time).toBeGreaterThan(candles[i - 1].time)
  })

  test("throws when fewer than 30 daily closes exist", () => {
    expect(() => mempoolDailyCandles(buildPoints(29), 2920)).toThrow("too few mempool points")
  })
})

describe("spot fallback mapping", () => {
  test("maps all seven ticker currencies and defaults missing ones to 0", () => {
    const ticker: Ticker = {
      USD: { last: 100_000 },
      EUR: { last: 92_000 },
      GBP: { last: 79_000 },
      CAD: { last: 137_000 },
      CHF: { last: 88_000 },
      AUD: { last: 152_000 },
      JPY: { last: 15_000_000 },
    }
    expect(parseTickerToSpot(ticker, 1_234)).toEqual({
      time: 1_234,
      USD: 100_000,
      EUR: 92_000,
      GBP: 79_000,
      CAD: 137_000,
      CHF: 88_000,
      AUD: 152_000,
      JPY: 15_000_000,
    })
    expect(parseTickerToSpot({ USD: { last: 100_000 } }, 1)).toEqual({
      time: 1,
      USD: 100_000,
      EUR: 0,
      GBP: 0,
      CAD: 0,
      CHF: 0,
      AUD: 0,
      JPY: 0,
    })
  })

  test("blockchainSpot fetches the ticker and shapes the spot payload", async () => {
    const calls: string[] = []
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url)
      return Response.json({ USD: { last: 100_000 }, EUR: { last: 92_000 } })
    }
    const spot = await blockchainSpot(fetchImpl)
    expect(calls).toEqual([`${BLOCKCHAIN_ORIGIN}/ticker`])
    expect(spot.USD).toBe(100_000)
    expect(spot.EUR).toBe(92_000)
    expect(spot.JPY).toBe(0)
    expect(Number.isInteger(spot.time)).toBe(true)
  })
})

describe("coinbaseCandles adapter", () => {
  const rows = [
    [60, 10, 20, 12, 18, 3],
    [0, 1, 2, 1.5, 1.8, 4],
  ]

  test("uses the direct pair without a ticker request", async () => {
    const calls: string[] = []
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url)
      return Response.json(rows)
    }
    const candles = await coinbaseCandles("EUR", 3600, 10, fetchImpl)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain("/products/BTC-EUR/candles?granularity=3600")
    expect(candles.map((c) => c.time)).toEqual([0, 60_000])
  })

  test("converts the USD series for a non-pair currency via the ticker", async () => {
    const calls: string[] = []
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url)
      if (url.includes("/ticker")) return Response.json({ USD: { last: 100 }, CAD: { last: 150 } })
      return Response.json(rows)
    }
    const candles = await coinbaseCandles("CAD", 86400, 10, fetchImpl)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toContain("/products/BTC-USD/candles?granularity=86400")
    expect(calls[1]).toBe(`${BLOCKCHAIN_ORIGIN}/ticker`)
    expect(candles[0].close).toBeCloseTo(1.8 * 1.5)
    expect(candles[1].open).toBeCloseTo(12 * 1.5)
  })
})

describe("fee adapters", () => {
  test("mempoolFees maps recommended fees and the mempool count", async () => {
    const fetchImpl: FetchLike = async (url) => {
      if (url.endsWith("/fees/recommended")) return Response.json({ fastestFee: 12, halfHourFee: 8, hourFee: 5 })
      return Response.json({ count: 4200 })
    }
    expect(await mempoolFees(fetchImpl)).toEqual({ fastest: 12, halfHour: 8, hour: 5, mempoolCount: 4200 })
  })

  test("mempoolFees throws when the fee response is not ok so the route falls back", async () => {
    const fetchImpl: FetchLike = async () => new Response("nope", { status: 503 })
    await expect(mempoolFees(fetchImpl)).rejects.toThrow("mempool fees 503")
  })

  test("esploraFees rounds estimates by target block and floors at 1 sat/vB", async () => {
    const fetchImpl: FetchLike = async (url) => {
      if (url.endsWith("/fee-estimates")) return Response.json({ "2": 2.6, "3": 1.4, "6": 0.2 })
      return Response.json({ count: 10 })
    }
    expect(await esploraFees(fetchImpl)).toEqual({ fastest: 3, halfHour: 1, hour: 1, mempoolCount: 10 })
  })
})
