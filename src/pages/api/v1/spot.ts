import type { APIRoute } from "astro"
import { TTL } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { blockchainSpot, mempoolSpot } from "@/lib/upstream/market"

export const prerender = false

/** GET /api/v1/spot — mempool.space prices first; it throttles bursts (observed
    2026-11-07), so the keyless blockchain.info ticker stays as the fallback. */
export const GET: APIRoute = async (ctx) => {
  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        return Response.json(await mempoolSpot())
      } catch {
        try {
          return Response.json(await blockchainSpot())
        } catch {
          return Response.json({ error: "Couldn't fetch the BTC spot price right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    TTL.spot,
  )
}
