import type { APIRoute } from "astro"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { binanceDailyCandles, mempoolDailyCandles, mempoolHistoricalPrices } from "@/lib/upstream/market"

// ~8 years: the 200W average needs 1,399 days of warmup, so 4Y of simulation
// needs ~2,860 candles before the window itself is honest.
const MAX_DAYS = 2920

export const prerender = false

/** GET /api/v1/bench/candles?days=2920 — daily BTC OHLC oldest-first, time in ms.
    Binance klines first (real wicks), mempool closes as flat-OHLC fallback.
    Bounded to 2920 daily candles so a large window cannot hammer upstream. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const days = Math.min(MAX_DAYS, Math.max(30, Number(url.searchParams.get("days") ?? 2920) || 2920))

  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const candles = await binanceDailyCandles(days)
        return Response.json({ source: "binance", days: candles.length, candles })
      } catch {
        try {
          // Mempool's tail is hourly points: bucket by UTC day to daily flats.
          const prices = await mempoolHistoricalPrices(8000)
          const candles = mempoolDailyCandles(prices, days)
          return Response.json({ source: "mempool", days: candles.length, candles })
        } catch {
          return Response.json({ error: "Couldn't fetch benchmark price history right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    3600,
  )
}
