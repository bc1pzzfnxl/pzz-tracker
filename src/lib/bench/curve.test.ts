import { describe, expect, test } from "bun:test"
import { buildCurveData } from "./curve"
import { runBench, type Ohlc } from "./engine"
import { startIndexFor } from "./run"
import { dayKey } from "./windows"
import { STRATEGIES, buildStrategy, defaultParams, describeStrategy } from "./strategies"

const money = {
  initialCapital: 1000,
  weeklyDCA: 50,
  feeRate: 0.001,
  slippageRate: 0.0005,
  baseline: "PURE_DCA" as const,
}

const wave = (i: number) => 100 + 20 * Math.sin(i / 7) + i * 0.05

function candles(count: number, price: (i: number) => number, start = Date.UTC(2024, 0, 1)): Ohlc[] {
  return Array.from({ length: count }, (_, i) => {
    const p = price(i)
    return { time: start + i * 86_400_000, open: p, high: p, low: p, close: p }
  })
}

function runCurve(id: string, list: Ohlc[], patch: Record<string, number | boolean> = {}) {
  const desc = describeStrategy(id)
  const params = { ...defaultParams(desc), ...patch }
  const built = buildStrategy(id, params)
  const range = { start: dayKey(list[list.length - 365]!.time), end: dayKey(list[list.length - 1]!.time) }
  const start = startIndexFor(list, range, built.warmup)
  const result = runBench(list, { ...money, startIndex: start }, built)
  const curve = buildCurveData({ candles: list, source: "binance", desc, params, result })
  return { curve, result, desc, params, range }
}

describe("strategy curve trace", () => {
  test("rows, executions and stats match the engine run for all four profiles", () => {
    const list = candles(1600, wave)
    for (const desc of STRATEGIES) {
      const { curve, result } = runCurve(desc.id, list)
      expect(curve.rows.length).toBe(result.points.length)
      expect(curve.rows[0]?.time).toBe(result.points[0]?.t)
      expect(curve.rows.at(-1)?.time).toBe(result.points.at(-1)?.t)
      expect(curve.stats.trades).toBe(result.stats.trades)
      expect(curve.stats.equityAlpha).toBe(result.stats.equityAlpha)
      const executions = curve.events.filter((event) => event.executed)
      expect(executions.length).toBe(result.trades.length)
      expect(executions.map((event) => [event.time, event.side])).toEqual(
        result.trades.map((trade) => [trade.time, trade.side]),
      )
      expect(executions.every((event) => event.kind === "buy" || event.kind === "sell" || event.kind === "seed")).toBe(true)
    }
  })

  test("marks and executed events carry engine fills; signal-only events have no quantity", () => {
    const list = candles(1600, wave)
    const { curve, result } = runCurve("MA_CROSS", list)
    expect(result.trades.length).toBeGreaterThan(0)
    expect(curve.marks).toHaveLength(result.trades.length)
    result.trades.forEach((trade, index) => {
      const mark = curve.marks[index]!
      expect(mark.time).toBe(trade.time)
      expect(mark.price).toBe(trade.price)
      expect(mark.btc).toBe(trade.btc)
      expect(mark.grossUsd).toBe(trade.grossUsd)
      expect(mark.feeUsd).toBe(trade.feeUsd)
      expect(mark.netUsd).toBe(trade.netUsd)
      const match = curve.events.find(
        (event) => event.executed && event.time === trade.time && event.side === trade.side,
      )
      expect(match?.fill).toEqual({
        price: trade.price,
        btc: trade.btc,
        grossUsd: trade.grossUsd,
        feeUsd: trade.feeUsd,
        netUsd: trade.netUsd,
      })
    })
    const signals = curve.events.filter((event) => !event.executed)
    expect(signals.length).toBeGreaterThan(0)
    for (const signal of signals) {
      expect(signal.fill).toBeUndefined()
      expect("btc" in signal).toBe(false)
    }

    const mark = curve.marks[0]!
    const row = curve.rows.find((candidate) => candidate.time === mark.time)!
    const prefix = mark.side === "BUY" ? "buy" : "sell"
    expect(row[`${prefix}Btc`]).toBe(mark.btc)
    expect(row[`${prefix}GrossUsd`]).toBe(mark.grossUsd)
    expect(row[`${prefix}FeeUsd`]).toBe(mark.feeUsd)
    expect(row[`${prefix}NetUsd`]).toBe(mark.netUsd)
  })

  test("curve rows stop at the selected end date when the loaded series continues", () => {
    const list = candles(1600, wave)
    const desc = describeStrategy("MA_CROSS")
    const params = defaultParams(desc)
    const built = buildStrategy(desc.id, params)
    const endIndex = 1200
    const range = { start: dayKey(list[1000]!.time), end: dayKey(list[endIndex]!.time) }
    const start = startIndexFor(list, range, built.warmup)
    const result = runBench(list.slice(0, endIndex + 1), { ...money, startIndex: start }, built)
    const curve = buildCurveData({ candles: list, source: "binance", desc, params, result })
    expect(curve.rows.length).toBe(result.points.length)
    expect(curve.rows.at(-1)?.time).toBe(list[endIndex]!.time)
  })

  test("profile thresholds and indicator keys describe each strategy", () => {
    const list = candles(1600, wave)
    const rsi = runCurve("RSI_DCA", list).curve
    expect(rsi.primaryDomain).toEqual([0, 100])
    expect(rsi.thresholds.map((threshold) => threshold.key)).toEqual(["oversold", "baseMax", "overbought"])
    expect(rsi.secondaryKey).toBeUndefined()

    const macd = runCurve("MACD_TREND", list).curve
    expect(macd.secondaryKey).toBe("secondary")
    expect(macd.histKey).toBe("hist")
    expect(macd.thresholds.map((threshold) => threshold.key)).toEqual(["zero"])

    const ma = runCurve("MA_CROSS", list).curve
    expect(ma.secondaryKey).toBe("secondary")
    expect(ma.secondaryLabel).toContain("Slow")
    expect(ma.thresholds).toEqual([])

    const macro = runCurve("MACRO_200W", list).curve
    expect(macro.thresholds.map((threshold) => threshold.key)).toEqual(["ratio"])
    expect(macro.secondaryKey).toBeUndefined()
  })

  test("MACD crosses record their zero-line filter state", () => {
    const list = candles(1600, wave)
    const filtered = runCurve("MACD_TREND", list, { zeroLine: true }).curve
    expect(filtered.events.some((event) => event.kind === "cross-up")).toBe(true)
    expect(filtered.events.some((event) => event.kind === "cross-down")).toBe(true)
    expect(filtered.events.some((event) => event.kind === "filtered")).toBe(true)
    expect(filtered.events.filter((event) => event.kind === "filtered").every((event) => event.label.includes("filtered"))).toBe(true)

    const open = runCurve("MACD_TREND", list, { zeroLine: false }).curve
    expect(open.events.some((event) => event.kind === "filtered")).toBe(false)
    expect(open.events.some((event) => event.kind === "cross-up")).toBe(true)
  })

  test("MA cross-down is marked filtered when Exit keeps BTC", () => {
    const list = candles(1600, wave)
    const on = runCurve("MA_CROSS", list, { exitToFiat: true }).curve
    expect(on.events.some((event) => event.kind === "cross-down")).toBe(true)
    expect(on.events.some((event) => event.kind === "filtered")).toBe(false)

    const off = runCurve("MA_CROSS", list, { exitToFiat: false }).curve
    expect(off.events.some((event) => event.kind === "filtered")).toBe(true)
    expect(off.events.some((event) => event.kind === "cross-down")).toBe(false)
    expect(off.stats.sells).toBe(0)
    expect(
      off.events
        .filter((event) => event.kind === "filtered")
        .every((event) => event.label === "Cross below · ignored, keeping BTC"),
    ).toBe(true)
  })
})
