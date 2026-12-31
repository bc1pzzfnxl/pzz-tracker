// Production bench engine: TS port of pzz-bench Run() + metrics.
// Zero look-ahead: signals at close(i) fill at open(i+1). No network here.

import { maxDrawdown } from "./indicators"
import type { Ohlc } from "./engine-types"
import type { Strategy } from "./strategies"
import { assertValidSeries } from "./validate"

export type { Ohlc } from "./engine-types"
export { maxDrawdown } from "./indicators"

/** Bump when the backtest arithmetic, fills or metric definitions change. */
export const ENGINE_VERSION = "bench-engine-1"

export type BaselineType = "PURE_DCA" | "LUMP_SUM"

export interface BenchConfig {
  initialCapital: number
  weeklyDCA: number
  feeRate: number // decimal, e.g. 0.001
  slippageRate: number // decimal, e.g. 0.0005
  baseline: BaselineType
  /** Absolute candle index where BOTH portfolios start. The UI computes it as
   *  the later of the window start and each strategy's warmup, so no run or
   *  parameter-grid cell begins before its indicators are valid. Defaults to
   *  the strategy warmup (or the later of window start and warmup with
   *  `windowDays`). */
  startIndex?: number
  /** Trailing window length in candles; the start is clamped to at least the
   *  strategy warmup so indicators still warm up on pre-window candles. */
  windowDays?: number
}

export interface BenchPoint {
  t: number
  stratEquity: number
  baseEquity: number
  stratSats: number
  baseSats: number
}

/** Execution economics carried by trade markers and executed rule events.
 *  All values are the engine's unrounded numbers, never reconstructed from
 *  equity or curve deltas. */
export interface TradeFill {
  /** Fill price per BTC in USD, including slippage. */
  price: number
  /** Exact BTC quantity bought or sold on this execution. */
  btc: number
  /** Gross USD trade value at fill price: `btc * price`, before fees. */
  grossUsd: number
  /** Fee paid in USD on this execution. */
  feeUsd: number
  /** Net USD cash flow including the fee: a BUY debits `gross + fee`; a SELL
   *  credits `gross - fee`. */
  netUsd: number
}

export interface BenchTrade extends TradeFill {
  side: "BUY" | "SELL"
  tag: string
  time: number
}

export interface BenchStats {
  finalStrat: number
  finalBase: number
  satsStrat: number
  satsBase: number
  satsAlpha: number
  equityAlpha: number
  mddStrat: number
  mddBase: number
  /** Strategy executions (buys + sells). */
  trades: number
  /** Fees paid by the strategy, already deducted from `finalStrat`. */
  strategyFees: number
  /** Fees paid by the DCA baseline on every buy, already deducted from `finalBase`. */
  baselineFees: number
  /** Non-empty baseline buys executed (initial lump sum if any, plus weekly top-ups). */
  baselineBuys: number
  /** Total capital contributed to the strategy over the simulated window. */
  invested: number
  /** Simulated days (excludes the indicator warmup). */
  days: number
  /** Candles skipped before the simulated window (window offset, not warmup). */
  warmup: number
  /** The strategy's own indicator warmup length. */
  indicatorWarmup: number
}

export interface BenchResult {
  strategyName: string
  /** Absolute candle index where the simulation starts. */
  startIndex: number
  points: BenchPoint[]
  trades: BenchTrade[]
  stats: BenchStats
}

/** Monday-start week bucket. Epoch day 0 (1970-01-01) was a Thursday, so
 *  shifting by 3 aligns buckets to Mondays. A boundary CROSSING (rather than
 *  "is Monday") means a feed missing Monday still injects on the next candle. */
function mondayWeek(tMs: number): number {
  return Math.floor((Math.floor(tMs / 86_400_000) + 3) / 7)
}

/**
 * How many weekly top-ups the simulation actually makes from `startIndex`, and
 * their total. Shared by the engine's loop and the money summary so the number
 * the screen promises is the number it simulates.
 */
export function weeklyDeposits(
  candles: Ohlc[],
  startIndex: number,
  weekly: number,
): { deposits: number; total: number } {
  let deposits = 0
  if (weekly > 0) {
    for (let i = Math.max(1, startIndex + 1); i < candles.length; i++) {
      if (mondayWeek(candles[i].time) !== mondayWeek(candles[i - 1].time)) deposits++
    }
  }
  return { deposits, total: deposits * weekly }
}

export function validateConfig(cfg: BenchConfig): void {
  if (!(cfg.initialCapital >= 0)) throw new Error("initial capital must be >= 0")
  if (!(cfg.weeklyDCA >= 0)) throw new Error("weekly DCA must be >= 0")
  // One of the two has to put money in, or there is nothing to compare.
  if (cfg.initialCapital <= 0 && cfg.weeklyDCA <= 0) throw new Error("the plan contributes nothing")
  if (!(cfg.feeRate >= 0) || cfg.feeRate >= 0.5) throw new Error("fee rate out of range")
  if (!(cfg.slippageRate >= 0) || cfg.slippageRate >= 0.5) throw new Error("slippage out of range")
  if (cfg.baseline !== "PURE_DCA" && cfg.baseline !== "LUMP_SUM") throw new Error("unknown baseline")
  if (cfg.startIndex !== undefined && (!Number.isInteger(cfg.startIndex) || cfg.startIndex < 0)) {
    throw new Error("startIndex must be a non-negative integer")
  }
  if (cfg.windowDays !== undefined && (!Number.isInteger(cfg.windowDays) || cfg.windowDays <= 0)) {
    throw new Error("windowDays must be a positive integer")
  }
}

export function runBench(candles: Ohlc[], cfg: BenchConfig, strategy: Strategy): BenchResult {
  if (candles.length < 3) throw new Error("need at least 3 candles")
  validateConfig(cfg)
  // A corrupt, gapped or out-of-order series must fail loudly: silently
  // absorbing it turned "unknown" into plausible zeros and shifted deposits.
  assertValidSeries(candles)
  strategy.compute(candles)

  // Both portfolios are simulated over the SAME explicit window. By default it
  // starts at the strategy's warmup boundary: starting the baseline earlier
  // would let it compound for hundreds of days while the strategy sits out its
  // warmup, which made long-warmup strategies look broken. `startIndex` fixes
  // the window across a parameter sweep; `windowDays` keeps pre-window candles
  // available for indicator warmup instead of slicing them away.
  const byWindow = cfg.windowDays && cfg.windowDays > 0 ? candles.length - Math.round(cfg.windowDays) : undefined
  const requested = cfg.startIndex ?? (byWindow !== undefined ? Math.max(strategy.warmup, byWindow) : strategy.warmup)
  const start = Math.max(0, Math.min(requested, candles.length - 1))
  const days = candles.length - start
  if (days < 30) {
    throw new Error(
      `${strategy.name} needs at least ${start + 30} daily candles to be simulated (${candles.length} loaded)`,
    )
  }

  let sCash = cfg.initialCapital
  let sBTC = 0
  let sFees = 0
  let sInj = cfg.initialCapital
  let bCash = cfg.initialCapital
  let bBTC = 0
  let bInj = cfg.initialCapital
  let bFees = 0
  let bBuys = 0
  let pending: { action: "BUY" | "SELL" | "HOLD"; weight: number; tag: string } = { action: "HOLD", weight: 0, tag: "" }
  const trades: BenchTrade[] = []
  const points: BenchPoint[] = []
  const sInjections: number[] = []
  const bInjections: number[] = []
  const dca = cfg.baseline === "PURE_DCA"

  const fillBuy = (cash: number, open: number) => {
    const fee = cash * cfg.feeRate
    const price = open * (1 + cfg.slippageRate)
    return { got: (cash - fee) / price, fee, price }
  }

  for (let i = start; i < candles.length; i++) {
    const c = candles[i]
    if (i === start) {
      // A weekly-only plan starts with no lump sum: zero cash is not a buy.
      if (bCash > 0) {
        const r = fillBuy(bCash, c.open)
        bBTC += r.got
        bFees += r.fee
        bBuys += 1
        bCash = 0
      }
      sInjections.push(cfg.initialCapital)
      bInjections.push(cfg.initialCapital)
    } else if (
      dca &&
      cfg.weeklyDCA > 0 &&
      candles[i - 1] &&
      mondayWeek(c.time) !== mondayWeek(candles[i - 1].time)
    ) {
      sCash += cfg.weeklyDCA
      sInj += cfg.weeklyDCA
      bCash += cfg.weeklyDCA
      bInj += cfg.weeklyDCA
      sInjections.push(cfg.weeklyDCA)
      bInjections.push(cfg.weeklyDCA)
      const r = fillBuy(bCash, c.open)
      bBTC += r.got
      bFees += r.fee
      bBuys += 1
      bCash = 0
    } else {
      sInjections.push(0)
      bInjections.push(0)
    }

    if (pending.action === "BUY" && sCash > 0 && pending.weight > 0) {
      const spent = sCash * Math.min(1, pending.weight)
      const r = fillBuy(spent, c.open)
      sBTC += r.got
      sCash -= spent
      sFees += r.fee
      trades.push({
        side: "BUY",
        price: r.price,
        btc: r.got,
        grossUsd: r.got * r.price,
        feeUsd: r.fee,
        netUsd: spent,
        tag: pending.tag,
        time: c.time,
      })
    } else if (pending.action === "SELL" && sBTC > 0 && pending.weight > 0) {
      const sold = sBTC * Math.min(1, pending.weight)
      const price = c.open * (1 - cfg.slippageRate)
      const gross = sold * price
      const fee = gross * cfg.feeRate
      const net = gross - fee
      sCash += net
      sFees += fee
      trades.push({
        side: "SELL",
        price,
        btc: sold,
        grossUsd: gross,
        feeUsd: fee,
        netUsd: net,
        tag: pending.tag,
        time: c.time,
      })
      sBTC -= sold
    }

    points.push({
      t: c.time,
      stratEquity: sCash + sBTC * c.close,
      baseEquity: bCash + bBTC * c.close,
      stratSats: Math.floor(Math.max(0, sBTC) * 1e8),
      baseSats: Math.floor(Math.max(0, bBTC) * 1e8),
    })

    const sig = strategy.onCandle(i, { cash: sCash, btc: sBTC, totalInjected: sInj })
    pending = sig.action === "HOLD" ? { action: "HOLD", weight: 0, tag: sig.tag } : sig
  }

  const stratEq = points.map((p) => p.stratEquity)
  const baseEq = points.map((p) => p.baseEquity)
  const finalStrat = stratEq[stratEq.length - 1] ?? 0
  const finalBase = baseEq[baseEq.length - 1] ?? 0
  const satsStrat = points[points.length - 1]?.stratSats ?? 0
  const satsBase = points[points.length - 1]?.baseSats ?? 0

  // Drawdown on injection-adjusted returns chained into a NAV, NOT on raw
  // equity and NOT on equity/cumulative-injected: the latter dilutes early
  // gains whenever a deposit lands (a flat price after a jump would report a
  // -34% drawdown that never happened). Chained returns remove each deposit
  // before dividing, so a flat series stays flat.
  const nav = (equity: number[], injections: number[]) => {
    const out: number[] = []
    let value = NaN
    for (let i = 0; i < equity.length; i++) {
      const inj = injections[i] ?? 0
      if (i === 0) {
        value = inj > 0 ? equity[i] / inj : 1
      } else if (equity[i - 1] > 0) {
        value *= (equity[i] - inj) / equity[i - 1]
      }
      out.push(value)
    }
    return out.filter((v) => Number.isFinite(v))
  }
  const navStrat = nav(stratEq, sInjections).filter((v) => Number.isFinite(v))
  const navBase = nav(baseEq, bInjections).filter((v) => Number.isFinite(v))

  return {
    strategyName: strategy.name,
    startIndex: start,
    points,
    trades,
    stats: {
      finalStrat,
      finalBase,
      satsStrat,
      satsBase,
      satsAlpha: satsBase > 0 ? ((satsStrat - satsBase) / satsBase) * 100 : NaN,
      equityAlpha: finalBase > 0 ? ((finalStrat - finalBase) / finalBase) * 100 : NaN,
      mddStrat: maxDrawdown(navStrat),
      mddBase: maxDrawdown(navBase),
      invested: sInj,
      days,
      warmup: start,
      indicatorWarmup: strategy.warmup,
      trades: trades.length,
      strategyFees: sFees,
      baselineFees: bFees,
      baselineBuys: bBuys,
    },
  }
}
