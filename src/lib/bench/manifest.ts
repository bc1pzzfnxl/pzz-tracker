// Reproducible run receipt: a compact JSON snapshot of one benchmark run.
// Pure (apart from the async Web Crypto hash): no wallet/vault data enters it.

import type { BenchCacheTag } from "./api"
import type { BaselineType, BenchResult, Ohlc } from "./engine"
import { ENGINE_VERSION } from "./engine"
import type { ParamValues } from "./strategies"
import type { CandleSource } from "./provenance"
import { dayKey, skippedWarmupDays, type DateRange } from "./windows"

export const MANIFEST_VERSION = 1

export interface ManifestMoney {
  initialCapital: number
  weeklyDCA: number
  feeRate: number
  slippageRate: number
  baseline: BaselineType
}

export interface RunManifestInput {
  strategyId: string
  strategyName: string
  params: ParamValues
  selectedRange: DateRange
  money: ManifestMoney
  result: BenchResult
  provenance: {
    source: CandleSource
    fetchedAt: number | null
    cache: BenchCacheTag | null
    candleCount: number
  }
  candles: readonly Ohlc[]
  /** Override for deterministic tests; defaults to now. */
  generatedAt?: number
}

export interface RunManifest {
  manifestVersion: number
  engineVersion: string
  generatedAt: string
  strategy: { id: string; name: string; params: ParamValues }
  assumptions: {
    feeBps: number
    feeRate: number
    slippageBps: number
    slippageRate: number
    baseline: BaselineType
  }
  money: { initialCapital: number; weeklyDCA: number; baseline: BaselineType }
  window: {
    selected: { start: string; end: string }
    effective: { start: string; end: string } | null
    days: number
    warmupSkipped: number
    indicatorWarmup: number
  }
  result: {
    finalStrat: number
    finalBase: number
    satsStrat: number
    satsBase: number
    satsAlpha: number
    equityAlpha: number
    mddStrat: number
    mddBase: number
    trades: number
    strategyFees: number
    baselineFees: number
    baselineBuys: number
    invested: number
  }
  data: {
    source: CandleSource
    fetchedAt: number | null
    fetchedAtIso: string | null
    cache: BenchCacheTag | null
    candleCount: number
    lastCandle: { time: number; date: string; open: number; high: number; low: number; close: number } | null
    snapshotHash: string | null
  }
}

function roundBps(rate: number): number {
  return Math.round(rate * 10_000 * 100) / 100
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** SHA-256 of the exact daily candle series, canonicalised oldest-first. */
export async function hashCandles(candles: readonly Ohlc[]): Promise<string | null> {
  const subtle = typeof crypto !== "undefined" ? crypto.subtle : undefined
  if (!subtle) return null
  const payload = candles
    .map((c) => `${c.time},${c.open},${c.high},${c.low},${c.close}`)
    .join("\n")
  try {
    const digest = await subtle.digest("SHA-256", new TextEncoder().encode(payload))
    return `sha256:${hex(digest)}`
  } catch {
    return null
  }
}

export async function buildRunManifest(input: RunManifestInput): Promise<RunManifest> {
  const { result, selectedRange, money } = input
  const first = result.points[0]?.t
  const last = result.points.at(-1)?.t
  const effective = first !== undefined && last !== undefined ? { start: dayKey(first), end: dayKey(last) } : null
  const lastCandle = input.candles.at(-1)
  const snapshotHash = await hashCandles(input.candles)
  const generatedAt = input.generatedAt ?? Date.now()
  const fetchedAt = input.provenance.fetchedAt
  return {
    manifestVersion: MANIFEST_VERSION,
    engineVersion: ENGINE_VERSION,
    generatedAt: new Date(generatedAt).toISOString(),
    strategy: {
      id: input.strategyId,
      name: input.strategyName,
      params: { ...input.params },
    },
    assumptions: {
      feeBps: roundBps(money.feeRate),
      feeRate: money.feeRate,
      slippageBps: roundBps(money.slippageRate),
      slippageRate: money.slippageRate,
      baseline: money.baseline,
    },
    money: {
      initialCapital: money.initialCapital,
      weeklyDCA: money.weeklyDCA,
      baseline: money.baseline,
    },
    window: {
      selected: { start: selectedRange.start, end: selectedRange.end },
      effective,
      days: result.stats.days,
      warmupSkipped: first !== undefined ? skippedWarmupDays(selectedRange.start, first) : 0,
      indicatorWarmup: result.stats.indicatorWarmup,
    },
    result: {
      finalStrat: result.stats.finalStrat,
      finalBase: result.stats.finalBase,
      satsStrat: result.stats.satsStrat,
      satsBase: result.stats.satsBase,
      satsAlpha: result.stats.satsAlpha,
      equityAlpha: result.stats.equityAlpha,
      mddStrat: result.stats.mddStrat,
      mddBase: result.stats.mddBase,
      trades: result.stats.trades,
      strategyFees: result.stats.strategyFees,
      baselineFees: result.stats.baselineFees,
      baselineBuys: result.stats.baselineBuys,
      invested: result.stats.invested,
    },
    data: {
      source: input.provenance.source,
      fetchedAt,
      fetchedAtIso: fetchedAt !== null ? new Date(fetchedAt).toISOString() : null,
      cache: input.provenance.cache,
      candleCount: input.provenance.candleCount,
      lastCandle: lastCandle
        ? {
            time: lastCandle.time,
            date: dayKey(lastCandle.time),
            open: lastCandle.open,
            high: lastCandle.high,
            low: lastCandle.low,
            close: lastCandle.close,
          }
        : null,
      snapshotHash,
    },
  }
}

export function formatRunManifest(manifest: RunManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`
}

export function manifestFileName(manifest: RunManifest): string {
  const id = manifest.strategy.id.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")
  return `pzz-bench-${id}-${manifest.window.selected.start}_${manifest.window.selected.end}.json`
}
