// Provenance and freshness copy for the bench candle feed. Pure so the screen
// cannot invent a different source, day or cache state than the data carries.

import { formatDate } from "@/lib/chart-format"
import { formatCount } from "@/lib/locale"
import type { BenchCacheTag } from "./api"
import type { Ohlc } from "./engine-types"
import { DAY_MS } from "./validate"
import { dayKey } from "./windows"

export type CandleSource = "binance" | "mempool"

export interface ProvenanceInput {
  source: CandleSource
  candles: readonly Pick<Ohlc, "time">[]
  fetchedAt: number | null
  cache: BenchCacheTag | null
  /** Client load time, the fallback stamp when the API omits `fetchedAt`. */
  at: number
}

export interface ProvenanceCopy {
  /** "warning" for the mempool fallback or a stale series, "normal" otherwise. */
  tone: "normal" | "warning"
  /** Source and candle quality, e.g. "Source: Binance · daily OHLC candles". */
  source: string
  /** Closed coverage, fetch time and cache state. */
  detail: string
  /** One-line form for the results footer and tests. */
  text: string
  /** True when the latest closed candle is older than the freshness budget. */
  stale: boolean
  /** Warning sentences to show in a Caveat (empty when everything is healthy). */
  notes: string
}

const CACHE_LABEL: Record<BenchCacheTag, string> = {
  hit: "edge cache",
  miss: "fresh fetch",
  bypass: "refreshed",
}

const DAY_OPTIONS: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }
const STAMP_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
}

/** Extra sentence shown wherever the mempool fallback is active: its candles
 *  have no real wicks, unlike Binance's daily OHLC. */
export const MEMPOOL_NOTE =
  "mempool fallback: daily closes turned into flat OHLC candles (high = low = open = close), so wick-sensitive results are less reliable."

/** A closed daily candle lands at 00:00 UTC; allow one day plus two hours of
 *  provider grace before calling the series stale. */
export const MAX_CANDLE_AGE_MS = 26 * 60 * 60 * 1000

export const STALE_NOTE = "Latest closed daily candle is over a day old; the market data is stale."

/** Whether the last closed candle's close time is older than the freshness budget. */
export function isStaleSeries(candles: readonly Pick<Ohlc, "time">[], now = Date.now()): boolean {
  const last = candles.at(-1)?.time
  if (last === undefined) return false
  return now - (last + DAY_MS) > MAX_CANDLE_AGE_MS
}

export function describeProvenance(entry: ProvenanceInput, now = Date.now()): ProvenanceCopy {
  const last = entry.candles.at(-1)?.time
  const coverage =
    last === undefined
      ? "no candles"
      : `closed through ${formatDate(last, DAY_OPTIONS)} · ${formatCount(entry.candles.length)} candles`
  const stamp = entry.fetchedAt ?? entry.at
  const verb = entry.fetchedAt === null ? "loaded" : "fetched"
  const cache = entry.cache ? ` (${CACHE_LABEL[entry.cache]})` : ""
  const freshness = `${verb} ${formatDate(stamp, STAMP_OPTIONS)} UTC${cache}`
  const stale = isStaleSeries(entry.candles, now)
  const detail = `${coverage} · ${freshness}${stale ? " · stale: latest closed candle over a day old" : ""}`
  const source =
    entry.source === "binance"
      ? "Source: Binance · daily OHLC candles"
      : "Source: mempool · daily closes, flat OHLC (no wicks)"
  const notes = [entry.source === "mempool" ? MEMPOOL_NOTE : null, stale ? STALE_NOTE : null].filter(Boolean).join(" ")
  return {
    tone: entry.source === "mempool" || stale ? "warning" : "normal",
    source,
    detail,
    text: `${source} · ${detail}`,
    stale,
    notes,
  }
}

/** True when the payload was built on an earlier UTC day than `now`: the next
 *  daily candle exists, so a visible workbench should revalidate. */
export function needsDayRevalidate(entry: Pick<ProvenanceInput, "fetchedAt" | "at">, now = Date.now()): boolean {
  return dayKey(entry.fetchedAt ?? entry.at) !== dayKey(now)
}
