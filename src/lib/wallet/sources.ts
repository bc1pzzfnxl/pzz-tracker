// Deterministic ownership of wallet addresses when Sources overlap, plus
// prorated manual cost basis for multi-address Sources.

import type { Spot, SpotCurrency } from "@/lib/mempool"
import type { Utxo } from "@/lib/btc/pnl"
import { addressesOf, type VaultSource } from "@/lib/vault"

/**
 * Map each address to the id of the first enabled Source that mentions it, so
 * overlapping Sources never double-count the same address. Disabled (paused)
 * Sources are ignored.
 */
export function claimSourceAddresses(sources: readonly VaultSource[]): Map<string, string> {
  const owners = new Map<string, string>()
  for (const source of sources) {
    if (!source.enabled) continue
    for (const address of addressesOf(source)) {
      if (!owners.has(address)) owners.set(address, source.id)
    }
  }
  return owners
}

/**
 * Find the first existing Source (enabled or paused) that already claims any of
 * the candidate addresses. A Source with `ignoreDescriptor` is skipped so
 * re-adding the same descriptor still upserts rather than reporting overlap.
 */
export function findOverlappingSource(
  sources: readonly VaultSource[],
  addresses: readonly string[],
  ignoreDescriptor?: string,
): VaultSource | null {
  const candidates = new Set(addresses)
  for (const source of sources) {
    if (ignoreDescriptor !== undefined && source.descriptor === ignoreDescriptor) continue
    if (addressesOf(source).some((address) => candidates.has(address))) return source
  }
  return null
}

/**
 * Per-address manual cost-basis overrides for `computePnl`, converted from each
 * Source's stored currency to the display currency at today's spot ratio. A
 * Source's `Invested` amount is prorated across its owned addresses by
 * confirmed UTXO sats, and ownership follows `claimSourceAddresses` so
 * overlapping Sources never double-assign an address.
 */
export function prorateInvestedOverrides(
  sources: readonly VaultSource[],
  spot: Spot | null,
  currency: SpotCurrency,
  utxos: readonly Utxo[],
): Record<string, number> {
  const out: Record<string, number> = {}
  const owners = claimSourceAddresses(sources)
  const display = spot ? spot[currency] : null

  for (const source of sources) {
    if (!source.enabled || !source.invested) continue
    const stored = spot ? spot[source.invested.currency] : null
    const rate = display && stored ? display / stored : 1
    const totalFiat = source.invested.fiat * rate
    if (!Number.isFinite(totalFiat) || totalFiat < 0) continue

    const owned = new Set(
      addressesOf(source).filter((address) => owners.get(address) === source.id),
    )
    if (owned.size === 0) continue

    const satsByAddress = new Map<string, number>()
    let totalSats = 0
    for (const utxo of utxos) {
      if (!utxo.status.confirmed || utxo.value <= 0) continue
      if (!utxo.address || !owned.has(utxo.address)) continue
      satsByAddress.set(utxo.address, (satsByAddress.get(utxo.address) ?? 0) + utxo.value)
      totalSats += utxo.value
    }
    if (totalSats <= 0) continue

    for (const [address, addressSats] of satsByAddress) {
      if (addressSats <= 0) continue
      out[address] = (totalFiat * addressSats) / totalSats
    }
  }

  return out
}
