// Rolling-window robustness: run the selected strategy against DCA over
// overlapping weekly-start windows at fixed horizons, then summarise the
// dispersion of outcomes. Pure, deterministic, no network.

import { runBench, type BenchConfig, type Ohlc } from "./engine"
import type { ParamValues, StrategyDesc } from "./strategies"
import { dayKey } from "./windows"

export const WEEK_STEP_DAYS = 7

export const ROLLING_HORIZONS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 365, label: "1 year" },
  { days: 730, label: "2 years" },
]

export type RollingMoney = Omit<BenchConfig, "startIndex">

export interface RollingInputs {
  /** Full loaded closed daily series (warmup history included). */
  candles: Ohlc[]
  /** Selected UTC end day (YYYY-MM-DD): no window runs past it. */
  endDay: string
  desc: StrategyDesc
  params: ParamValues
  money: RollingMoney
  horizons?: ReadonlyArray<{ days: number; label: string }>
  stepDays?: number
}

export interface RollingSummary {
  median: number
  low: number
  high: number
  /** Percentage of finite values strictly above zero. */
  positiveShare: number
}

export interface RollingWindowRow {
  status: "included" | "excluded-warmup"
  start: string
  end: string
  startIndex: number
  endIndex: number
  satsAlpha: number | null
  equityAlpha: number | null
  finalStrat: number | null
  finalBase: number | null
  invested: number | null
  /** Final equity against paid-in capital, as a fraction (0.12 = +12%). */
  stratReturn: number | null
  baseReturn: number | null
  strategyFees: number | null
  baselineFees: number | null
  trades: number | null
}

export interface RollingSummarySet {
  satsAlpha: RollingSummary | null
  equityAlpha: RollingSummary | null
  stratReturn: RollingSummary | null
  baseReturn: RollingSummary | null
  strategyFees: RollingSummary | null
  baselineFees: RollingSummary | null
}

export interface RollingHorizon {
  days: number
  label: string
  candidateCount: number
  includedCount: number
  excludedCount: number
  firstStart: string | null
  lastStart: string | null
  firstIncludedStart: string | null
  lastIncludedStart: string | null
  firstEnd: string | null
  lastEnd: string | null
  rows: RollingWindowRow[]
  summary: RollingSummarySet
}

export interface RollingResult {
  stepDays: number
  warmup: number
  lastCandleDay: string | null
  horizons: RollingHorizon[]
}

interface Tally {
  satsAlpha: number[]
  equityAlpha: number[]
  stratReturn: number[]
  baseReturn: number[]
  strategyFees: number[]
  baselineFees: number[]
}

function summarize(values: number[]): RollingSummary | null {
  const finite = values.filter((value) => Number.isFinite(value))
  if (finite.length === 0) return null
  const sorted = [...finite].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!
  const positiveShare = (finite.filter((value) => value > 0).length / finite.length) * 100
  return { median, low: sorted[0]!, high: sorted.at(-1)!, positiveShare }
}

function summarizeSet(tally: Tally): RollingSummarySet {
  return {
    satsAlpha: summarize(tally.satsAlpha),
    equityAlpha: summarize(tally.equityAlpha),
    stratReturn: summarize(tally.stratReturn),
    baseReturn: summarize(tally.baseReturn),
    strategyFees: summarize(tally.strategyFees),
    baselineFees: summarize(tally.baselineFees),
  }
}

function returnOnPaidIn(finalEquity: number, invested: number): number | null {
  return invested > 0 && Number.isFinite(finalEquity) ? finalEquity / invested - 1 : null
}

/** All rolling windows for the selected strategy/money/end date, one cohort
 *  per horizon. Candidate starts step from the first loaded candle by
 *  `stepDays`; starts before the strategy warmup are listed but excluded. */
export function rollingWindows(inputs: RollingInputs): RollingResult {
  const { candles, desc, params, money, endDay } = inputs
  const horizons = inputs.horizons ?? ROLLING_HORIZONS
  const stepDays = inputs.stepDays ?? WEEK_STEP_DAYS
  if (!Number.isInteger(stepDays) || stepDays <= 0) throw new Error("stepDays must be a positive integer")

  let lastIndex = candles.length - 1
  while (lastIndex >= 0 && dayKey(candles[lastIndex]!.time) > endDay) lastIndex--
  const lastCandleDay = lastIndex >= 0 ? dayKey(candles[lastIndex]!.time) : null

  const strategy = desc.build(params)
  const results: RollingHorizon[] = horizons.map(({ days, label }) => {
    if (!Number.isInteger(days) || days <= 0) throw new Error("horizon days must be a positive integer")
    const rows: RollingWindowRow[] = []
    const tally: Tally = {
      satsAlpha: [],
      equityAlpha: [],
      stratReturn: [],
      baseReturn: [],
      strategyFees: [],
      baselineFees: [],
    }
    for (let startIndex = 0; startIndex + days - 1 <= lastIndex; startIndex += stepDays) {
      const endIndex = startIndex + days - 1
      const start = dayKey(candles[startIndex]!.time)
      const end = dayKey(candles[endIndex]!.time)
      if (startIndex < strategy.warmup) {
        rows.push({
          status: "excluded-warmup",
          start,
          end,
          startIndex,
          endIndex,
          satsAlpha: null,
          equityAlpha: null,
          finalStrat: null,
          finalBase: null,
          invested: null,
          stratReturn: null,
          baseReturn: null,
          strategyFees: null,
          baselineFees: null,
          trades: null,
        })
        continue
      }
      const result = runBench(candles.slice(0, endIndex + 1), { ...money, startIndex }, strategy)
      const s = result.stats
      const stratReturn = returnOnPaidIn(s.finalStrat, s.invested)
      const baseReturn = returnOnPaidIn(s.finalBase, s.invested)
      rows.push({
        status: "included",
        start,
        end,
        startIndex,
        endIndex,
        satsAlpha: s.satsAlpha,
        equityAlpha: s.equityAlpha,
        finalStrat: s.finalStrat,
        finalBase: s.finalBase,
        invested: s.invested,
        stratReturn,
        baseReturn,
        strategyFees: s.strategyFees,
        baselineFees: s.baselineFees,
        trades: s.trades,
      })
      tally.satsAlpha.push(s.satsAlpha)
      tally.equityAlpha.push(s.equityAlpha)
      if (stratReturn !== null) tally.stratReturn.push(stratReturn)
      if (baseReturn !== null) tally.baseReturn.push(baseReturn)
      tally.strategyFees.push(s.strategyFees)
      tally.baselineFees.push(s.baselineFees)
    }
    const included = rows.filter((row) => row.status === "included")
    return {
      days,
      label,
      candidateCount: rows.length,
      includedCount: included.length,
      excludedCount: rows.length - included.length,
      firstStart: rows[0]?.start ?? null,
      lastStart: rows.at(-1)?.start ?? null,
      firstIncludedStart: included[0]?.start ?? null,
      lastIncludedStart: included.at(-1)?.start ?? null,
      firstEnd: rows[0]?.end ?? null,
      lastEnd: rows.at(-1)?.end ?? null,
      rows,
      summary: summarizeSet(tally),
    }
  })

  return {
    stepDays,
    warmup: strategy.warmup,
    lastCandleDay,
    horizons: results,
  }
}
