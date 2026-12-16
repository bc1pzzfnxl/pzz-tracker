import type { APIRoute } from "astro"
import { withEdgeCache } from "@/lib/net/edge-cache"

// The vision mirror: api.binance.com geo-blocks many egress IPs (Cloudflare
// included), which silently dropped the bench onto the mempool fallback.
const BINANCE_ORIGIN = "https://data-api.binance.vision"
const MEMPOOL_ORIGIN = "https://mempool.space"

// ~8 years: the 200W average needs 1,399 days of warmup, so 4Y of simulation
// needs ~2,860 candles before the window itself is honest.
const MAX_DAYS = 2920
const BATCH = 1000
const DAY_MS = 86_400_000

export const prerender = false

type BinanceKline = [number, string, string, string, string, string, number, string, number, string, string, string]

async function binanceDaily(days: number) {
  const end = Date.now()
  const out: BinanceKline[] = []
  let endTime = end
  while (out.length < days) {
    const limit = Math.min(BATCH, days - out.length)
    const url = `${BINANCE_ORIGIN}/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=${limit}&endTime=${endTime}`
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
    if (!res.ok) throw new Error(`binance klines ${res.status}`)
    const batch = (await res.json()) as BinanceKline[]
    if (batch.length === 0) break
    out.unshift(...batch)
    endTime = batch[0][0] - 1
    if (batch.length < limit) break
  }
  const candles = out
    .slice(-days)
    .map(([time, open, high, low, close]) => ({
      time,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
    }))
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close) &&
        c.open > 0 &&
        c.close > 0,
    )
  if (candles.length < 30) throw new Error("too few binance candles")
  return candles
}

async function mempoolDaily(days: number) {
  const res = await fetch(`${MEMPOOL_ORIGIN}/api/v1/historical-price`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`mempool history ${res.status}`)
  const payload = await res.json()
  const prices: Array<{ time: number; USD?: number }> = Array.isArray(payload) ? payload : payload.prices
  if (!Array.isArray(prices)) throw new Error("upstream shape changed")
  // Mempool's tail is HOURLY points, not daily candles: bucket by UTC day and
  // keep each day's last close. Slicing raw points used to label ~62 days of
  // hours as "4 years" of daily candles, corrupting every indicator.
  const byDay = new Map<number, number>()
  for (const p of [...prices].sort((a, b) => a.time - b.time)) {
    if (typeof p.USD !== "number" || !Number.isFinite(p.USD) || p.USD <= 0) continue
    byDay.set(Math.floor((p.time * 1000) / DAY_MS), p.USD)
  }
  const rows = [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-days)
  if (rows.length < 30) throw new Error("too few mempool points")
  // Mempool only ships closes: flat OHLC, never invented wicks.
  return rows.map(([day, usd]) => ({ time: day * DAY_MS, open: usd, high: usd, low: usd, close: usd }))
}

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
        const candles = await binanceDaily(days)
        return Response.json({ source: "binance", days: candles.length, candles })
      } catch {
        try {
          const candles = await mempoolDaily(days)
          return Response.json({ source: "mempool", days: candles.length, candles })
        } catch {
          return Response.json({ error: "Couldn't fetch benchmark price history right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    3600,
  )
}
