// Production adapters for the wallet feed loaders: the Worker routes under
// /api/v1 plus the fees endpoint. Only the provider imports this module.

import {
  fetchAddressStats,
  fetchAddressTxs,
  fetchAddressUtxos,
  fetchCandles,
  fetchHistory,
  fetchSpot,
} from "@/lib/api"
import type { MempoolTx } from "@/lib/btc/activity"
import type { Utxo } from "@/lib/btc/pnl"
import type { CandlesFetcher, Fees, WalletFetchers } from "./feeds"

export const httpWalletFetchers: WalletFetchers = {
  fetchSpot: (signal) => fetchSpot(signal),
  fetchAddressStats: (addresses, signal) => fetchAddressStats(addresses, signal),
  fetchHistory: (currency, signal) => fetchHistory(currency, signal),
  fetchFees: (signal) =>
    fetch("/api/v1/market/fees", { signal })
      .then((res) => (res.ok ? (res.json() as Promise<Fees>) : null))
      .catch(() => null),
  fetchAddressUtxos: (address, signal) => fetchAddressUtxos<Utxo[]>(address, signal),
  fetchAddressTxs: (address, after, signal) => fetchAddressTxs<MempoolTx[]>(address, after, signal),
}

export const httpCandlesFetcher: CandlesFetcher = (currency, granularity, limit, signal) =>
  fetchCandles(currency, granularity, limit, signal)
