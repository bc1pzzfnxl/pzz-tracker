// In-memory cache for the bench candle series. Prefetched while the wallet is
// idle so the first switch to Benchmark renders instantly instead of showing a
// loading card: the whole point of the in-place tab shell is that it never
// waits. Bounded to one entry (the series is ~2920 daily candles).

import type { Ohlc } from "./engine-types"
import { fetchBenchCandles } from "./api"

interface CacheEntry {
  source: "binance" | "mempool"
  candles: Ohlc[]
  at: number
}

const TTL_MS = 30 * 60 * 1000
let entry: CacheEntry | null = null
let inflight: Promise<CacheEntry | null> | null = null

export function cachedBenchCandles(): CacheEntry | null {
  if (!entry) return null
  if (Date.now() - entry.at > TTL_MS) return null
  return entry
}

/** Loads the series once and shares the promise, so prefetch and first render
 *  never fire two requests. Resolves null on failure (caller shows the error). */
export function loadBenchCandles(signal?: AbortSignal): Promise<CacheEntry | null> {
  const hit = cachedBenchCandles()
  if (hit) return Promise.resolve(hit)
  if (inflight) return inflight
  inflight = fetchBenchCandles(2920, signal)
    .then((res) => {
      entry = { source: res.source, candles: res.candles, at: Date.now() }
      return entry
    })
    .catch(() => null)
    .finally(() => {
      inflight = null
    })
  return inflight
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
