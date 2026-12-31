// Strategy roster + param registry: TS mirror of pzz-bench `strategy.go`.
// The web engine is daily-only, so candle counts ARE days.

import { ema, macd, rsi, sma } from "./indicators"
import type { Ohlc } from "./engine"

export type SignalAction = "BUY" | "SELL" | "HOLD"

export interface Signal {
  action: SignalAction
  weight: number // 0..1 of available cash (buy) or BTC (sell)
  tag: string
}

export interface StrategyState {
  cash: number
  btc: number
  totalInjected: number
}

export interface Strategy {
  readonly id: string
  readonly name: string
  readonly warmup: number
  compute(candles: Ohlc[]): void
  onCandle(index: number, state: StrategyState): Signal
}

const HOLD: Signal = { action: "HOLD", weight: 0, tag: "" }

/** Dual moving-average crossover. */
export class MaCross implements Strategy {
  readonly id = "MA_CROSS"
  readonly name: string
  readonly warmup: number
  private fastMA: number[] = []
  private slowMA: number[] = []
  constructor(
    private matype: "SMA" | "EMA" = "EMA",
    private fast = 21,
    private slow = 55,
    private exitToFiat = true,
  ) {
    this.name = `${matype} Crossover (${fast}/${slow})`
    // First index where both averages are valid AND the previous pair exists,
    // so the first crossover is evaluated instead of skipped.
    this.warmup = slow
  }
  compute(candles: Ohlc[]): void {
    const closes = candles.map((c) => c.close)
    this.fastMA = this.matype === "EMA" ? ema(closes, this.fast) : sma(closes, this.fast)
    this.slowMA = this.matype === "EMA" ? ema(closes, this.slow) : sma(closes, this.slow)
    this.seed = false
  }
  private seed = false
  onCandle(i: number): Signal {
    if (i < this.warmup) return HOLD
    const fN = this.fastMA[i]
    const fP = this.fastMA[i - 1]
    const sN = this.slowMA[i]
    const sP = this.slowMA[i - 1]
    if ([fN, fP, sN, sP].some(Number.isNaN)) return HOLD
    // Regime entry: a window that opens mid-uptrend has no fresh cross to
    // catch, so the first decidable candle takes the position it is already in.
    if (!this.seed && fN > sN) {
      this.seed = true
      return { action: "BUY", weight: 1, tag: `start bullish deploy` }
    }
    if (!this.seed && fN < sN) this.seed = true
    if (fP <= sP && fN > sN) return { action: "BUY", weight: 1, tag: `MA cross ${this.fast}/${this.slow}` }
    if (fP >= sP && fN < sN) {
      return this.exitToFiat ? { action: "SELL", weight: 1, tag: "MA cross under" } : { ...HOLD, tag: "bearish pause" }
    }
    return fN < sN ? { ...HOLD, tag: "bearish pause" } : HOLD
  }
}

/** RSI dip accumulator over dry powder from periodic injections. */
export class RsiDca implements Strategy {
  readonly id = "RSI_DCA"
  readonly name: string
  readonly warmup: number
  private r: number[] = []
  // 0 (not NaN): the first simulated candle carries the initial capital, and
  // that deposit must count as an injection or a lump-sum RSI_DCA never buys.
  private prevInjected = 0
  constructor(
    private period = 14,
    private oversold = 30,
    private overbought = 75,
    private baseBuy = 0.25,
    private dipBuy = 1,
    private takeProfit = 0,
  ) {
    this.name = `RSI Dip Accumulator (RSI ${period})`
    // RSI's first valid value is at index `period`, and the strategy only reads
    // the current value, so that candle can already decide.
    this.warmup = period
  }
  compute(candles: Ohlc[]): void {
    this.r = rsi(candles.map((c) => c.close), this.period)
    this.prevInjected = 0
  }
  onCandle(i: number, state: StrategyState): Signal {
    const v = this.r[i]
    if (i < this.warmup || Number.isNaN(v)) return HOLD
    const injectedHere = state.totalInjected > (Number.isNaN(this.prevInjected) ? 0 : this.prevInjected)
    this.prevInjected = state.totalInjected
    if (v < this.oversold && state.cash > 0) {
      return { action: "BUY", weight: this.dipBuy, tag: `RSI(${this.period})=${v.toFixed(1)} < ${this.oversold} dip` }
    }
    if (v < this.oversold) return { ...HOLD, tag: "dry powder empty" }
    if (injectedHere && v <= 70 && state.cash > 0) {
      return { action: "BUY", weight: this.baseBuy, tag: `inject@RSI ${v.toFixed(1)}` }
    }
    if (v > this.overbought && this.takeProfit > 0 && state.btc > 0) {
      return { action: "SELL", weight: this.takeProfit, tag: `RSI(${this.period})=${v.toFixed(1)} > ${this.overbought} TP` }
    }
    return HOLD
  }
}

/** MACD momentum trend. */
export class MacdTrend implements Strategy {
  readonly id = "MACD_TREND"
  readonly name: string
  readonly warmup: number
  private md: number[] = []
  private sg: number[] = []
  constructor(
    private fast = 12,
    private slow = 26,
    private signal = 9,
    private zeroLine = true,
  ) {
    this.name = `MACD Trend (${fast}/${slow}/${signal})`
    // Signal is valid from slow+signal-2; a crossover needs the previous pair
    // too, so slow+signal-1 is the first decidable candle.
    this.warmup = slow + signal - 1
  }
  compute(candles: Ohlc[]): void {
    const m = macd(candles.map((c) => c.close), this.fast, this.slow, this.signal)
    this.md = m.macd
    this.sg = m.signal
    this.seed = false
  }
  private seed = false
  onCandle(i: number): Signal {
    if (i < this.warmup || i >= this.md.length) return HOLD
    const cur = this.md[i]
    const prev = this.md[i - 1]
    const curS = this.sg[i]
    const prevS = this.sg[i - 1]
    if ([cur, prev, curS, prevS].some(Number.isNaN)) return HOLD
    if (!this.seed && cur > curS) {
      this.seed = true
      if (this.zeroLine && cur >= 0) return { ...HOLD, tag: "MACD bull filtered above zero" }
      return { action: "BUY", weight: 1, tag: `start bullish deploy` }
    }
    if (!this.seed && cur < curS) this.seed = true
    if (prev <= prevS && cur > curS) {
      if (this.zeroLine && cur >= 0) return { ...HOLD, tag: "MACD bull filtered above zero" }
      return { action: "BUY", weight: 1, tag: `MACD ${cur.toFixed(2)} crosses ${curS.toFixed(2)}` }
    }
    if (prev >= prevS && cur < curS) {
      return { action: "SELL", weight: 1, tag: `MACD ${cur.toFixed(2)} crosses ${curS.toFixed(2)}` }
    }
    return HOLD
  }
}

/** 200-week SMA valuation multiplier (window in daily candles). */
export class Macro200W implements Strategy {
  readonly id = "MACRO_200W"
  readonly name: string
  readonly warmup: number
  private ratio: number[] = []
  private window: number
  constructor(
    private weeks = 200,
    private maxMult = 3, // kept for signature parity with pzz-bench; it never sized an order
    private overvaluedRatio = 2.5,
  ) {
    this.window = weeks * 7
    this.name = `200W SMA Valuation (${weeks}w)`
    // The ratio exists from window-1, and the strategy reads only that value.
    this.warmup = Math.max(1, this.window - 1)
  }
  compute(candles: Ohlc[]): void {
    const closes = candles.map((c) => c.close)
    const avg = sma(closes, this.window)
    this.ratio = closes.map((c, i) => (Number.isNaN(avg[i]) || avg[i] <= 0 ? NaN : c / avg[i]))
  }
  onCandle(i: number, state: StrategyState): Signal {
    const r = this.ratio[i]
    if (i < this.warmup || Number.isNaN(r)) return { ...HOLD, tag: "warming up 200W SMA" }
    if (r > this.overvaluedRatio) return { ...HOLD, tag: `ratio ${r.toFixed(2)} hoard` }
    if (r <= 1 && state.cash > 0) {
      return { action: "BUY", weight: 1, tag: `ratio ${r.toFixed(2)} <= 1.0 deploy all cash` }
    }
    // Mid band: deploy while price is not overvalued. The threshold is the
    // parameter itself — a hardcoded 1.5 made every ratio >= 1.5 inert.
    if (state.cash > 0 && r <= this.overvaluedRatio) {
      return { action: "BUY", weight: 1, tag: `ratio ${r.toFixed(2)} within ${this.overvaluedRatio}x deploy` }
    }
    return { ...HOLD, tag: `ratio ${r.toFixed(2)} wait` }
  }
}

// --- registry (mirrors Go ParamSpec roster: display, bounds, defaults, axes)

export type ParamKind = "int" | "float" | "bool" | "select"

export interface ParamSpec {
  name: string
  display: string
  kind: ParamKind
  min?: number
  max?: number
  step?: number
  options?: string[]
  default: number | string | boolean
  axis: boolean
  /** Plain-language explanation for the info button beside this control's label. */
  hint: string
  /** True when a strategy phase owns the control instead of Profile parameters. */
  hidden?: boolean
}

export type ParamValues = Record<string, number | string | boolean>

/** One option of a boolean choice rendered inside a strategy phase. */
export interface StrategyPhaseOption {
  value: boolean
  label: string
  /** Consequence of choosing this option, shown right under the control. */
  text: string
}

/** A choice embedded in a phase so the decision and its outcome read together. */
export interface StrategyPhaseControl {
  param: string
  /** Accessible name of the choice control. */
  label: string
  options: StrategyPhaseOption[]
}

/** One phase of a profile: what happens in that phase, plus an optional inline
 *  control that edits a boolean parameter without leaving the explanation. */
export interface StrategyPhase {
  label: string
  text: string
  control?: StrategyPhaseControl
}

/** Copy for the strategy card: what the profile is, in one line, and how it
 *  actually trades across its Enter / Exit / Cash phases. */
export interface StrategyProfile {
  tag: string
  rule: string
  how: StrategyPhase[]
}

export interface StrategyDesc {
  id: string
  name: string
  profile: StrategyProfile
  specs: ParamSpec[]
  axes: [string, string]
  build(p: ParamValues): Strategy
}

const num = (p: ParamValues, name: string, fallback: number): number => {
  const v = p[name]
  return typeof v === "number" && Number.isFinite(v) ? v : fallback
}
const str = (p: ParamValues, name: string, fallback: string): string => {
  const v = p[name]
  return typeof v === "string" ? v : fallback
}
const bool = (p: ParamValues, name: string, fallback: boolean): boolean => {
  const v = p[name]
  return typeof v === "boolean" ? v : fallback
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

export const STRATEGIES: StrategyDesc[] = [
  {
    id: "MA_CROSS",
    name: "Dual MA Crossover",
    profile: {
      tag: "Trend",
      rule: "Buys with all available cash when the fast average crosses above the slow one. On a bearish cross, the Exit choice either sells everything back to cash or keeps holding BTC.",
      how: [
        {
          label: "Enter",
          text: "The fast moving average (SMA or EMA) crosses above the slow one; if the window opens already bullish, it buys on the first decidable day",
        },
        {
          label: "Exit",
          text: "When the fast MA crosses below the slow MA:",
          control: {
            param: "exitToFiat",
            label: "Exit choice on a bearish cross",
            options: [
              {
                value: true,
                label: "Sell all to cash",
                text: "Sells all BTC to cash. That cash waits for the next bullish cross, and new deposits wait there too.",
              },
              {
                value: false,
                label: "Keep BTC",
                text: "Keeps holding BTC through the bearish cross. New deposits wait for the next bullish cross; nothing is sold.",
              },
            ],
          },
        },
      ],
    },
    specs: [
      {
        name: "matype",
        display: "MA Type",
        kind: "select",
        options: ["SMA", "EMA"],
        default: "EMA",
        axis: false,
        hint: "How each moving average is calculated. SMA treats every day equally; EMA gives more weight to recent prices and turns faster.",
      },
      {
        name: "fast",
        display: "Fast MA",
        kind: "int",
        min: 2,
        max: 300,
        step: 1,
        default: 21,
        axis: true,
        hint: "Number of days in the faster moving average. It reacts sooner to price moves and must stay below Slow MA.",
      },
      {
        name: "slow",
        display: "Slow MA",
        kind: "int",
        min: 3,
        max: 400,
        step: 1,
        default: 55,
        axis: true,
        hint: "Number of days in the slower moving average. It follows the longer trend and must stay above Fast MA.",
      },
      {
        name: "exitToFiat",
        display: "Exit choice",
        kind: "bool",
        default: true,
        axis: false,
        hidden: true,
        hint: "Controlled in the Exit phase: Sell all to cash parks proceeds for the next bullish cross; Keep BTC holds through the bearish cross and lets new deposits wait.",
      },
    ],
    axes: ["fast", "slow"],
    build: (p) => {
      const fast = Math.round(num(p, "fast", 21))
      const slow = Math.round(num(p, "slow", 55))
      if (!(fast >= 2 && slow >= 3)) {
        throw new StrategyBuildError("Fast MA must be at least 2 and slow MA at least 3.", ["fast", "slow"])
      }
      if (fast >= slow) {
        throw new StrategyBuildError(`Fast MA (${fast}) must be shorter than slow MA (${slow}).`, ["fast", "slow"])
      }
      return new MaCross(str(p, "matype", "EMA") === "SMA" ? "SMA" : "EMA", fast, slow, bool(p, "exitToFiat", true))
    },
  },
  {
    id: "RSI_DCA",
    name: "RSI Dip Accumulator",
    profile: {
      tag: "Reversion",
      rule: "Keeps dry powder and buys in slices: each day RSI is below Oversold it spends Dip Buy % of available cash; when new money lands with RSI at or above Oversold and at or under 70, it spends Base Buy %; optionally sells TP Sell % above Take Profit RSI.",
      how: [
        {
          label: "Enter",
          text: "While RSI is under Oversold, spends Dip Buy % of available cash each day it stays there. When new money lands (initial capital included) with RSI at or above Oversold and at or under 70, spends Base Buy % of available cash instead. Deposits with RSI above 70 wait in cash",
        },
        {
          label: "Exit",
          text: "RSI above Take Profit RSI sells TP Sell % of the BTC held; TP Sell % at 0 never sells",
        },
        {
          label: "Cash",
          text: "Dry powder waits in cash for a dip below Oversold or for a later deposit landing with RSI at or under 70",
        },
      ],
    },
    specs: [
      {
        name: "period",
        display: "RSI Period",
        kind: "int",
        min: 2,
        max: 100,
        step: 1,
        default: 14,
        axis: false,
        hint: "Number of days used to calculate RSI (Relative Strength Index), a momentum gauge from 0 to 100. Shorter periods react faster; the first Period days are warmup.",
      },
      {
        name: "oversold",
        display: "Oversold",
        kind: "float",
        min: 5,
        max: 50,
        step: 1,
        default: 30,
        axis: true,
        hint: "RSI level treated as a dip. Every day RSI is below it, Dip Buy % of available cash is spent. Must stay below Take Profit RSI.",
      },
      {
        name: "overbought",
        display: "Take Profit RSI",
        kind: "float",
        min: 55,
        max: 95,
        step: 1,
        default: 75,
        axis: true,
        hint: "RSI level treated as overbought. RSI above it sells TP Sell % of the BTC held. Must stay above Oversold; TP Sell % at 0 turns selling off.",
      },
      {
        name: "baseBuy",
        display: "Base Buy %",
        kind: "float",
        min: 1,
        max: 100,
        step: 1,
        default: 25,
        axis: false,
        hint: "Share of available cash spent when new money lands (initial capital counts) and RSI is at or above Oversold and at or under 70. It only acts on deposit days; deposits arriving above RSI 70 wait in cash.",
      },
      {
        name: "dipBuy",
        display: "Dip Buy %",
        kind: "float",
        min: 1,
        max: 100,
        step: 1,
        default: 100,
        axis: false,
        hint: "Share of available cash spent every day RSI is below Oversold, whether or not a deposit arrived that day. It repeats while cash remains.",
      },
      {
        name: "takeProfit",
        display: "TP Sell %",
        kind: "float",
        min: 0,
        max: 100,
        step: 5,
        default: 0,
        axis: false,
        hint: "Share of the BTC held that is sold when RSI is above Take Profit RSI. At 0, the strategy never sells.",
      },
    ],
    axes: ["oversold", "overbought"],
    build: (p) => {
      const period = Math.round(num(p, "period", 14))
      const oversold = num(p, "oversold", 30)
      const overbought = num(p, "overbought", 75)
      const baseBuy = num(p, "baseBuy", 25) / 100
      const dipBuy = num(p, "dipBuy", 100) / 100
      const takeProfit = num(p, "takeProfit", 0) / 100
      // Mirrors the Go guards: an out-of-range period used to build a strategy
      // whose RSI is all NaN, so it silently ran with 0 trades and 0 sats.
      if (!(period >= 2 && period <= 100)) {
        throw new StrategyBuildError("RSI period must be between 2 and 100.", ["period"])
      }
      if (!(oversold >= 5 && oversold < overbought && overbought <= 95)) {
        throw new StrategyBuildError(
          "Oversold must be below Take Profit RSI, with Oversold at least 5 and Take Profit RSI at most 95.",
          ["oversold", "overbought"],
        )
      }
      if (!(baseBuy > 0) || !(dipBuy > 0) || takeProfit < 0) {
        throw new StrategyBuildError("Base buy and dip buy must be above 0, and take profit cannot be negative.", [
          "baseBuy",
          "dipBuy",
          "takeProfit",
        ])
      }
      return new RsiDca(period, oversold, overbought, clamp(baseBuy), clamp(dipBuy), clamp(takeProfit))
    },
  },
  {
    id: "MACD_TREND",
    name: "MACD Momentum Trend",
    profile: {
      tag: "Momentum",
      rule: "Rides MACD crossovers: buys with all available cash when MACD crosses above its signal line and sells everything when it crosses back below. With the zero-line filter on, it buys only when MACD is below zero.",
      how: [
        {
          label: "Enter",
          text: "MACD crosses above its signal line; if the window opens already bullish and the filter allows it, it buys on the first decidable day",
        },
        {
          label: "Exit",
          text: "MACD crosses below its signal line: all BTC sold to cash",
        },
        {
          label: "Cash",
          text: "Holds cash between signals; with Zero-line filter on, bullish crosses at or above zero are skipped",
        },
      ],
    },
    specs: [
      {
        name: "fast",
        display: "MACD Fast",
        kind: "int",
        min: 2,
        max: 120,
        step: 1,
        default: 12,
        axis: true,
        hint: "Shorter average used to build the MACD momentum line. Must be shorter than MACD Slow.",
      },
      {
        name: "slow",
        display: "MACD Slow",
        kind: "int",
        min: 5,
        max: 400,
        step: 1,
        default: 26,
        axis: true,
        hint: "Longer average used to build the MACD momentum line. Must be longer than MACD Fast.",
      },
      {
        name: "signal",
        display: "MACD Signal",
        kind: "int",
        min: 2,
        max: 100,
        step: 1,
        default: 9,
        axis: false,
        hint: "Smoothing average of the MACD line. MACD crossing its signal line gives the buy and sell cues.",
      },
      {
        name: "zeroLine",
        display: "Zero-line filter",
        kind: "bool",
        default: true,
        axis: false,
        hint: "On: only buy when MACD crosses above its signal line below zero. Off: take every bullish cross, wherever it happens.",
      },
    ],
    axes: ["fast", "slow"],
    build: (p) => {
      const fast = Math.round(num(p, "fast", 12))
      const slow = Math.round(num(p, "slow", 26))
      const signal = Math.round(num(p, "signal", 9))
      if (!(fast >= 2 && slow >= 5 && signal >= 2)) {
        throw new StrategyBuildError("MACD fast must be at least 2, slow at least 5, and signal at least 2.", [
          "fast",
          "slow",
          "signal",
        ])
      }
      if (fast >= slow) {
        throw new StrategyBuildError(`MACD fast (${fast}) must be shorter than slow (${slow}).`, ["fast", "slow"])
      }
      return new MacdTrend(fast, slow, signal, bool(p, "zeroLine", true))
    },
  },
  {
    id: "MACRO_200W",
    name: "200W SMA Valuation",
    profile: {
      tag: "Valuation",
      rule: "Buys with all available cash whenever price is at or under the overvalued multiple of its trend SMA, and hoards cash while price is above it. It never sells.",
      how: [
        {
          label: "Enter",
          text: "Price divided by the trend SMA is at or under Overvalued x (including below 1x): spends all available cash at the next open",
        },
        {
          label: "Exit",
          text: "Never sells; it only stops buying",
        },
        {
          label: "Cash",
          text: "Stores new deposits while the ratio is above Overvalued x and deploys them once it falls back under",
        },
      ],
    },
    specs: [
      {
        name: "weeks",
        display: "Trend SMA (weeks)",
        kind: "int",
        min: 20,
        max: 300,
        step: 10,
        default: 200,
        axis: true,
        hint: "Length of the trend average in weeks (200W is about four years). Longer windows smooth the trend more; the first window is warmup.",
      },
      {
        name: "ratio",
        display: "Overvalued x",
        kind: "float",
        min: 1.2,
        max: 4,
        step: 0.1,
        default: 2.5,
        axis: true,
        hint: "Multiple of the trend average the strategy is willing to pay. It buys while price is at or below this many times the average (2.5 = 250%); higher buys at richer prices.",
      },
    ],
    // maxMult is not an axis any more: it never changed a signal, so every cell
    // in that column ran the same backtest. `weeks` genuinely moves the average.
    axes: ["ratio", "weeks"],
    build: (p) => {
      const weeks = Math.round(num(p, "weeks", 200))
      const ratio = num(p, "ratio", 2.5)
      if (!(weeks >= 20 && weeks <= 300)) {
        throw new StrategyBuildError("Trend SMA must be between 20 and 300 weeks.", ["weeks"])
      }
      if (!(ratio > 1)) throw new StrategyBuildError("Overvalued ratio must be above 1.", ["ratio"])
      return new Macro200W(weeks, 3, ratio)
    },
  },
]

/** A parameter combination that cannot build a strategy, naming the controls
 *  involved so the bench can mark them instead of only printing the message. */
export class StrategyBuildError extends Error {
  readonly params: string[]
  constructor(message: string, params: string[]) {
    super(message)
    this.name = "StrategyBuildError"
    this.params = params
  }
}

export function describeStrategy(id: string): StrategyDesc {
  const d = STRATEGIES.find((s) => s.id === id)
  if (!d) throw new Error(`Unknown strategy: ${id}.`)
  return d
}

export function defaultParams(desc: StrategyDesc): ParamValues {
  const out: ParamValues = {}
  for (const s of desc.specs) out[s.name] = s.default
  return out
}

export function buildStrategy(id: string, p: ParamValues): Strategy {
  return describeStrategy(id).build(p)
}
