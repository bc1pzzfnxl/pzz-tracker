import { describe, expect, test } from "bun:test"
import {
  BLOCKCHAIN_ORIGIN,
  BINANCE_ORIGIN,
  binanceDailyCandles,
  blockchainSpot,
  COINBASE_ORIGIN,
  coinbaseCandles,
  coinbaseHistory,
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

  test("drops today's forming UTC day and rejects a missing day", () => {
    const DAY = 86_400_000
    const now = Date.UTC(2026, 11, 30, 12, 0)
    const todayStart = Math.floor(now / DAY) * DAY
    const points: Array<{ time: number; USD?: number }> = []
    for (let i = 0; i < 40; i++) {
      points.push({ time: (todayStart - i * DAY) / 1000 + 3600, USD: 100 + i })
    }
    const candles = mempoolDailyCandles(points, 35, now)
    expect(candles).toHaveLength(35)
    expect(candles.at(-1)!.time).toBe(todayStart - DAY)

    const gapDay = Math.floor((todayStart - 10 * DAY) / 1000 / 86400)
    const gapPoints = points.filter((p) => Math.floor(p.time / 86400) !== gapDay)
    expect(() => mempoolDailyCandles(gapPoints, 35, now)).toThrow(/missing daily candle/)
  })
})

describe("binanceDailyCandles", () => {
  const DAY = 86_400_000
  const NOW = Date.UTC(2026, 11, 30, 12, 0)
  const todayStart = Math.floor(NOW / DAY) * DAY

  function row(time: number, close: number, patch: { open?: number; high?: number; low?: number } = {}) {
    const open = patch.open ?? close
    const high = patch.high ?? Math.max(open, close)
    const low = patch.low ?? Math.min(open, close)
    return [time, String(open), String(high), String(low), String(close), "1", time + DAY - 1, "1", 1, "1", "1", "0"]
  }

  function binanceFetch(
    mode: { corrupt?: boolean; gap?: boolean } = {},
  ): { fetchImpl: FetchLike; calls: string[] } {
    const calls: string[] = []
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url)
      const u = new URL(url)
      if (!u.href.startsWith(BINANCE_ORIGIN)) throw new Error(`unexpected url ${url}`)
      const limit = Number(u.searchParams.get("limit"))
      const endDay = Math.floor(Number(u.searchParams.get("endTime")) / DAY) * DAY
      const rows: unknown[] = []
      for (let i = 0; i < limit; i++) {
        // A gap skips one day while still returning `limit` rows.
        const offset = mode.gap && i >= 10 ? i + 1 : i
        const time = endDay - offset * DAY
        if (mode.corrupt && i === 5) rows.push(row(time, 115, { high: 110, low: 110 }))
        else rows.push(row(time, 100))
      }
      return Response.json(rows.reverse())
    }
    return { fetchImpl, calls }
  }

  test("drops today's forming candle, asks for one extra day and keeps closed days oldest-first", async () => {
    const { fetchImpl, calls } = binanceFetch()
    const candles = await binanceDailyCandles(40, fetchImpl, NOW)
    expect(candles).toHaveLength(40)
    expect(candles.at(-1)!.time).toBe(todayStart - DAY)
    expect(candles[0]!.time).toBe(todayStart - 40 * DAY)
    for (let i = 1; i < candles.length; i++) {
      expect(candles[i]!.time - candles[i - 1]!.time).toBe(DAY)
    }
    expect(Number(new URL(calls[0]!).searchParams.get("limit"))).toBe(41)
  })

  test("rejects a corrupt wick instead of silently dropping the row", async () => {
    const { fetchImpl } = binanceFetch({ corrupt: true })
    await expect(binanceDailyCandles(40, fetchImpl, NOW)).rejects.toThrow(/bad candle/)
  })

  test("rejects a missing daily candle", async () => {
    const { fetchImpl } = binanceFetch({ gap: true })
    await expect(binanceDailyCandles(40, fetchImpl, NOW)).rejects.toThrow(/missing daily candle/)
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

  test("limit <= 300 keeps the exact single-request URL without start/end", async () => {
    const calls: string[] = []
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url)
      return Response.json(rows)
    }
    const candles = await coinbaseCandles("USD", 86400, 300, fetchImpl)
    expect(calls).toEqual([`${COINBASE_ORIGIN}/products/BTC-USD/candles?granularity=86400`])
    expect(candles).toHaveLength(2)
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

  // Simulates Coinbase's ranged candles: aligned rows within [start, end],
  // plus on later pages the previous page's oldest candle again to exercise
  // boundary deduplication. Close mirrors the timestamp for easy assertions.
  function pagedFetch(calls: string[], ticker: Ticker | null = null, headers: Array<HeadersInit | undefined> = []): FetchLike {
    let candleCalls = 0
    return async (url, init) => {
      calls.push(url)
      headers.push(init?.headers)
      if (url.includes("/ticker")) return Response.json(ticker ?? { USD: { last: 100 }, CAD: { last: 150 } })
      const u = new URL(url)
      const granularity = Number(u.searchParams.get("granularity"))
      const startSec = Date.parse(u.searchParams.get("start") ?? "") / 1000
      const endSec = Date.parse(u.searchParams.get("end") ?? "") / 1000
      const first = Math.ceil(startSec / granularity) * granularity
      const last = Math.floor(endSec / granularity) * granularity
      const top = candleCalls === 0 ? last : last + granularity
      candleCalls++
      const out: number[][] = []
      for (let t = top; t >= first; t -= granularity) out.push([t, t - 1, t + 1, t, t, 1])
      return Response.json(out)
    }
  }

  test("limit > 300 pages backward with start/end, dedupes boundaries and returns oldest-first newest limit", async () => {
    const calls: string[] = []
    const headers: Array<HeadersInit | undefined> = []
    const candles = await coinbaseCandles("USD", 86400, 600, pagedFetch(calls, null, headers))
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.length).toBeLessThanOrEqual(4)
    expect(headers.every((value) => new Headers(value).get("user-agent") === "pzz-tracker/1.0")).toBe(true)
    for (const url of calls) {
      const u = new URL(url)
      expect(u.searchParams.get("granularity")).toBe("86400")
      expect(u.searchParams.get("start")).toBeTruthy()
      expect(u.searchParams.get("end")).toBeTruthy()
      const span = Date.parse(u.searchParams.get("end")!) - Date.parse(u.searchParams.get("start")!)
      expect(span).toBeLessThanOrEqual(280 * 86400 * 1000)
    }
    expect(candles).toHaveLength(600)
    const times = candles.map((c) => c.time)
    expect(new Set(times).size).toBe(600)
    for (let i = 1; i < times.length; i++) {
      expect(times[i]).toBeGreaterThan(times[i - 1])
      expect(times[i] - times[i - 1]).toBe(86400 * 1000)
    }
    expect(candles[candles.length - 1].close).toBe(times[times.length - 1] / 1000)
  })

  test("pagination stops on an empty batch or rows with no older timestamps", async () => {
    const emptyCalls: string[] = []
    let first = true
    const emptyFetch: FetchLike = async (url) => {
      emptyCalls.push(url)
      if (first) {
        first = false
        return Response.json([[86_400, 1, 2, 1, 1.5, 1]])
      }
      return Response.json([])
    }
    const emptyCandles = await coinbaseCandles("USD", 86400, 400, emptyFetch)
    expect(emptyCalls).toHaveLength(2)
    expect(emptyCandles).toHaveLength(1)

    const stuckCalls: string[] = []
    const stuckFetch: FetchLike = async (url) => {
      stuckCalls.push(url)
      return Response.json([[86_400, 1, 2, 1, 1.5, 1]])
    }
    const stuckCandles = await coinbaseCandles("USD", 86400, 400, stuckFetch)
    expect(stuckCalls).toHaveLength(2)
    expect(stuckCandles).toHaveLength(1)
  })
})

describe("coinbaseHistory adapter", () => {
  // Same ranged mock as the candle pager; closes equal the candle time.
  function historyFetch(calls: string[], ticker: Ticker | null = null): FetchLike {
    let candleCalls = 0
    return async (url) => {
      calls.push(url)
      if (url.includes("/ticker")) return Response.json(ticker ?? { USD: { last: 100 }, CAD: { last: 150 } })
      const u = new URL(url)
      const granularity = Number(u.searchParams.get("granularity"))
      const startSec = Date.parse(u.searchParams.get("start") ?? "") / 1000
      const endSec = Date.parse(u.searchParams.get("end") ?? "") / 1000
      const first = Math.ceil(startSec / granularity) * granularity
      const last = Math.floor(endSec / granularity) * granularity
      const top = candleCalls === 0 ? last : last + granularity
      candleCalls++
      const out: number[][] = []
      for (let t = top; t >= first; t -= granularity) out.push([t, t - 1, t + 1, t, t, 1])
      return Response.json(out)
    }
  }

  test("pages past 300 days up to the 5000-day cap, oldest-first, time in seconds", async () => {
    const calls: string[] = []
    const prices = await coinbaseHistory("USD", historyFetch(calls))
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.length).toBeLessThanOrEqual(20)
    expect(calls.every((url) => url.includes("/products/BTC-USD/candles?"))).toBe(true)
    expect(prices).toHaveLength(5000)
    const nowSec = Math.floor(Date.now() / 1000)
    expect(prices[0].time).toBeLessThan(nowSec - 400 * 86400)
    expect(prices[0].time % 86400).toBe(0)
    expect(prices[0].USD).toBe(prices[0].time)
    for (let i = 1; i < prices.length; i++) {
      expect(prices[i].time).toBeGreaterThan(prices[i - 1].time)
      expect(prices[i].time - prices[i - 1].time).toBe(86400)
    }
  })

  test("EUR uses the direct pair and keeps closes in EUR", async () => {
    const calls: string[] = []
    const prices = await coinbaseHistory("EUR", historyFetch(calls))
    expect(calls.every((url) => url.includes("/products/BTC-EUR/candles?"))).toBe(true)
    expect(calls.some((url) => url.includes("/ticker"))).toBe(false)
    expect(prices).toHaveLength(5000)
    expect(prices[0].EUR).toBe(prices[0].time)
  })

  test("a non-pair currency converts closes via the ticker ratio", async () => {
    const calls: string[] = []
    const prices = await coinbaseHistory("CAD", historyFetch(calls))
    expect(calls.filter((url) => url.includes("/ticker"))).toHaveLength(1)
    expect(calls[0]).toContain("/products/BTC-USD/candles?")
    expect(calls[calls.length - 1]).toBe(`${BLOCKCHAIN_ORIGIN}/ticker`)
    expect(prices).toHaveLength(5000)
    expect(prices[0].CAD).toBeCloseTo(prices[0].time * 1.5)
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
