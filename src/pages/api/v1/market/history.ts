import type { APIRoute } from "astro"
import { DOWN_SAMPLE_TAIL_DAYS, downsampleHistory, SPOT_CURRENCIES, type SpotCurrency } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { coinbaseHistory, mempoolHistoricalPrices } from "@/lib/upstream/market"

export const prerender = false

/** GET /api/v1/market/history?currency=USD — full-history daily closes with the
    60-day tail hourly, in `[time, price]` points oldest-first. Primary is
    mempool's 4000ms request; the Coinbase fallback is paginated daily candles
    (up to the 5000-day cap, back to Coinbase's listing). Cached 600s. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const currencyParam = (url.searchParams.get("currency") ?? "USD").toUpperCase()
  if (!SPOT_CURRENCIES.includes(currencyParam as SpotCurrency)) {
    return Response.json({ error: `currency must be one of ${SPOT_CURRENCIES.join(" ")}` }, { status: 400 })
  }
  const currency = currencyParam as SpotCurrency

  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const prices = await mempoolHistoricalPrices(4000)
        return Response.json({ currency, series: downsampleHistory(prices, currency, DOWN_SAMPLE_TAIL_DAYS) })
      } catch {
        try {
          const prices = await coinbaseHistory(currency)
          return Response.json({ currency, series: downsampleHistory(prices, currency, DOWN_SAMPLE_TAIL_DAYS) })
        } catch {
          return Response.json({ error: "Couldn't fetch price history right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    600,
  )
}
