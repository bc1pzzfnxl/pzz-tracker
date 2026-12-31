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
  test("every profile describes its rule and phases", () => {
    for (const desc of STRATEGIES) {
      expect(desc.profile.tag.length).toBeGreaterThan(0)
      expect(desc.profile.rule.length).toBeGreaterThan(20)
      const labels = desc.profile.how.map((row) => row.label)
      if (desc.id === "MA_CROSS") expect(labels).toEqual(["Enter", "Exit"])
      else expect(labels).toEqual(["Enter", "Exit", "Cash"])
      for (const row of desc.profile.how) expect(row.text.trim().length).toBeGreaterThan(10)
    }
  })

  test("Dual MA embeds its Exit choice in the phase instead of a separate Cash tab", () => {
    const desc = describeStrategy("MA_CROSS")
    const exit = desc.profile.how.find((row) => row.label === "Exit")!
    expect(desc.profile.how.some((row) => row.label === "Cash")).toBe(false)
    expect(exit.control?.param).toBe("exitToFiat")
    expect(exit.control?.options.map((option) => option.label)).toEqual(["Sell all to cash", "Keep BTC"])
    expect(exit.control?.options.map((option) => option.value)).toEqual([true, false])
    expect(exit.control?.options[0]!.text).toContain("cash waits for the next bullish cross")
    expect(exit.control?.options[1]!.text).toContain("holding BTC through the bearish cross")
    expect(exit.control?.options[1]!.text).toContain("New deposits wait for the next bullish cross")
    const spec = desc.specs.find((entry) => entry.name === "exitToFiat")!
    expect(spec.hidden).toBe(true)
    expect(desc.specs.filter((entry) => !entry.hidden).map((entry) => entry.name)).toEqual([
      "matype",
      "fast",
      "slow",
    ])
    expect(desc.profile.rule).not.toContain("Exit to fiat")
    for (const row of desc.profile.how) {
      expect(row.text).not.toContain("Exit to fiat")
      for (const option of row.control?.options ?? []) expect(option.text).not.toContain("Exit to fiat")
    }
  })

  test("every phase control targets a boolean spec and covers both choices", () => {
    for (const desc of STRATEGIES) {
      for (const row of desc.profile.how) {
        if (!row.control) continue
        const spec = desc.specs.find((entry) => entry.name === row.control!.param)
        expect(spec?.kind).toBe("bool")
        expect(spec?.hidden).toBe(true)
        expect(row.control.options.map((option) => option.value).sort()).toEqual([false, true])
        expect(row.control.label.length).toBeGreaterThan(5)
        for (const option of row.control.options) {
          expect(option.label.length).toBeGreaterThan(3)
          expect(option.text.length).toBeGreaterThan(20)
        }
      }
    }
  })

  test("every parameter carries a plain-language hint", () => {
    for (const desc of STRATEGIES) {
      for (const spec of desc.specs) {
        expect(spec.hint.trim().length).toBeGreaterThan(25)
      }
    }
  })

  test("RSI Base Buy and Dip Buy explain their different triggers", () => {
    const specs = describeStrategy("RSI_DCA").specs
    const baseBuy = specs.find((spec) => spec.name === "baseBuy")!
    const dipBuy = specs.find((spec) => spec.name === "dipBuy")!
    expect(baseBuy.hint).toContain("new money")
    expect(baseBuy.hint).toContain("deposit days")
    expect(dipBuy.hint).toContain("every day")
    expect(dipBuy.hint).toContain("below Oversold")
    expect(baseBuy.hint).not.toBe(dipBuy.hint)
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
