// Bounded gap scan: derive, ask the batch address feed, stop after a run of unused
// indices, keep the used addresses plus the next unused receive address. The
// fetcher is injected so tests never touch the network.

import type { AddressStats } from "@/lib/mempool"
import type { KeyStandard, ScriptStandard } from "./descriptor"
import { deriveChain, standardsForKey } from "./hd"

export type StatsFetcher = (addresses: string[]) => Promise<Record<string, AddressStats | undefined>>

export type ActiveAddress = {
  address: string
  chain: 0 | 1
  index: number
}

export type GapScanResult = {
  standard: ScriptStandard
  activeAddresses: ActiveAddress[]
  nextReceiveAddress: string
  lastScannedAt: number
  scannedStandards: ScriptStandard[]
}

export type GapScanOptions = { gapLimit: number; maxAddresses: number; batchSize: number; standard?: ScriptStandard }
const DEFAULT_OPTIONS: GapScanOptions = { gapLimit: 20, maxAddresses: 100, batchSize: 40 }

/** Progress for the scanning label: addresses checked so far. */
export type ScanProgress = (checked: number, standard: ScriptStandard) => void

function used(stats: AddressStats | undefined): boolean {
  return !!stats && (stats.chain_stats.tx_count > 0 || stats.mempool_stats.tx_count > 0)
}

/** Scan one chain until `gapLimit` consecutive unused indices, bounded. */
async function scanChain(
  extkey: string,
  standard: ScriptStandard,
  chain: 0 | 1,
  fetchStats: StatsFetcher,
  options: GapScanOptions,
  onProgress?: ScanProgress,
): Promise<{ scanned: number; active: ActiveAddress[]; lastUsed: number }> {
  const active: ActiveAddress[] = []
  let reached = 0
  let lastUsed = -1
  let checked = 0
  while (reached < options.maxAddresses) {
    const count = Math.min(options.batchSize, options.maxAddresses - reached)
    const batch = deriveChain(extkey, standard, chain, reached, count)
    const stats = await fetchStats(batch.map((entry) => entry.address))
    for (const entry of batch) {
      if (used(stats[entry.address])) {
        active.push({ address: entry.address, chain, index: entry.index })
        lastUsed = entry.index
      }
    }
    reached += count
    checked += count
    onProgress?.(checked, standard)
    // Indices scanned so far are 0..reached-1; the unused run is everything after
    // lastUsed, so stop once at least gapLimit unused indices are behind it.
    if (reached >= lastUsed + options.gapLimit + 1) break
  }
  return { scanned: reached, active, lastUsed }
}

/** Resolve an extended pubkey to its active addresses. Returns null when no
    probed standard shows any on-chain history. */
export async function runGapScan(
  extkey: string,
  key: KeyStandard,
  fetchStats: StatsFetcher,
  partialOptions: Partial<GapScanOptions> = {},
  onProgress?: ScanProgress,
): Promise<GapScanResult | null> {
  const options = { ...DEFAULT_OPTIONS, ...partialOptions }
  const scannedStandards: ScriptStandard[] = []

  // A descriptor names its script type: probe that one instead of guessing.
  for (const standard of options.standard ? [options.standard] : standardsForKey(key)) {
    scannedStandards.push(standard)
    const receive = await scanChain(extkey, standard, 0, fetchStats, options, onProgress)
    if (receive.active.length === 0) continue

    const change = await scanChain(extkey, standard, 1, fetchStats, options, onProgress)
    const nextIndex = receive.lastUsed + 1
    const nextReceive = deriveChain(extkey, standard, 0, nextIndex, 1)[0].address
    return {
      standard,
      activeAddresses: [...receive.active, ...change.active],
      nextReceiveAddress: nextReceive,
      lastScannedAt: Date.now(),
      scannedStandards,
    }
  }

  return {
    standard: scannedStandards[scannedStandards.length - 1] ?? "p2wpkh",
    activeAddresses: [],
    nextReceiveAddress: "",
    lastScannedAt: Date.now(),
    scannedStandards,
  }
}
