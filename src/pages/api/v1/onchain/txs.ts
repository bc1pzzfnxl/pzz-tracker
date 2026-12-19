import type { APIRoute } from "astro"
import { isLikelyAddress } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { ESPLORA_ORIGIN, MEMPOOL_ORIGIN } from "@/lib/upstream/market"

export const prerender = false

/** GET /api/v1/onchain/txs?address=…&after=<txid> — newest-first. Without
    `after`, the first page (mempool + the newest confirmed); with it, the next
    25 confirmed transactions older than `after` (`/txs/chain/:txid`). Blockstream's
    Esplora API serves the same payload shape and is far less aggressive than
    mempool.space at throttling bursts (observed 2026-11-07); mempool stays as the
    fallback. Historical pages (`after` set) are immutable, so they get a long
    edge-cache TTL; the first page keeps the short TTL because mempool changes. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const address = (url.searchParams.get("address") ?? "").trim()
  if (!isLikelyAddress(address)) return Response.json({ error: "Enter a valid Bitcoin address." }, { status: 400 })
  const after = (url.searchParams.get("after") ?? "").trim().toLowerCase()
  if (after && !/^[0-9a-f]{64}$/.test(after)) return Response.json({ error: "The after cursor must be a transaction ID." }, { status: 400 })

  return withEdgeCache(
    ctx.request,
    async () => {
      const path = `/api/address/${address}/txs${after ? `/chain/${after}` : ""}`
      for (const origin of [ESPLORA_ORIGIN, MEMPOOL_ORIGIN]) {
        try {
          const res = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(8000) })
          if (!res.ok) continue
          return Response.json(await res.json())
        } catch {
          continue
        }
      }
      return Response.json({ error: "Couldn't fetch transactions right now. Try again in a moment." }, { status: 502 })
    },
    after ? 86_400 : 45,
  )
}
