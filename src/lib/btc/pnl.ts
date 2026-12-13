// Unrealized PnL the BlueWallet-Portfolio way: confirmed UTXOs only, each priced at
// its first-seen time; mempool coins stay out of the cost basis (veille §2, §5).

import { SATS_PER_BTC } from "./portfolio"

export type Utxo = {
  txid: string
  vout: number
  value: number
  status: { confirmed: boolean; block_time?: number }
  /** The address that owns it, when the feed knows it — the key for manual cost basis. */
  address?: string
}

export type PricedUtxo = {
  utxo: Utxo
  sats: number
  firstSeen: number
  priceAtFirstSeen: number
  costFiat: number
  currentFiat: number
}

export type PnlResult = {
  rows: PricedUtxo[]
  costBasisFiat: number
  currentFiat: number
  unrealizedFiat: number
  unrealizedPct: number
  avgBuyPrice: number
  totalSats: number
  pendingSats: number
  /** True when at least one Source's manual invested amount replaced the estimate. */
  hasManual: boolean
}

/** `priceAt(seconds)` returns the historical price per BTC at that time. */
export type PriceAt = (seconds: number) => number

/**
 * `costOverrides` maps an address to the fiat actually put in for its coins, in
 * the display currency. It replaces the first-seen estimate for that address,
 * prorated across its confirmed coins by sats; unset addresses keep the estimate.
 */
export function computePnl(
  utxos: Utxo[],
  priceAt: PriceAt,
  currentPricePerBtc: number,
  costOverrides: Record<string, number> = {},
): PnlResult {
  const confirmed = utxos.filter((u) => u.status.confirmed)
  const rows: PricedUtxo[] = confirmed.map((utxo) => {
    const firstSeen = utxo.status.block_time ?? 0
    const priceAtFirstSeen = priceAt(firstSeen)
    return {
      utxo,
      sats: utxo.value,
      firstSeen,
      priceAtFirstSeen,
      costFiat: (utxo.value / SATS_PER_BTC) * priceAtFirstSeen,
      currentFiat: (utxo.value / SATS_PER_BTC) * currentPricePerBtc,
    }
  })

  let hasManual = false
  for (const [address, fiat] of Object.entries(costOverrides)) {
    if (!Number.isFinite(fiat) || fiat < 0) continue
    const sourceRows = rows.filter((row) => row.utxo.address === address)
    const sourceSats = sourceRows.reduce((sum, row) => sum + row.sats, 0)
    if (sourceSats <= 0) continue
    for (const row of sourceRows) row.costFiat = (fiat * row.sats) / sourceSats
    hasManual = true
  }

  const costBasisFiat = rows.reduce((sum, r) => sum + r.costFiat, 0)
  const totalSats = rows.reduce((sum, r) => sum + r.sats, 0)
  const currentFiat = (totalSats / SATS_PER_BTC) * currentPricePerBtc
  const unrealizedFiat = currentFiat - costBasisFiat
  return {
    rows,
    costBasisFiat,
    currentFiat,
    unrealizedFiat,
    unrealizedPct: costBasisFiat > 0 ? (unrealizedFiat / costBasisFiat) * 100 : 0,
    avgBuyPrice: totalSats > 0 ? (costBasisFiat / totalSats) * SATS_PER_BTC : 0,
    totalSats,
    pendingSats: utxos.filter((u) => !u.status.confirmed).reduce((sum, u) => sum + u.value, 0),
    hasManual,
  }
}

/** A price lookup over a `[time, price]` series, stepped to the nearest earlier
    point (the caller passes the same currency as `currentPricePerBtc`). */
export function priceLookup(series: Array<[number, number]>): PriceAt {
  return (seconds: number) => {
    const target = seconds * 1000
    let lo = 0
    let hi = series.length - 1
    if (hi < 0) return 0
    if (target <= series[0][0]) return series[0][1]
    if (target >= series[hi][0]) return series[hi][1]
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (series[mid][0] <= target) lo = mid
      else hi = mid
    }
    return series[lo][1]
  }
}
