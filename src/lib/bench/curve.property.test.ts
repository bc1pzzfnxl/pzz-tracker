import { expect } from "bun:test"
import { gen, property } from "@anomaly/tear/pbt"
import { propTest } from "@anomaly/tear/pbt/bun"
import { buildCurveData } from "./curve"
import { runBench, type Ohlc } from "./engine"
import { moneyPlan } from "./money"
import { STRATEGIES, buildStrategy, defaultParams, describeStrategy } from "./strategies"

const DAY = 86_400_000
const START = Date.UTC(2020, 0, 1)
const IDS = STRATEGIES.map((strategy) => strategy.id) as [string, ...string[]]

/** Deterministic, valid 1,600-day OHLC series with alternating regimes. */
function seriesFor(seed: number): Ohlc[] {
  let state = (seed + 1) >>> 0
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
  let price = 150 + (seed % 700)
  const out: Ohlc[] = []
  for (let i = 0; i < 1600; i++) {
    const open = price
    const regime = Math.floor(i / 180) % 3
    const drift = regime === 0 ? 0.004 : regime === 1 ? -0.003 : 0.0005
    const close = Math.max(1, open * (1 + (rand() - 0.5) * 0.06 + drift))
    const high = Math.max(open, close) * (1 + rand() * 0.025)
    const low = Math.min(open, close) * (1 - rand() * 0.025)
    out.push({ time: START + i * DAY, open, high, low, close })
    price = close
  }
  return out
}

propTest(
  "benchmark chart data mirrors every generated engine execution",
  property(
    gen.int({ min: 0, max: 999_999 }),
    gen.constantFrom(...IDS),
    (seed, strategyId) => {
      const candles = seriesFor(seed)
      const desc = describeStrategy(strategyId)
      const params = defaultParams(desc)
      const plan = moneyPlan(25 + (seed % 200))
      const result = runBench(
        candles,
        { ...plan, feeRate: 0.001, slippageRate: 0.0005 },
        buildStrategy(strategyId, params),
      )
      const curve = buildCurveData({ candles, source: "binance", desc, params, result })

      expect(curve.rows.length, "row-count").toBe(result.points.length)
      expect(curve.rows[0]?.time, "first-row-time").toBe(result.points[0]?.t)
      expect(curve.rows.at(-1)?.time, "last-row-time").toBe(result.points.at(-1)?.t)
      expect(curve.stats.trades, "trade-count").toBe(result.stats.trades)
      expect(curve.stats.equityAlpha, "equity-alpha").toBe(result.stats.equityAlpha)
      expect(curve.marks.length, "mark-count").toBe(result.trades.length)

      const executed = curve.events.filter((event) => event.executed)
      expect(executed.length, "executed-event-count").toBe(result.trades.length)
      expect(
        executed.every((event) => event.kind === "buy" || event.kind === "sell" || event.kind === "seed"),
        "executed-kind",
      ).toBe(true)

      result.trades.forEach((trade, index) => {
        const mark = curve.marks[index]!
        expect(mark.time, "mark-time").toBe(trade.time)
        expect(mark.side, "mark-side").toBe(trade.side)
        expect(mark.price, "mark-price").toBe(trade.price)
        expect(mark.btc, "mark-btc").toBe(trade.btc)
        expect(mark.grossUsd, "mark-gross").toBe(trade.grossUsd)
        expect(mark.feeUsd, "mark-fee").toBe(trade.feeUsd)
        expect(mark.netUsd, "mark-net").toBe(trade.netUsd)

        const event = executed.find((candidate) => candidate.time === trade.time && candidate.side === trade.side)
        expect(event, "executed-event").toBeDefined()
        expect(event?.fill, "event-fill").toEqual({
          price: trade.price,
          btc: trade.btc,
          grossUsd: trade.grossUsd,
          feeUsd: trade.feeUsd,
          netUsd: trade.netUsd,
        })

        const row = curve.rows.find((candidate) => candidate.time === trade.time)
        expect(row, "trade-row").toBeDefined()
        const prefix = trade.side === "BUY" ? "buy" : "sell"
        expect(row?.[`${prefix}Btc`], "row-btc").toBe(trade.btc)
        expect(row?.[`${prefix}GrossUsd`], "row-gross").toBe(trade.grossUsd)
        expect(row?.[`${prefix}FeeUsd`], "row-fee").toBe(trade.feeUsd)
        expect(row?.[`${prefix}NetUsd`], "row-net").toBe(trade.netUsd)
      })

      const signals = curve.events.filter((event) => !event.executed)
      expect(signals.every((event) => event.fill === undefined), "signal-no-fill").toBe(true)
    },
  ),
)
