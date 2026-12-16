import type { APIRoute } from "astro"
import { withEdgeCache } from "@/lib/net/edge-cache"

const MEMPOOL_ORIGIN = "https://mempool.space"
const ESPLORA_ORIGIN = "https://blockstream.info"

export const prerender = false

/** GET /api/v1/onchain/tx?txid=… — one transaction plus the chain tip, so the
    drawer can show confirmations. Esplora first, mempool.space as the fallback
    (ADR 0002). The tip is best-effort: a failed tip call still serves the tx. */
export const GET: APIRoute = async (ctx) => {
  const url = new URL(ctx.request.url)
  const txid = (url.searchParams.get("txid") ?? "").trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(txid)) return Response.json({ error: "The transaction ID must be 64 hex characters." }, { status: 400 })

  return withEdgeCache(
    ctx.request,
    async () => {
      for (const origin of [ESPLORA_ORIGIN, MEMPOOL_ORIGIN]) {
        try {
          const [txRes, tipRes] = await Promise.all([
            fetch(`${origin}/api/tx/${txid}`, { signal: AbortSignal.timeout(6000) }),
            fetch(`${origin}/api/blocks/tip/height`, { signal: AbortSignal.timeout(4000) }).catch(() => null),
          ])
          if (!txRes.ok) continue
          const tx = await txRes.json()
          const tipText = tipRes?.ok ? await tipRes.text() : ""
          const tipHeight = /^\d+$/.test(tipText.trim()) ? Number(tipText.trim()) : null
          return Response.json({ tx, tipHeight })
        } catch {
          continue
        }
      }
      return Response.json({ error: "Couldn't load this transaction right now. Try again in a moment." }, { status: 502 })
    },
    30,
  )
}
