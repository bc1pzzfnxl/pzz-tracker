import type { APIRoute } from "astro"
import { withEdgeCache } from "@/lib/net/edge-cache"

const MEMPOOL_ORIGIN = "https://mempool.space"
const ESPLORA_ORIGIN = "https://blockstream.info"

type RecommendedFees = {
  fastestFee: number
  halfHourFee: number
  hourFee: number
  economyFee?: number
  minimumFee?: number
}

type FeeEstimates = Record<string, number>

function round(value: number): number {
  return Math.max(1, Math.round(value))
}

/** Esplora's fee-estimates are keyed by target confirmation blocks. */
function fromEstimates(estimates: FeeEstimates, mempoolCount: number | null) {
  return {
    fastest: round(estimates["1"] ?? estimates["2"] ?? 1),
    halfHour: round(estimates["3"] ?? estimates["2"] ?? 1),
    hour: round(estimates["6"] ?? estimates["3"] ?? 1),
    mempoolCount,
  }
}

/** GET /api/v1/market/fees — next-block / ~30 min / ~1 h sat/vB plus backlog.
    mempool.space first, Blockstream Esplora as the fallback. */
export const GET: APIRoute = async (ctx) => {
  return withEdgeCache(
    ctx.request,
    async () => {
      try {
        const [feesRes, mempoolRes] = await Promise.all([
          fetch(`${MEMPOOL_ORIGIN}/api/v1/fees/recommended`, { signal: AbortSignal.timeout(3000) }),
          fetch(`${MEMPOOL_ORIGIN}/api/mempool`, { signal: AbortSignal.timeout(3000) }),
        ])
        if (feesRes.ok) {
          const fees = (await feesRes.json()) as RecommendedFees
          const mempool = mempoolRes.ok ? ((await mempoolRes.json()) as { count: number }) : undefined
          return Response.json({
            fastest: fees.fastestFee,
            halfHour: fees.halfHourFee,
            hour: fees.hourFee,
            mempoolCount: mempool?.count ?? null,
          })
        }
      } catch {
        // fall through to Esplora
      }

      try {
        const [estimatesRes, mempoolRes] = await Promise.all([
          fetch(`${ESPLORA_ORIGIN}/api/fee-estimates`, { signal: AbortSignal.timeout(6000) }),
          fetch(`${ESPLORA_ORIGIN}/api/mempool`, { signal: AbortSignal.timeout(6000) }),
        ])
        if (!estimatesRes.ok) throw new Error("estimates unavailable")
        const estimates = (await estimatesRes.json()) as FeeEstimates
        const mempool = mempoolRes.ok ? ((await mempoolRes.json()) as { count: number }) : undefined
        return Response.json(fromEstimates(estimates, mempool?.count ?? null))
      } catch {
        return Response.json({ error: "Couldn't fetch fee estimates right now. Try again in a moment." }, { status: 502 })
      }
    },
    30,
  )
}
