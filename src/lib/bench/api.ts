// Browser-side adapter over the bench candles route.
import type { Ohlc } from "./engine"

export type BenchCacheTag = "hit" | "miss" | "bypass"

export interface BenchCandles {
  source: "binance" | "mempool"
  days: number
  /** Server time the payload was built, ms UTC. */
  fetchedAt: number | null
  candles: Ohlc[]
}

export interface BenchCandlesResponse extends BenchCandles {
  /** Edge cache state reported by `x-pzz-cache`; null when the header is absent. */
  cache: BenchCacheTag | null
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error((await res.json().catch(() => ({ error: res.statusText }))).error ?? res.statusText)
  return (await res.json()) as T
}

function cacheTag(res: Response): BenchCacheTag | null {
  const tag = res.headers.get("x-pzz-cache")
  return tag === "hit" || tag === "miss" || tag === "bypass" ? tag : null
}

/** Daily BTC OHLC oldest-first; `days` clamped to 30-2920 server-side. ~8 years
 *  leaves the 200-week average its 1,399 days of warmup plus years to simulate;
 *  the UI derives its date-range bounds and default from what came back.
 *  `refresh` adds the route's edge-cache bypass. */
export async function fetchBenchCandles(
  days = 2920,
  signal?: AbortSignal,
  options: { refresh?: boolean } = {},
): Promise<BenchCandlesResponse> {
  const query = new URLSearchParams({ days: String(days) })
  if (options.refresh) query.set("refresh", "1")
  const res = await fetch(`/api/v1/bench/candles?${query.toString()}`, { signal })
  const cache = cacheTag(res)
  const body = await json<BenchCandles>(res)
  return {
    ...body,
    fetchedAt: typeof body.fetchedAt === "number" && Number.isFinite(body.fetchedAt) ? body.fetchedAt : null,
    cache,
  }
}
