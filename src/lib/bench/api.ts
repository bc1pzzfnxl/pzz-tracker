// Browser-side adapter over the bench candles route.
import type { Ohlc } from "./engine"

export interface BenchCandles {
  source: "binance" | "mempool"
  days: number
  candles: Ohlc[]
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error((await res.json().catch(() => ({ error: res.statusText }))).error ?? res.statusText)
  return (await res.json()) as T
}

/** Daily BTC OHLC oldest-first; `days` clamped to 30–1500 server-side. */
export async function fetchBenchCandles(days = 730, signal?: AbortSignal): Promise<BenchCandles> {
  return json<BenchCandles>(await fetch(`/api/v1/bench/candles?days=${days}`, { signal }))
}
