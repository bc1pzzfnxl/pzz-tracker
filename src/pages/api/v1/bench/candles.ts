import type { APIRoute } from "astro"
import { dayKey } from "@/lib/bench/windows"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { binanceDailyCandles, mempoolDailyCandles, mempoolHistoricalPrices } from "@/lib/upstream/market"

// ~8 years: the 200W average needs 1,399 days of warmup, leaving years of
// simulation for the date range the UI picks from the series.
const MAX_DAYS = 2920

/** A cached payload is only fresh during the UTC day it was built: after the
 *  UTC midnight rollover the next closed candle exists and the entry is stale. */
function isFreshToday(response: Response): boolean {
  const stamp = Number(response.headers.get("x-pzz-fetched-at"))
  return Number.isFinite(stamp) && stamp > 0 && dayKey(stamp) === dayKey(Date.now())
}

export const prerender = false

/** GET /api/v1/bench/candles?days=2920 — daily BTC OHLC oldest-first, time in ms.
    Binance klines first (real wicks), mempool closes as flat-OHLC fallback.
    `fetchedAt` is the server time the payload was built, so a response served
    from the edge cache still carries the original fetch time. `refresh=1`
    bypasses the cache read and rewrites the canonical entry. Bounded to 2920
    daily candles so a large window cannot hammer upstream. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const days = Math.min(MAX_DAYS, Math.max(30, Number(url.searchParams.get("days") ?? 2920) || 2920))
  const refresh = url.searchParams.get("refresh") === "1"

  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const candles = await binanceDailyCandles(days)
        const fetchedAt = Date.now()
        return Response.json(
          { source: "binance", days: candles.length, fetchedAt, candles },
          { headers: { "x-pzz-fetched-at": String(fetchedAt) } },
        )
      } catch {
        try {
          // Mempool's tail is hourly points: bucket by UTC day to daily flats.
          const prices = await mempoolHistoricalPrices(8000)
          const candles = mempoolDailyCandles(prices, days)
          const fetchedAt = Date.now()
          return Response.json(
            { source: "mempool", days: candles.length, fetchedAt, candles },
            { headers: { "x-pzz-fetched-at": String(fetchedAt) } },
          )
        } catch {
          return Response.json(
            { error: "Couldn't fetch a complete, valid benchmark price history right now. Try again in a moment." },
            { status: 502 },
          )
        }
      }
    },
    3600,
    { bypass: refresh, isFresh: isFreshToday },
  )
}
