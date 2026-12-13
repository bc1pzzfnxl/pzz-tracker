import { describe, expect, test } from "bun:test"
import { isNoisyPlan, moneyPlan, weeklyShare } from "./money"

describe("money plan", () => {
  test("invest now puts the lump in and switches the baseline to lump sum", () => {
    expect(moneyPlan("now", 1000, 50)).toEqual({
      mode: "now",
      initialCapital: 1000,
      weeklyDCA: 0,
      baseline: "LUMP_SUM",
    })
  })

  test("invest weekly starts from nothing and buys every deposit", () => {
    expect(moneyPlan("weekly", 1000, 50)).toEqual({
      mode: "weekly",
      initialCapital: 0,
      weeklyDCA: 50,
      baseline: "PURE_DCA",
    })
  })

  test("both keeps the lump and the weekly stream", () => {
    expect(moneyPlan("both", 1000, 50)).toEqual({
      mode: "both",
      initialCapital: 1000,
      weeklyDCA: 50,
      baseline: "PURE_DCA",
    })
  })

  test("$10,000 now plus $10/week is flagged as noise", () => {
    // 2 years of $10/week is $1,040, about 9% of the total.
    expect(weeklyShare(10_000, 1040)).toBeCloseTo(0.094, 3)
    expect(isNoisyPlan(10_000, 1040)).toBe(true)
    expect(isNoisyPlan(1000, 1040)).toBe(false)
  })

  test("there is nothing to compare without a lump sum", () => {
    expect(weeklyShare(0, 1040)).toBeNull()
    expect(isNoisyPlan(0, 1040)).toBe(false)
  })

  test("a lump sum with no weekly stream is not noise", () => {
    expect(isNoisyPlan(1000, 0)).toBe(false)
  })
})
