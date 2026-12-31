import type { BenchResult, Ohlc, TradeFill } from "@/lib/bench/engine"
import { ema, macd, rsi, sma } from "@/lib/bench/indicators"
import type { ParamSpec, ParamValues, StrategyDesc, StrategyPhase } from "@/lib/bench/strategies"
import { formatDate } from "@/lib/chart-format"

export type CurveRow = Record<string, unknown> & {
  date: Date
  time: number
  open: number
  high: number
  low: number
  close: number
  primary?: number
  secondary?: number
  hist?: number
}

export interface CurveMark extends TradeFill {
  date: Date
  time: number
  side: "BUY" | "SELL"
  tag: string
}

export interface CurveThreshold {
  key: string
  label: string
  value: number
  tone: "accent" | "data" | "positive" | "danger" | "neutral"
}

export interface CurveStats {
  days: number
  trades: number
  buys: number
  sells: number
  equityAlpha: number
  satsAlpha: number
  finalStrat: number
  finalBase: number
  fees: number
  invested: number
  mddStrat: number
}

export type RuleEventKind = "buy" | "sell" | "seed" | "cross-up" | "cross-down" | "filtered"

export interface RuleEvent {
  time: number
  date: Date
  kind: RuleEventKind
  side?: "BUY" | "SELL"
  label: string
  /** Market price at the execution (or the close on a signal-only day). */
  price: number
  /** Strategy indicator value on that day, when one exists. */
  indicatorValue: number | null
  /** True when a trade actually filled from this event. */
  executed: boolean
  /** Exact engine fill economics; present only when `executed` is true. */
  fill?: TradeFill
}

export interface CurveData {
  strategyId: string
  name: string
  tag: string
  rule: string
  how: StrategyPhase[]
  specs: ParamSpec[]
  params: ParamValues
  rows: CurveRow[]
  labels: string[]
  marks: CurveMark[]
  /** Every actual execution plus the signal/cross/filter events the rules produce. */
  events: RuleEvent[]
  thresholds: CurveThreshold[]
  primaryKey: string
  secondaryKey?: string
  histKey?: string
  primaryLabel: string
  secondaryLabel?: string
  unit: string
  primaryDomain?: [number, number]
  stats: CurveStats
  source: "binance" | "mempool"
}

export interface CurveInput {
  candles: Ohlc[]
  source: "binance" | "mempool"
  desc: StrategyDesc
  params: ParamValues
  /** The engine run this chart annotates; its trades and window are reused. */
  result: BenchResult
}

const numberParam = (params: ParamValues, name: string, fallback: number): number => {
  const value = params[name]
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

const stringParam = (params: ParamValues, name: string, fallback: string): string => {
  const value = params[name]
  return typeof value === "string" ? value : fallback
}

const boolParam = (params: ParamValues, name: string, fallback: boolean): boolean => {
  const value = params[name]
  return typeof value === "boolean" ? value : fallback
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

/** Builds the real chart series for one engine run. The indicator columns come
 *  from the same modules as strategies.ts and the execution events are the
 *  engine's own trades; rule signals are derived from the exact profile params. */
export function buildCurveData({ candles, source, desc, params, result }: CurveInput): CurveData {
  const strategyId = desc.id
  const start = result.startIndex
  // The engine result carries the simulated day count (start through the
  // selected end date), so the Rule lab stops where the run stops.
  const windowCandles = candles.slice(start, start + result.points.length)
  const at = (index: number) => start + index

  const closes = candles.map((candle) => candle.close)

  const rows: CurveRow[] = windowCandles.map((candle) => ({
    date: new Date(candle.time),
    time: candle.time,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  }))

  let primaryKey = "primary"
  let secondaryKey: string | undefined
  let histKey: string | undefined
  let primaryLabel = "Value"
  let secondaryLabel: string | undefined
  let unit = "USD"
  let primaryDomain: [number, number] | undefined
  const thresholds: CurveThreshold[] = []

  if (strategyId === "MA_CROSS") {
    const fast = numberParam(params, "fast", 21)
    const slow = numberParam(params, "slow", 55)
    const matype = stringParam(params, "matype", "EMA")
    const fastAll = matype === "SMA" ? sma(closes, fast) : ema(closes, fast)
    const slowAll = matype === "SMA" ? sma(closes, slow) : ema(closes, slow)
    for (const [index, row] of rows.entries()) {
      row.primary = fastAll[at(index)]
      row.secondary = slowAll[at(index)]
    }
    primaryLabel = `Fast ${matype}`
    secondaryLabel = `Slow ${matype}`
    secondaryKey = "secondary"
    unit = "USD"
  } else if (strategyId === "RSI_DCA") {
    const period = Math.max(2, Math.round(numberParam(params, "period", 14)))
    const oversold = numberParam(params, "oversold", 30)
    const overbought = numberParam(params, "overbought", 75)
    const values = rsi(closes, period)
    for (const [index, row] of rows.entries()) {
      row.primary = values[at(index)]
    }
    primaryLabel = `RSI (${period})`
    unit = "RSI"
    primaryDomain = [0, 100]
    thresholds.push(
      { key: "oversold", label: "Oversold", value: oversold, tone: "positive" },
      { key: "baseMax", label: "Base buy max", value: 70, tone: "accent" },
      { key: "overbought", label: "Take Profit RSI", value: overbought, tone: "danger" },
    )
  } else if (strategyId === "MACD_TREND") {
    const fast = Math.max(2, Math.round(numberParam(params, "fast", 12)))
    const slow = Math.max(5, Math.round(numberParam(params, "slow", 26)))
    const signal = Math.max(2, Math.round(numberParam(params, "signal", 9)))
    const series = macd(closes, fast, slow, signal)
    for (const [index, row] of rows.entries()) {
      row.primary = series.macd[at(index)]
      row.secondary = series.signal[at(index)]
      row.hist = series.hist[at(index)]
    }
    primaryKey = "primary"
    secondaryKey = "secondary"
    histKey = "hist"
    primaryLabel = "MACD"
    secondaryLabel = "Signal"
    unit = "USD"
    thresholds.push({ key: "zero", label: "Zero line", value: 0, tone: "neutral" })
  } else if (strategyId === "MACRO_200W") {
    const weeks = Math.max(20, Math.round(numberParam(params, "weeks", 200)))
    const ratio = numberParam(params, "ratio", 2.5)
    const window = weeks * 7
    const average = sma(closes, window)
    for (const [index, row] of rows.entries()) {
      const avg = average[at(index)]
      row.primary = avg > 0 ? (row.close as number) / avg : NaN
      row.secondary = avg
    }
    primaryLabel = "Price / trend SMA"
    unit = "×"
    thresholds.push({ key: "ratio", label: "Overvalued x", value: ratio, tone: "data" })
  }

  const marks: CurveMark[] = result.trades.map((trade) => ({
    date: new Date(trade.time),
    time: trade.time,
    side: trade.side,
    tag: trade.tag,
    price: trade.price,
    btc: trade.btc,
    grossUsd: trade.grossUsd,
    feeUsd: trade.feeUsd,
    netUsd: trade.netUsd,
  }))
  const byTime = new Map<number, CurveMark>()
  for (const mark of marks) byTime.set(mark.time, mark)
  const rowByTime = new Map<number, CurveRow>()
  for (const row of rows) rowByTime.set(row.time as number, row)
  for (const row of rows) {
    const mark = byTime.get(row.time as number)
    if (!mark) continue
    const first = finite(row.primary) ? row.primary : row.close
    if (mark.side === "BUY") {
      row.buy = first
      row.buyPrice = mark.price
      row.buyTag = mark.tag
      row.buyBtc = mark.btc
      row.buyGrossUsd = mark.grossUsd
      row.buyFeeUsd = mark.feeUsd
      row.buyNetUsd = mark.netUsd
    } else {
      row.sell = first
      row.sellPrice = mark.price
      row.sellTag = mark.tag
      row.sellBtc = mark.btc
      row.sellGrossUsd = mark.grossUsd
      row.sellFeeUsd = mark.feeUsd
      row.sellNetUsd = mark.netUsd
    }
  }

  // Rule trace: execute events come straight from the engine fill list; signal
  // events (crosses and the filters that suppress them) are computed from the
  // exact indicator columns and the profile's build parameters.
  const events: RuleEvent[] = result.trades.map((trade) => {
    const row = rowByTime.get(trade.time)
    const indicatorValue = row && finite(row.primary) ? row.primary : null
    let kind: RuleEventKind = trade.side === "BUY" ? "buy" : "sell"
    let label = trade.side === "BUY" ? "Buy" : "Sell"
    if (strategyId === "RSI_DCA") {
      if (trade.side === "BUY") {
        if (trade.tag.includes("dip")) label = "Dip buy"
        else if (trade.tag.includes("inject@")) label = "Base buy"
      } else if (trade.tag.includes("TP")) {
        label = "Take profit sell"
      }
    } else if (strategyId === "MACD_TREND") {
      if (trade.tag.includes("start bullish")) {
        kind = "seed"
        label = "Seed buy"
      } else if (trade.side === "BUY") {
        label = "MACD crosses above signal"
      } else {
        label = "MACD crosses below signal"
      }
    } else if (strategyId === "MA_CROSS") {
      if (trade.tag.includes("start bullish")) {
        kind = "seed"
        label = "Seed buy"
      } else if (trade.side === "BUY") {
        label = "Fast MA crosses above slow"
      } else {
        label = "Fast MA crosses below slow"
      }
    } else if (strategyId === "MACRO_200W") {
      label = "Deploy below Overvalued x"
    }
    return {
      time: trade.time,
      date: new Date(trade.time),
      kind,
      side: trade.side,
      label,
      price: trade.price,
      indicatorValue,
      executed: true,
      fill: {
        price: trade.price,
        btc: trade.btc,
        grossUsd: trade.grossUsd,
        feeUsd: trade.feeUsd,
        netUsd: trade.netUsd,
      },
    }
  })

  if (strategyId === "MACD_TREND") {
    const zeroLine = boolParam(params, "zeroLine", true)
    const first = rows[0]
    if (
      first &&
      finite(first.primary) &&
      finite(first.secondary) &&
      first.primary > first.secondary &&
      zeroLine &&
      first.primary >= 0
    ) {
      events.push({
        time: first.time as number,
        date: first.date as Date,
        kind: "filtered",
        label: "Seed at or above zero · filtered by zero-line",
        price: first.close,
        indicatorValue: first.primary,
        executed: false,
      })
    }
    for (let index = 1; index < rows.length; index++) {
      const previous = rows[index - 1]!
      const current = rows[index]!
      if (
        !finite(previous.primary) ||
        !finite(previous.secondary) ||
        !finite(current.primary) ||
        !finite(current.secondary)
      ) {
        continue
      }
      if (previous.primary <= previous.secondary && current.primary > current.secondary) {
        const allowed = !zeroLine || current.primary < 0
        events.push({
          time: current.time as number,
          date: current.date as Date,
          kind: allowed ? "cross-up" : "filtered",
          label: allowed ? "Bull cross below zero · buy signal" : "Bull cross at or above zero · filtered",
          price: current.close,
          indicatorValue: current.primary,
          executed: false,
        })
      } else if (previous.primary >= previous.secondary && current.primary < current.secondary) {
        events.push({
          time: current.time as number,
          date: current.date as Date,
          kind: "cross-down",
          label: "Bear cross · sell signal",
          price: current.close,
          indicatorValue: current.primary,
          executed: false,
        })
      }
    }
  } else if (strategyId === "MA_CROSS") {
    const exitToFiat = boolParam(params, "exitToFiat", true)
    for (let index = 1; index < rows.length; index++) {
      const previous = rows[index - 1]!
      const current = rows[index]!
      if (
        !finite(previous.primary) ||
        !finite(previous.secondary) ||
        !finite(current.primary) ||
        !finite(current.secondary)
      ) {
        continue
      }
      if (previous.primary <= previous.secondary && current.primary > current.secondary) {
        events.push({
          time: current.time as number,
          date: current.date as Date,
          kind: "cross-up",
          label: "Fast MA crosses above slow · buy signal",
          price: current.close,
          indicatorValue: current.primary,
          executed: false,
        })
      } else if (previous.primary >= previous.secondary && current.primary < current.secondary) {
        events.push({
          time: current.time as number,
          date: current.date as Date,
          kind: exitToFiat ? "cross-down" : "filtered",
          label: exitToFiat
            ? "Fast MA crosses below slow · sell signal"
            : "Cross below · ignored, keeping BTC",
          price: current.close,
          indicatorValue: current.primary,
          executed: false,
        })
      }
    }
  }
  events.sort((a, b) => a.time - b.time || Number(a.executed) - Number(b.executed))

  const stats: CurveStats = {
    days: result.stats.days,
    trades: result.stats.trades,
    buys: marks.filter((mark) => mark.side === "BUY").length,
    sells: marks.filter((mark) => mark.side === "SELL").length,
    equityAlpha: result.stats.equityAlpha,
    satsAlpha: result.stats.satsAlpha,
    finalStrat: result.stats.finalStrat,
    finalBase: result.stats.finalBase,
    fees: result.stats.strategyFees,
    invested: result.stats.invested,
    mddStrat: result.stats.mddStrat,
  }

  const labels = rows.map((row) => formatDate(row.time as number, { month: "short", year: "2-digit" }))

  return {
    strategyId,
    name: desc.name,
    tag: desc.profile.tag,
    rule: desc.profile.rule,
    how: desc.profile.how,
    specs: desc.specs,
    params,
    rows,
    labels,
    marks,
    events,
    thresholds,
    primaryKey,
    secondaryKey,
    histKey,
    primaryLabel,
    secondaryLabel,
    unit,
    primaryDomain,
    stats,
    source,
  }
}
