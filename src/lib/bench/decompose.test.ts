import { describe, expect, test } from "bun:test"
import { splitOutcome } from "./decompose"
import type { BenchResult, BenchStats } from "./engine"

function bench(patch: Partial<BenchStats>): BenchResult {
  const stats: BenchStats = {
    finalStrat: 15_966,
    finalBase: 12_388,
    satsStrat: 0,
    satsBase: 25_729_803,
    satsAlpha: -100,
    equityAlpha: 28.88,
    mddStrat: -0.342,
    mddBase: -0.654,
    trades: 24,
    strategyFees: 218,
    baselineFees: 0,
    baselineBuys: 1,
    invested: 11_400,
    days: 1460,
    warmup: 55,
    indicatorWarmup: 55,
    ...patch,
  }
  return {
    strategyName: "test",
    startIndex: 0,
    points: [{ t: 0, stratEquity: 0, baseEquity: 0, stratSats: 0, baseSats: 0 }],
    trades: [],
    stats,
  }
}

describe("splitOutcome", () => {
  test("the three parts reconcile to the final equity", () => {
    const split = splitOutcome(bench({}))!
    expect(split.paidIn + split.market - split.fees).toBeCloseTo(split.final, 9)
    expect(split.market).toBeCloseTo(15_966 - 11_400 + 218, 9)
  })
  test("fees are the difference between the gross and net market result", () => {
    const split = splitOutcome(bench({ strategyFees: 0 }))!
    expect(split.market).toBeCloseTo(15_966 - 11_400, 9)
    expect(split.paidIn + split.market - split.fees).toBeCloseTo(split.final, 9)
  })
  test("a strategy that never left cash has no market part", () => {
    const split = splitOutcome(bench({ finalStrat: 11_182, strategyFees: 218, invested: 11_400 }))!
    expect(split.market).toBeCloseTo(0, 9)
    expect(split.paidIn + split.market - split.fees).toBeCloseTo(split.final, 9)
  })
  test("a losing market result stays negative", () => {
    const split = splitOutcome(bench({ finalStrat: 9_000, strategyFees: 200, invested: 11_400 }))!
    expect(split.market).toBeCloseTo(-2_200, 9)
    expect(split.paidIn + split.market - split.fees).toBeCloseTo(split.final, 9)
  })
  test("refuses an unusable result", () => {
    expect(splitOutcome(bench({ finalStrat: Number.NaN }))).toBeNull()
    expect(splitOutcome(bench({ invested: Number.NaN }))).toBeNull()
    expect(splitOutcome(bench({ strategyFees: Number.POSITIVE_INFINITY }))).toBeNull()
  })
})
