import { describe, expect, test } from "bun:test"
import { runBench, type BenchConfig, type Ohlc } from "./engine"
import { rollingWindows, ROLLING_HORIZONS } from "./rolling"
import { buildStrategy, describeStrategy, Macro200W } from "./strategies"
import { dayKey } from "./windows"

const cfg: BenchConfig = {
  initialCapital: 1000,
  weeklyDCA: 50,
  feeRate: 0.001,
  slippageRate: 0.0005,
  baseline: "PURE_DCA",
}

function candles(count: number, start = Date.UTC(2024, 0, 1)): Ohlc[] {
  return Array.from({ length: count }, (_, i) => {
    const p = 100 + Math.sin(i / 7) * 12 + i * 0.04
    return { time: start + i * 86_400_000, open: p, high: p + 1, low: p - 1, close: p }
  })
}

const desc = describeStrategy("MA_CROSS")
const params = { matype: "EMA", fast: 2, slow: 3, exitToFiat: true }

describe("rolling windows", () => {
  test("steps candidate starts, excludes windows before warmup and keeps coverage", () => {
    const list = candles(500)
    const rolling = rollingWindows({
      candles: list,
      endDay: dayKey(list.at(-1)!.time),
      desc,
      params,
      money: cfg,
      horizons: [{ days: 100, label: "test" }],
      stepDays: 50,
    })
    const horizon = rolling.horizons[0]!
    expect(horizon.candidateCount).toBe(9)
    expect(horizon.includedCount).toBe(8)
    expect(horizon.excludedCount).toBe(1)
    expect(horizon.rows[0]!.status).toBe("excluded-warmup")
    expect(horizon.firstStart).toBe(dayKey(list[0]!.time))
    expect(horizon.lastStart).toBe(dayKey(list[400]!.time))
    expect(horizon.firstIncludedStart).toBe(dayKey(list[50]!.time))
    expect(horizon.lastIncludedStart).toBe(dayKey(list[400]!.time))
    expect(horizon.rows).toHaveLength(9)
    expect(horizon.rows.at(-1)!.end).toBe(dayKey(list[499]!.time))
  })

  test("an included window matches a direct runBench on the same slice", () => {
    const list = candles(500)
    const rolling = rollingWindows({
      candles: list,
      endDay: dayKey(list.at(-1)!.time),
      desc,
      params,
      money: cfg,
      horizons: [{ days: 100, label: "test" }],
      stepDays: 50,
    })
    const row = rolling.horizons[0]!.rows.find((candidate) => candidate.status === "included")!
    const strategy = buildStrategy(desc.id, params)
    const expected = runBench(list.slice(0, row.endIndex + 1), { ...cfg, startIndex: row.startIndex }, strategy)
    expect(row.startIndex).toBe(50)
    expect(row.endIndex).toBe(149)
    expect(row.satsAlpha).toBe(expected.stats.satsAlpha)
    expect(row.equityAlpha).toBe(expected.stats.equityAlpha)
    expect(row.finalStrat).toBe(expected.stats.finalStrat)
    expect(row.finalBase).toBe(expected.stats.finalBase)
    expect(row.strategyFees).toBe(expected.stats.strategyFees)
    expect(row.baselineFees).toBe(expected.stats.baselineFees)
    expect(row.stratReturn).toBeCloseTo(expected.stats.finalStrat / expected.stats.invested - 1, 9)
  })

  test("summary gives median, low, high and positive share over included windows only", () => {
    const list = candles(500)
    const rolling = rollingWindows({
      candles: list,
      endDay: dayKey(list.at(-1)!.time),
      desc,
      params,
      money: cfg,
      horizons: [{ days: 100, label: "test" }],
      stepDays: 50,
    })
    const horizon = rolling.horizons[0]!
    const values = horizon.rows
      .filter((row) => row.status === "included")
      .map((row) => row.satsAlpha!)
      .sort((a, b) => a - b)
    const median =
      values.length % 2 === 0
        ? (values[values.length / 2 - 1]! + values[values.length / 2]!) / 2
        : values[Math.floor(values.length / 2)]!
    expect(horizon.summary.satsAlpha!.median).toBeCloseTo(median, 9)
    expect(horizon.summary.satsAlpha!.low).toBe(values[0]!)
    expect(horizon.summary.satsAlpha!.high).toBe(values.at(-1)!)
    expect(horizon.summary.satsAlpha!.positiveShare).toBeCloseTo(
      (values.filter((value) => value > 0).length / values.length) * 100,
      9,
    )
    expect(horizon.summary.equityAlpha).not.toBeNull()
    expect(horizon.summary.stratReturn).not.toBeNull()
  })

  test("never runs past the selected end day", () => {
    const list = candles(500)
    const endDay = dayKey(list[399]!.time)
    const rolling = rollingWindows({
      candles: list,
      endDay,
      desc,
      params,
      money: cfg,
      horizons: [{ days: 100, label: "test" }],
      stepDays: 50,
    })
    expect(rolling.lastCandleDay).toBe(endDay)
    expect(rolling.horizons[0]!.rows.at(-1)!.end).toBe(endDay)
    expect(rolling.horizons[0]!.rows.some((row) => row.end > endDay)).toBe(false)
  })

  test("long warmup strategies list early candidates as excluded when no full window fits", () => {
    const list = candles(1800)
    const rolling = rollingWindows({
      candles: list,
      endDay: dayKey(list.at(-1)!.time),
      desc: describeStrategy("MACRO_200W"),
      params: { weeks: 200, ratio: 2.5 },
      money: cfg,
      horizons: [{ days: 300, label: "test" }],
      stepDays: 7,
    })
    const horizon = rolling.horizons[0]!
    expect(rolling.warmup).toBe(1399)
    expect(horizon.includedCount).toBeGreaterThan(0)
    expect(horizon.excludedCount).toBeGreaterThan(0)
    expect(horizon.rows.every((row) => (row.status === "excluded-warmup") === (row.startIndex < 1399))).toBe(true)
    expect(new Macro200W(200, 3, 2.5).warmup).toBe(1399)
  })

  test("defaults are the 1-year and 2-year weekly cohorts", () => {
    expect(ROLLING_HORIZONS.map((h) => h.days)).toEqual([365, 730])
    const list = candles(2920)
    const rolling = rollingWindows({
      candles: list,
      endDay: dayKey(list.at(-1)!.time),
      desc,
      params,
      money: cfg,
      stepDays: 7,
    })
    expect(rolling.horizons.map((h) => h.days)).toEqual([365, 730])
    expect(rolling.stepDays).toBe(7)
    expect(rolling.horizons[0]!.includedCount).toBeGreaterThan(300)
    expect(rolling.horizons[1]!.includedCount).toBeGreaterThan(200)
  })

  test("rejects a non-positive step", () => {
    expect(() =>
      rollingWindows({
        candles: candles(100),
        endDay: "2024-12-31",
        desc,
        params,
        money: cfg,
        stepDays: 0,
      }),
    ).toThrow(/stepDays/)
  })

  test("an empty history returns no rows", () => {
    const rolling = rollingWindows({ candles: [], endDay: "2024-12-31", desc, params, money: cfg, horizons: [{ days: 100, label: "test" }] })
    expect(rolling.lastCandleDay).toBeNull()
    expect(rolling.horizons[0]!.candidateCount).toBe(0)
    expect(rolling.horizons[0]!.summary.satsAlpha).toBeNull()
  })
})
