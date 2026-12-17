import type { APIRoute } from "astro"
import { isLikelyAddress } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { ESPLORA_ORIGIN, MEMPOOL_ORIGIN } from "@/lib/upstream/market"

export const prerender = false

/** GET /api/v1/onchain/utxos?address=… — unspent outputs. Blockstream Esplora
    first (same shape, gentler limits), mempool.space as the fallback. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const address = (url.searchParams.get("address") ?? "").trim()
  if (!isLikelyAddress(address)) return Response.json({ error: "Enter a valid Bitcoin address." }, { status: 400 })

  return withEdgeCache(
    ctx.request,
    async () => {
      for (const origin of [ESPLORA_ORIGIN, MEMPOOL_ORIGIN]) {
        try {
          const res = await fetch(`${origin}/api/address/${address}/utxo`, { signal: AbortSignal.timeout(6000) })
          if (!res.ok) continue
          return Response.json(await res.json())
        } catch {
          continue
        }
      }
      return Response.json({ error: "Couldn't fetch balances right now. Try again in a moment." }, { status: 502 })
    },
    45,
  )
}
