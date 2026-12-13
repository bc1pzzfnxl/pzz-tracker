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

/** Daily BTC OHLC oldest-first; `days` clamped to 30–2920 server-side. ~8 years
 *  is what makes a 4-year window real AND leaves the 200-week average its 1,399
 *  days of warmup plus a full year of simulation; the UI derives its 1Y/2Y/4Y
 *  options from what came back. */
export async function fetchBenchCandles(days = 2920, signal?: AbortSignal): Promise<BenchCandles> {
  return json<BenchCandles>(await fetch(`/api/v1/bench/candles?days=${days}`, { signal }))
}
