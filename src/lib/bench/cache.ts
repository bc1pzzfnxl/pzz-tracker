// In-memory cache for the bench candle series. Prefetched while the wallet is
// idle so the first switch to Benchmark renders instantly instead of showing a
// loading card: the whole point of the in-place tab shell is that it never
// waits. Bounded to one entry (the series is ~2920 daily candles).

import type { Ohlc } from "./engine-types"
import { fetchBenchCandles, type BenchCacheTag } from "./api"

export interface BenchCacheEntry {
  source: "binance" | "mempool"
  candles: Ohlc[]
  /** Server time the payload was built, so edge-cached responses start aging. */
  fetchedAt: number | null
  /** Edge cache state of the response that produced this entry. */
  cache: BenchCacheTag | null
  /** Client time this entry was loaded from the network. */
  at: number
}

export interface LoadBenchCandlesOptions {
  /** Skip the client memory cache, still allowing the edge cache (day rollover). */
  revalidate?: boolean
  /** Skip both caches: sends `refresh=1` so the route re-fetches upstream. */
  refresh?: boolean
}

const TTL_MS = 30 * 60 * 1000
let entry: BenchCacheEntry | null = null
let inflight: Promise<BenchCacheEntry | null> | null = null
let seq = 0

export function cachedBenchCandles(): BenchCacheEntry | null {
  if (!entry) return null
  if (Date.now() - entry.at > TTL_MS) return null
  return entry
}

/** Loads the series once and shares the promise, so prefetch and first render
 *  never fire two requests. `revalidate` bypasses the memory cache but shares
 *  any inflight request; `refresh` bypasses both caches and supersedes an older
 *  inflight result, which can no longer overwrite the newer entry. Resolves
 *  null on failure (caller keeps or reports what it had). */
export function loadBenchCandles(
  signal?: AbortSignal,
  options: LoadBenchCandlesOptions = {},
): Promise<BenchCacheEntry | null> {
  const refresh = options.refresh === true
  if (!options.revalidate && !refresh) {
    const hit = cachedBenchCandles()
    if (hit) return Promise.resolve(hit)
  }
  if (!refresh && inflight) return inflight

  const token = ++seq
  const request = fetchBenchCandles(2920, signal, { refresh })
    .then((res) => {
      const next: BenchCacheEntry = {
        source: res.source,
        candles: res.candles,
        fetchedAt: res.fetchedAt,
        cache: res.cache,
        at: Date.now(),
      }
      if (token === seq) entry = next
      return token === seq ? next : (entry ?? next)
    })
    .catch(() => null)
    .finally(() => {
      if (inflight === request) inflight = null
    })
  if (!refresh) inflight = request
  return request
}

/** Warms the cache when the browser is idle. Safe to call more than once. */
export function prefetchBenchCandles(): void {
  if (cachedBenchCandles() || inflight) return
  const start = () => void loadBenchCandles()
  if (typeof window === "undefined") return
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback
  if (ric) ric(start, { timeout: 2000 })
  else window.setTimeout(start, 600)
}
