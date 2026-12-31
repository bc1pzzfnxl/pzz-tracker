import type { APIRoute } from "astro"
import { isLikelyAddress, type AddressStats } from "@/lib/mempool"
import { withEdgeCache } from "@/lib/net/edge-cache"
import { BLOCKCHAIN_ORIGIN, ESPLORA_ORIGIN } from "@/lib/upstream/market"

const BULK_LIMIT = 100
/** A batch of at most 64 address-shaped descriptors fits comfortably here. */
const MAX_BODY_BYTES = 16 * 1024

type MultiAddress = {
  address: string
  n_tx: number
  total_received: number
  total_sent: number
  final_balance: number
}

type BodyResult =
  | { ok: true; body: unknown }
  | { ok: false; status: number; error: string }

/** Read a small JSON body with a hard byte cap so an unauthenticated request
 *  cannot force the Worker to buffer an unbounded payload. */
async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult> {
  const declared = request.headers.get("content-length")
  if (declared !== null) {
    const length = Number(declared)
    if (!Number.isFinite(length) || length < 0 || length > maxBytes) {
      return { ok: false, status: 413, error: "Request body is too large." }
    }
  }
  if (!request.body) return { ok: false, status: 400, error: "Send a valid JSON body." }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        return { ok: false, status: 413, error: "Request body is too large." }
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, status: 400, error: "Send a valid JSON body." }
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes)) as unknown }
  } catch {
    return { ok: false, status: 400, error: "Send a valid JSON body." }
  }
}

/** Bulk stats in one request; mempool.space throttles 20–40 serial address
    calls hard enough to make a gap scan hang for minutes (seen 2026-11-07). */
async function bulkStats(addresses: string[]): Promise<Record<string, AddressStats>> {
  const out: Record<string, AddressStats> = {}
  for (let i = 0; i < addresses.length; i += BULK_LIMIT) {
    const chunk = addresses.slice(i, i + BULK_LIMIT)
    const res = await fetch(`${BLOCKCHAIN_ORIGIN}/multiaddr?active=${chunk.join("|")}&n=0`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`blockchain.info multiaddr ${res.status}`)
    const payload = (await res.json()) as { addresses?: MultiAddress[] }
    for (const entry of payload.addresses ?? []) {
      out[entry.address] = {
        address: entry.address,
        chain_stats: { tx_count: entry.n_tx, funded_txo_sum: entry.total_received, spent_txo_sum: entry.total_sent },
        // multiaddr's final_balance is confirmed; pending stays mempool's job (txs/utxos tiles)
        mempool_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 },
      }
    }
  }
  return out
}

async function esploraStats(address: string): Promise<AddressStats> {
  const res = await fetch(`${ESPLORA_ORIGIN}/api/address/${address}`, { signal: AbortSignal.timeout(6000) })
  if (!res.ok) throw new Error(`esplora address ${res.status}`)
  return (await res.json()) as AddressStats
}

/** POST { descriptors: string[] } → per-address stats + rejected inputs.
    xpubs never arrive here (the gap scan derives addresses client-side, ticket 02),
    so anything but an address-shaped string is rejected in-line. */
export const POST: APIRoute = async (ctx) => {
  const parsed = await readJsonBody(ctx.request, MAX_BODY_BYTES)
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status })
  const body = parsed.body
  const descriptors = Array.isArray((body as { descriptors?: unknown })?.descriptors)
    ? ((body as { descriptors: unknown[] }).descriptors as unknown[]).map((d) => String(d))
    : []
  if (descriptors.length === 0 || descriptors.length > 64) {
    return Response.json({ error: "Send between 1 and 64 descriptors." }, { status: 400 })
  }

  const unique = [...new Set(descriptors.map((d) => d.trim()))]
  const rejected: Array<{ descriptor: string; reason: string }> = []
  const addresses = unique.filter((d) => {
    const ok = isLikelyAddress(d)
    if (!ok) rejected.push({ descriptor: d, reason: "not an address-shaped descriptor" })
    return ok
  })
  if (addresses.length === 0) return Response.json({ addresses: {}, rejected })

  const loadStats = async () => {
    try {
      return Response.json({ addresses: await bulkStats(addresses), rejected })
    } catch {
      // Fallback: one-by-one mempool (slow, but correct).
      try {
        const stats: Record<string, AddressStats> = {}
        const queue = [...addresses]
        const worker = async () => {
          for (let address = queue.shift(); address !== undefined; address = queue.shift()) {
            stats[address] = await esploraStats(address)
          }
        }
        await Promise.all(Array.from({ length: Math.min(6, addresses.length) }, worker))
        return Response.json({ addresses: stats, rejected })
      } catch {
        return Response.json({ error: "Couldn't fetch balance stats right now. Try again in a moment." }, { status: 502 })
      }
    }
  }

  // Rejected descriptors are echoed back in the body, so never share that
  // response under a key derived only from the valid addresses.
  if (rejected.length > 0) return loadStats()

  // The POST body identifies the data window, so the cache key must too: a shared
  // key would serve one batch's stats to every other batch.
  const cacheKey = new Request(`${ctx.request.url}?addresses=${encodeURIComponent(addresses.join(","))}`, { method: "GET" })
  return withEdgeCache(cacheKey, loadStats, 60)
}
