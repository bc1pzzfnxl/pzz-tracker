import type { APIRoute } from "astro"
import { SPOT_CURRENCIES, type SpotCurrency } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { coinbaseCandles, COINBASE_MAX_LIMIT } from "@/lib/upstream/market"

const GRANULARITIES = new Set([60, 300, 900, 3600, 21600, 86400])

export const prerender = false

/** GET /api/v1/market/candles?currency=&granularity=&limit= — real OHLC from
    Coinbase, oldest-first, time in ms. One Coinbase response caps at 300
    candles, so the adapter pages backward in 280-unit chunks; `limit` is
    clamped to COINBASE_MAX_LIMIT (5000). This is what lets the Spot tile draw
    honest wicks instead of synthesised ones. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const currencyParam = (url.searchParams.get("currency") ?? "USD").toUpperCase()
  if (!SPOT_CURRENCIES.includes(currencyParam as SpotCurrency)) {
    return Response.json({ error: `currency must be one of ${SPOT_CURRENCIES.join(" ")}` }, { status: 400 })
  }
  const currency = currencyParam as SpotCurrency
  const granularity = Number(url.searchParams.get("granularity") ?? 86400)
  if (!GRANULARITIES.has(granularity)) return Response.json({ error: "Choose one of the supported granularities." }, { status: 400 })
  const limit = Math.min(COINBASE_MAX_LIMIT, Math.max(1, Number(url.searchParams.get("limit") ?? 300) || 300))

  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const candles = await coinbaseCandles(currency, granularity, limit)
        return Response.json({ currency, granularity, candles })
      } catch {
        return Response.json({ error: "Couldn't fetch price candles right now. Try again in a moment." }, { status: 502 })
      }
    },
    600,
  )
}
