// Browser-side adapters over this app's Worker routes. Only client components
// import this module; the routes themselves live under src/pages/api/v1.

import type { Candle } from "@/lib/candles"
import type { AddressStats, Spot, SpotCurrency } from "@/lib/mempool"
import type { TxDetail } from "@/lib/btc/tx"

const BATCH_LIMIT = 64

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error((await res.json().catch(() => ({ error: res.statusText }))).error ?? res.statusText)
  return (await res.json()) as T
}

export async function fetchSpot(signal?: AbortSignal): Promise<Spot> {
  return json<Spot>(await fetch("/api/v1/spot", { signal }))
}

/** Address stats through the batch route, chunked to its 1–64 bound. */
export async function fetchAddressStats(
  addresses: string[],
  signal?: AbortSignal,
): Promise<Record<string, AddressStats | undefined>> {
  const out: Record<string, AddressStats | undefined> = {}
  for (let i = 0; i < addresses.length; i += BATCH_LIMIT) {
    const chunk = addresses.slice(i, i + BATCH_LIMIT)
    const res = await json<{ addresses: Record<string, AddressStats>; rejected: Array<{ descriptor: string }> }>(
      await fetch("/api/v1/onchain/addresses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ descriptors: chunk }),
        signal,
      }),
    )
    Object.assign(out, res.addresses)
  }
  return out
}

export async function fetchAddressTxs<T = unknown>(address: string, after?: string, signal?: AbortSignal): Promise<T> {
  const query = after ? `&after=${encodeURIComponent(after)}` : ""
  return json<T>(await fetch(`/api/v1/onchain/txs?address=${encodeURIComponent(address)}${query}`, { signal }))
}

export async function fetchAddressUtxos<T = unknown>(address: string, signal?: AbortSignal): Promise<T> {
  return json<T>(await fetch(`/api/v1/onchain/utxos?address=${encodeURIComponent(address)}`, { signal }))
}

export type TxResponse = { tx: TxDetail; tipHeight: number | null }

/** One transaction for the drill-down drawer, with the tip height for confirmations. */
export async function fetchTx(txid: string, signal?: AbortSignal): Promise<TxResponse> {
  return json<TxResponse>(await fetch(`/api/v1/onchain/tx?txid=${encodeURIComponent(txid)}`, { signal }))
}

export type HistorySeries = { currency: string; series: Array<[number, number]> }

export async function fetchHistory(currency: SpotCurrency, signal?: AbortSignal): Promise<HistorySeries> {
  return json<HistorySeries>(await fetch(`/api/v1/market/history?currency=${currency}`, { signal }))
}

export type CandleSeries = { currency: string; granularity: number; candles: Candle[] }

/** Real OHLC for the Spot tile; `granularity` in seconds, `limit` clamped to 300 upstream. */
export async function fetchCandles(currency: SpotCurrency, granularity: number, limit: number, signal?: AbortSignal): Promise<CandleSeries> {
  return json<CandleSeries>(
    await fetch(`/api/v1/market/candles?currency=${currency}&granularity=${granularity}&limit=${limit}`, { signal }),
  )
}
