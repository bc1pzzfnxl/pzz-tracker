import type { APIRoute } from "astro"
import { DOWN_SAMPLE_TAIL_DAYS, downsampleHistory, SPOT_CURRENCIES, type SpotCurrency } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"

const MEMPOOL_ORIGIN = "https://mempool.space"
const COINBASE_ORIGIN = "https://api.exchange.coinbase.com"
const BLOCKCHAIN_ORIGIN = "https://blockchain.info"

type TickerEntry = { last: number }

/** Coinbase Exchange daily candles (keyless, ~300 days). USD/EUR/GBP have their own
    pair; the other currencies convert the USD series at today's ticker rate. */
const COINBASE_PAIRS: Partial<Record<SpotCurrency, string>> = {
  USD: "BTC-USD",
  EUR: "BTC-EUR",
  GBP: "BTC-GBP",
}

async function fallbackHistory(currency: SpotCurrency) {
  const pair = COINBASE_PAIRS[currency] ?? "BTC-USD"
  const res = await fetch(`${COINBASE_ORIGIN}/products/${pair}/candles?granularity=86400`, {
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`coinbase candles ${res.status}`)
  // [time, low, high, open, close, volume], newest first
  const rows = (await res.json()) as number[][]
  let ratio = 1
  if (!COINBASE_PAIRS[currency]) {
    const tickerRes = await fetch(`${BLOCKCHAIN_ORIGIN}/ticker`, { signal: AbortSignal.timeout(5000) })
    if (!tickerRes.ok) throw new Error(`ticker ${tickerRes.status}`)
    const ticker = (await tickerRes.json()) as Record<string, TickerEntry>
    ratio = (ticker[currency]?.last ?? 0) / (ticker.USD?.last || 1)
  }
  const prices = rows
    .map(([time, , , , close]) => ({ time, [currency]: close * ratio }))
    .sort((a, b) => a.time - b.time)
  if (prices.length === 0) throw new Error("empty candles")
  return downsampleHistory(prices, currency, DOWN_SAMPLE_TAIL_DAYS)
}

export const prerender = false

/** GET /api/v1/market/history?currency=USD — full-history daily closes with the
    60-day tail hourly, in `[time, price]` points oldest-first. */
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
        const upstream = await fetch(`${MEMPOOL_ORIGIN}/api/v1/historical-price`, { signal: AbortSignal.timeout(4000) })
        if (!upstream.ok) throw new Error(`mempool history ${upstream.status}`)
        const payload = await upstream.json()
        const prices: Array<{ time: number } & Partial<Record<SpotCurrency, number>>> = Array.isArray(payload) ? payload : payload.prices
        if (!Array.isArray(prices)) throw new Error("upstream shape changed")
        return Response.json({ currency, series: downsampleHistory(prices, currency, DOWN_SAMPLE_TAIL_DAYS) })
      } catch {
        try {
          return Response.json({ currency, series: await fallbackHistory(currency) })
        } catch {
          return Response.json({ error: "Couldn't fetch price history right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    600,
  )
}
