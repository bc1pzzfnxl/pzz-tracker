// Consolidation math: what it costs to sweep confirmed coins into fewer outputs.
// Pure estimation, no network, no signing — the wallet stays watch-only.

import type { ScriptStandard } from "./descriptor"

export const DUST_SATS = 546

/** Typical input vsize per script type (witness-discounted). Unknown defaults to
    P2WPKH, the modern standard this wallet probes first. */
export const INPUT_VBYTES: Record<ScriptStandard, number> = {
  p2pkh: 148,
  "p2sh-p2wpkh": 91,
  p2wpkh: 68,
  p2wsh: 105,
  p2tr: 58,
}

const OUTPUT_VBYTES = 31 // P2WPKH output
const TX_OVERHEAD_VBYTES = 10.5 // version, varints, locktime

export function inputVBytes(standard: ScriptStandard | undefined): number {
  return standard ? INPUT_VBYTES[standard] : INPUT_VBYTES.p2wpkh
}

/** Estimated virtual size for sweeping `inputs` into `outputs` P2WPKH outputs. */
export function estimateVSize(standards: Array<ScriptStandard | undefined>, outputs = 1): number {
  const inputs = standards.reduce((sum, standard) => sum + inputVBytes(standard), 0)
  return Math.ceil(inputs + Math.max(1, Math.floor(outputs)) * OUTPUT_VBYTES + TX_OVERHEAD_VBYTES)
}

export type ConsolidationPlan = {
  inputs: number
  outputs: number
  vsize: number
  feeSats: number
  grossSats: number
  netSats: number
  /** Fee as a share of the swept value — the number that says go or wait. */
  costPct: number
  /** The consolidated output would be dust below this many sats. */
  dusty: boolean
}

/** The sweep plan for `sats` at `satPerVb`, or null when there is nothing to sweep. */
export function consolidationPlan(
  coins: Array<{ sats: number; standard?: ScriptStandard }>,
  satPerVb: number,
  outputs = 1,
): ConsolidationPlan | null {
  if (coins.length === 0 || !(satPerVb > 0)) return null
  const vsize = estimateVSize(
    coins.map((coin) => coin.standard),
    outputs,
  )
  const feeSats = Math.ceil(vsize * satPerVb)
  const grossSats = coins.reduce((sum, coin) => sum + coin.sats, 0)
  const netSats = Math.max(0, grossSats - feeSats)
  return {
    inputs: coins.length,
    outputs: Math.max(1, Math.floor(outputs)),
    vsize,
    feeSats,
    grossSats,
    netSats,
    costPct: grossSats > 0 ? (feeSats / grossSats) * 100 : 0,
    dusty: netSats < DUST_SATS,
  }
}

/** Value buckets for the Coins histogram: fixed sats bands, counts and totals. */
export const UTXO_BUCKETS = [
  { label: "<100k", max: 100_000 },
  { label: "100k–1M", max: 1_000_000 },
  { label: "1M–10M", max: 10_000_000 },
  { label: ">10M", max: Number.MAX_SAFE_INTEGER },
] as const

export type UtxoBucket = { label: string; count: number; sats: number }

/** Sort coins into the fixed bands, oldest design first: no dynamic binning. */
export function bucketUtxos(coins: Array<{ sats: number }>): UtxoBucket[] {
  const buckets: UtxoBucket[] = UTXO_BUCKETS.map(({ label }) => ({ label, count: 0, sats: 0 }))
  for (const coin of coins) {
    const index = UTXO_BUCKETS.findIndex(({ max }) => coin.sats < max)
    buckets[index === -1 ? buckets.length - 1 : index].count++
    buckets[index === -1 ? buckets.length - 1 : index].sats += coin.sats
  }
  return buckets
}

/**
 * Coins that cost more than half their value to move at this rate: sweeping
 * them now is burning money. (Cost to move one coin ≈ its input vsize × rate.)
 */
export function expensiveCount(coins: Array<{ sats: number; standard?: ScriptStandard }>, satPerVb: number): number {
  return coins.filter((coin) => coin.sats > 0 && inputVBytes(coin.standard) * satPerVb > coin.sats / 2).length
}
