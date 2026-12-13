import { describe, expect, test } from "bun:test"
import { computePnl, priceLookup, type Utxo } from "./pnl"

const utxo = (sats: number, blockTime: number, confirmed = true, address?: string): Utxo => ({
  txid: `tx${sats}-${blockTime}`,
  vout: 0,
  value: sats,
  status: { confirmed, block_time: blockTime },
  address,
})

describe("priceLookup", () => {
  test("steps to the nearest earlier point and clamps both ends", () => {
    const series: Array<[number, number]> = [
      [1_000_000, 10],
      [2_000_000, 20],
      [3_000_000, 30],
    ]
    const at = priceLookup(series)
    expect(at(0)).toBe(10)
    expect(at(1_500)).toBe(10)
    expect(at(2_500)).toBe(20)
    expect(at(9_999)).toBe(30)
  })
})

describe("computePnl", () => {
  test("cost basis prices each confirmed UTXO at first-seen, ignores mempool", () => {
    const at = priceLookup([
      [1_000_000, 10_000],
      [2_000_000, 20_000],
      [3_000_000, 40_000],
    ])
    const result = computePnl(
      [utxo(50_000_000, 1_500), utxo(25_000_000, 2_500), utxo(10_000_000, 3_000, false)],
      at,
      50_000,
    )
    // 0.5 BTC @ 10k + 0.25 BTC @ 20k = 10k cost, then current 0.75 BTC @ 50k = 37.5k
    expect(result.costBasisFiat).toBe(10_000)
    expect(result.currentFiat).toBe(37_500)
    expect(result.unrealizedFiat).toBe(27_500)
    expect(result.unrealizedPct).toBe(275)
    expect(result.totalSats).toBe(75_000_000)
    expect(result.pendingSats).toBe(10_000_000)
    expect(result.rows).toHaveLength(2)
    expect(result.avgBuyPrice).toBeCloseTo(13_333.33, 1)
  })

  test("no confirmed coins reports zeros, not NaN", () => {
    const result = computePnl([utxo(1_000, 1, false)], () => 0, 50_000)
    expect(result.costBasisFiat).toBe(0)
    expect(result.unrealizedPct).toBe(0)
    expect(result.avgBuyPrice).toBe(0)
    expect(result.hasManual).toBe(false)
  })

  test("a manual amount replaces the estimate for its address", () => {
    const at = priceLookup([
      [1_000_000, 10_000],
      [2_000_000, 20_000],
    ])
    const result = computePnl(
      [utxo(50_000_000, 1_500, true, "a1"), utxo(25_000_000, 2_500, true, "a2")],
      at,
      50_000,
      { a1: 8_000 },
    )
    // a1 now costs what was invested (8k); a2 keeps its 0.25 BTC @ 20k estimate
    expect(result.costBasisFiat).toBe(13_000)
    expect(result.unrealizedFiat).toBe(37_500 - 13_000)
    expect(result.hasManual).toBe(true)
    expect(result.rows.find((row) => row.utxo.address === "a1")?.costFiat).toBe(8_000)
  })

  test("a manual amount is prorated across that address's coins by sats", () => {
    const result = computePnl(
      [utxo(40_000_000, 1_500, true, "a1"), utxo(10_000_000, 1_600, true, "a1")],
      () => 1,
      50_000,
      { a1: 10_000 },
    )
    const costs = result.rows.map((row) => row.costFiat).sort((a, b) => b - a)
    expect(costs).toEqual([8_000, 2_000])
    expect(result.costBasisFiat).toBe(10_000)
  })

  test("overrides for unknown addresses or bad amounts are ignored", () => {
    const result = computePnl([utxo(50_000_000, 1_500, true, "a1")], () => 10_000, 50_000, { nope: 1, a1: -5 })
    expect(result.hasManual).toBe(false)
    expect(result.costBasisFiat).toBe(5_000)
  })
})
