import { describe, expect, test } from "bun:test"
import { buildStrategy, defaultParams, describeStrategy, STRATEGIES, StrategyBuildError } from "./strategies"

function buildError(id: string, patch: Record<string, number>): StrategyBuildError {
  const desc = describeStrategy(id)
  try {
    buildStrategy(id, { ...defaultParams(desc), ...patch })
  } catch (e) {
    if (e instanceof StrategyBuildError) return e
    throw e
  }
  throw new Error("expected the build to fail")
}

describe("strategy profiles", () => {
  test("every profile describes its rule and Enter/Exit/Cash rows", () => {
    for (const desc of STRATEGIES) {
      expect(desc.profile.tag.length).toBeGreaterThan(0)
      expect(desc.profile.rule.length).toBeGreaterThan(20)
      expect(desc.profile.how.map((row) => row.label)).toEqual(["Enter", "Exit", "Cash"])
      for (const row of desc.profile.how) expect(row.text.trim().length).toBeGreaterThan(10)
    }
  })
})

describe("strategy build errors", () => {
  test("every profile builds with its defaults", () => {
    for (const desc of STRATEGIES) expect(() => buildStrategy(desc.id, defaultParams(desc))).not.toThrow()
  })

  test("MACD names the fast and slow controls when fast is not shorter", () => {
    const err = buildError("MACD_TREND", { fast: 40, slow: 26 })
    expect(err.message).toBe("MACD fast (40) must be shorter than slow (26).")
    expect(err.params).toEqual(["fast", "slow"])
  })

  test("Dual MA names the fast and slow controls", () => {
    expect(buildError("MA_CROSS", { fast: 60, slow: 55 }).params).toEqual(["fast", "slow"])
  })

  test("RSI names the oversold and take-profit controls", () => {
    expect(buildError("RSI_DCA", { oversold: 80, overbought: 75 }).params).toEqual(["oversold", "overbought"])
  })

  test("Valuation names the single control at fault", () => {
    expect(buildError("MACRO_200W", { ratio: 1 }).params).toEqual(["ratio"])
  })

  test("an unknown strategy stays a plain error", () => {
    expect(() => describeStrategy("NOPE")).toThrow("Unknown strategy: NOPE.")
  })
})
