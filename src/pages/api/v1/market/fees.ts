import type { APIRoute } from "astro"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { esploraFees, mempoolFees } from "@/lib/upstream/market"

/** GET /api/v1/market/fees — next-block / ~30 min / ~1 h sat/vB plus backlog.
    mempool.space first, Blockstream Esplora as the fallback. */
export const GET: APIRoute = async (ctx) => {
  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        return Response.json(await mempoolFees())
      } catch {
        try {
          return Response.json(await esploraFees())
        } catch {
          return Response.json({ error: "Couldn't fetch fee estimates right now. Try again in a moment." }, { status: 502 })
        }
      }
    },
    30,
  )
}
