import type { APIRoute } from "astro"
import { SPOT_CURRENCIES, type SpotCurrency } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"

const COINBASE_ORIGIN = "https://api.exchange.coinbase.com"
const BLOCKCHAIN_ORIGIN = "https://blockchain.info"

/** Coinbase Exchange candles (keyless). USD/EUR/GBP have their own pair; the
    other currencies convert the USD series at today's ticker rate. */
const COINBASE_PAIRS: Partial<Record<SpotCurrency, string>> = {
  USD: "BTC-USD",
  EUR: "BTC-EUR",
  GBP: "BTC-GBP",
}

const GRANULARITIES = new Set([60, 300, 900, 3600, 21600, 86400])

export const prerender = false

/** GET /api/v1/market/candles?currency=&granularity=&limit= — real OHLC from
    Coinbase, oldest-first, time in ms. Coinbase caps a response at 300 candles,
    so `limit` is clamped to that. This is what lets the Spot tile draw honest
    wicks instead of synthesised ones. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const currencyParam = (url.searchParams.get("currency") ?? "USD").toUpperCase()
  if (!SPOT_CURRENCIES.includes(currencyParam as SpotCurrency)) {
    return Response.json({ error: `currency must be one of ${SPOT_CURRENCIES.join(" ")}` }, { status: 400 })
  }
  const currency = currencyParam as SpotCurrency
  const granularity = Number(url.searchParams.get("granularity") ?? 86400)
  if (!GRANULARITIES.has(granularity)) return Response.json({ error: "Choose one of the supported granularities." }, { status: 400 })
  const limit = Math.min(300, Math.max(1, Number(url.searchParams.get("limit") ?? 300) || 300))

  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const pair = COINBASE_PAIRS[currency] ?? "BTC-USD"
        const res = await fetch(`${COINBASE_ORIGIN}/products/${pair}/candles?granularity=${granularity}`, {
          signal: AbortSignal.timeout(8000),
        })
        if (!res.ok) throw new Error(`coinbase candles ${res.status}`)
        // [time, low, high, open, close, volume], newest first
        const rows = (await res.json()) as number[][]
        let ratio = 1
        if (!COINBASE_PAIRS[currency]) {
          const tickerRes = await fetch(`${BLOCKCHAIN_ORIGIN}/ticker`, { signal: AbortSignal.timeout(5000) })
          if (!tickerRes.ok) throw new Error(`ticker ${tickerRes.status}`)
          const ticker = (await tickerRes.json()) as Record<string, { last: number }>
          ratio = (ticker[currency]?.last ?? 0) / (ticker.USD?.last || 1)
        }
        const candles = rows
          .slice(0, limit)
          .map(([time, low, high, open, close, volume]) => ({
            time: time * 1000,
            open: open * ratio,
            high: high * ratio,
            low: low * ratio,
            close: close * ratio,
            volume: volume ?? 0,
          }))
          .reverse()
        if (candles.length === 0) throw new Error("empty candles")
        return Response.json({ currency, granularity, candles })
      } catch {
        return Response.json({ error: "Couldn't fetch price candles right now. Try again in a moment." }, { status: 502 })
      }
    },
    600,
  )
}
