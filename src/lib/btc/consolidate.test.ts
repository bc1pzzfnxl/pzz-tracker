import { describe, expect, test } from "bun:test"
import { bucketUtxos, consolidationPlan, estimateVSize, expensiveCount, INPUT_VBYTES } from "./consolidate"

describe("estimateVSize", () => {
  test("adds inputs, outputs and overhead, rounded up", () => {
    // 2 × P2WPKH (68) + 1 output (31) + 10.5 overhead = 177.5 → 178
    expect(estimateVSize(["p2wpkh", "p2wpkh"], 1)).toBe(178)
  })

  test("script types weigh what they weigh", () => {
    expect(INPUT_VBYTES.p2pkh).toBe(148)
    expect(INPUT_VBYTES["p2sh-p2wpkh"]).toBe(91)
    expect(INPUT_VBYTES.p2wpkh).toBe(68)
    expect(INPUT_VBYTES.p2tr).toBe(58)
    expect(estimateVSize(["p2tr"], 1)).toBe(Math.ceil(58 + 31 + 10.5))
  })

  test("outputs floor at one", () => {
    expect(estimateVSize(["p2wpkh"], 0)).toBe(estimateVSize(["p2wpkh"], 1))
  })
})

describe("consolidationPlan", () => {
  const coins = [
    { sats: 1_000_000, standard: "p2wpkh" as const },
    { sats: 2_000_000, standard: "p2wpkh" as const },
  ]

  test("prices the sweep and reports its share of the value", () => {
    const plan = consolidationPlan(coins, 10, 1)
    // 2×68 + 31 + 10.5 = 177.5 → 178 vB × 10 = 1,780 sats on 3M (0.059%)
    expect(plan?.vsize).toBe(178)
    expect(plan?.feeSats).toBe(1780)
    expect(plan?.netSats).toBe(3_000_000 - 1780)
    expect(plan?.costPct).toBeCloseTo(0.0593, 3)
    expect(plan?.dusty).toBe(false)
  })

  test("flags a dust result", () => {
    const plan = consolidationPlan([{ sats: 600 }], 10, 1)
    expect(plan?.dusty).toBe(true)
    expect(plan?.netSats).toBe(0)
  })

  test("refuses empty input and nonsense rates", () => {
    expect(consolidationPlan([], 10, 1)).toBeNull()
    expect(consolidationPlan(coins, 0, 1)).toBeNull()
    expect(consolidationPlan(coins, -5, 1)).toBeNull()
  })
})

describe("bucketUtxos", () => {
  test("sorts coins into the fixed bands", () => {
    const buckets = bucketUtxos([{ sats: 50_000 }, { sats: 500_000 }, { sats: 5_000_000 }, { sats: 50_000_000 }])
    expect(buckets.map((b) => b.count)).toEqual([1, 1, 1, 1])
    expect(buckets[3].sats).toBe(50_000_000)
  })

  test("empty stays empty", () => {
    expect(bucketUtxos([]).every((b) => b.count === 0)).toBe(true)
  })
})

describe("expensiveCount", () => {
  test("flags coins that cost over half their value to move", () => {
    // A 68 vB input at 10 sat/vB costs 680 sats to move.
    const coins = [{ sats: 1_000, standard: "p2wpkh" as const }, { sats: 100_000, standard: "p2wpkh" as const }]
    expect(expensiveCount(coins, 10)).toBe(1)
    expect(expensiveCount(coins, 1)).toBe(0)
  })
})
