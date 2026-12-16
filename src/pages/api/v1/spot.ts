import type { APIRoute } from "astro"
import { TTL, type Spot, type SpotCurrency } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"

const MEMPOOL_ORIGIN = "https://mempool.space"
const BLOCKCHAIN_ORIGIN = "https://blockchain.info"

type Ticker = Record<string, { last: number }>

/** mempool.space throttles bursts (observed 2026-11-07): keep the keyless
    blockchain.info ticker as the spot fallback, same currencies. */
async function fallbackSpot(): Promise<Spot> {
  const res = await fetch(`${BLOCKCHAIN_ORIGIN}/ticker`)
  if (!res.ok) throw new Error(`blockchain ticker ${res.status}`)
  const ticker = (await res.json()) as Ticker
  const pick = (currency: SpotCurrency) => ticker[currency]?.last ?? 0
  return {
    time: Math.floor(Date.now() / 1000),
    USD: pick("USD"),
    EUR: pick("EUR"),
    GBP: pick("GBP"),
    CAD: pick("CAD"),
    CHF: pick("CHF"),
    AUD: pick("AUD"),
    JPY: pick("JPY"),
  }
}

export const prerender = false

export const GET: APIRoute = async (ctx) => {
  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const upstream = await fetch(`${MEMPOOL_ORIGIN}/api/v1/prices`, { signal: AbortSignal.timeout(4000) })
        if (!upstream.ok) throw new Error(`mempool prices ${upstream.status}`)
        return Response.json((await upstream.json()) as Spot)
      } catch {
        try {
          return Response.json(await fallbackSpot())
        } catch {
          return Response.json({ error: "Couldn't fetch the BTC spot price right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    TTL.spot,
  )
}
