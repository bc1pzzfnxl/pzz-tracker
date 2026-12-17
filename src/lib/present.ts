// Chart-shaped data derived from the mempool series and the portfolio state.
// Everything here is presentation math: no fetching, no side effects.

import type { ActivityEntry } from "@/lib/btc/activity"
import { satsToFiat, type AllocationRow } from "@/lib/btc/portfolio"
import type { Candle } from "@/lib/candles"
import { APP_LOCALE } from "@/lib/locale"
import type { Spot, SpotCurrency } from "@/lib/mempool"
import { shortLabel } from "@/lib/vault"

export type Series = Array<[timeMs: number, price: number]>

const DAY = 86_400_000
const WEEKDAY = new Intl.DateTimeFormat(APP_LOCALE, { weekday: "short", timeZone: "UTC" })
const MONTH_SHORT = new Intl.DateTimeFormat(APP_LOCALE, { month: "short", timeZone: "UTC" })
const MONTH_DAY = new Intl.DateTimeFormat(APP_LOCALE, { month: "short", day: "numeric", timeZone: "UTC" })
const MONTH_YEAR = new Intl.DateTimeFormat(APP_LOCALE, { month: "short", year: "2-digit", timeZone: "UTC" })
const TIME = new Intl.DateTimeFormat(APP_LOCALE, { hour: "2-digit", minute: "2-digit" })
const MONTH_DAY_YEAR = new Intl.DateTimeFormat(APP_LOCALE, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })

/** One close per UTC day (the last point of the day wins). */
export function dailyCloses(series: Series): Series {
  const byDay = new Map<number, [number, number]>()
  for (const point of series) {
    const day = Math.floor(point[0] / DAY)
    const previous = byDay.get(day)
    if (!previous || point[0] > previous[0]) byDay.set(day, point)
  }
  return [...byDay.values()].sort((a, b) => a[0] - b[0])
}

function valueAt(series: Series, timeMs: number): number | undefined {
  for (let i = series.length - 1; i >= 0; i--) if (series[i][0] <= timeMs) return series[i][1]
  return series[0]?.[1]
}

/** One bar of a hero range: a close, and the label the axis and tooltip show. */
export type PortfolioBar = { label: string; value: number }

/** One segment of the hero's range control, the bars it shows and the change caption. */
export type PortfolioRange = { value: string; label: string; changeLabel: string; bars: PortfolioBar[] }

/** Hero ranges: last 7 days, five weekly buckets, last twelve monthly closes, and
    the whole history (monthly closes, capped at 60 bars). */
export function heroRanges(series: Series, sats: number): PortfolioRange[] {
  const daily = dailyCloses(series)
  const now = daily.at(-1)?.[0] ?? Date.now()
  const fiat = (price: number) => satsToFiat(sats, price)

  const week = daily.slice(-7).map(([time, price]) => ({
    label: WEEKDAY.format(new Date(time)),
    value: fiat(price),
  }))

  const month: Array<{ label: string; value: number }> = []
  for (let bucket = 0; bucket < 5; bucket++) {
    const end = now - bucket * 7 * DAY
    const price = valueAt(daily, end)
    if (price == null) continue
    month.unshift({ label: MONTH_DAY.format(new Date(end)), value: fiat(price) })
  }

  const year: Array<{ label: string; value: number }> = []
  const today = new Date(now)
  for (let offset = 11; offset >= 0; offset--) {
    const monthStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - offset, 1)
    const price = valueAt(daily, Math.min(now, monthStart + 27 * DAY))
    year.push({ label: MONTH_SHORT.format(new Date(monthStart)), value: price == null ? 0 : fiat(price) })
  }

  const all: Array<{ label: string; value: number }> = []
  const byMonth = new Map<string, { time: number; price: number }>()
  for (const [time, price] of daily) {
    const date = new Date(time)
    byMonth.set(`${date.getUTCFullYear()}-${date.getUTCMonth()}`, { time, price })
  }
  const months = [...byMonth.values()].sort((a, b) => a.time - b.time).slice(-60)
  // Every bar keeps its own label: the axis thins them out on screen, and the
  // tooltip needs the month under the bar it is quoting.
  months.forEach(({ time, price }) => {
    all.push({
      label: MONTH_YEAR.format(new Date(time)),
      value: fiat(price),
    })
  })

  return [
    { value: "week", label: "Week", changeLabel: "Last 7 d", bars: week },
    { value: "month", label: "Month", changeLabel: "Last 5 w", bars: month },
    { value: "year", label: "Year", changeLabel: "Last 12 mo", bars: year },
    { value: "all", label: "All", changeLabel: "Since start", bars: all },
  ]
}

export type PriceMove = {
  /** Today's spot price in the selected currency, or 0 before the first quote. */
  price: number
  /** The price roughly 24 h ago (the last history point at or before then). */
  previous: number
  /** The 24 h move in percent, or 0 when there is no positive previous price. */
  percent: number
}

/** Today's price and its 24 h move from the spot quote and history series. */
export function priceMove(
  spot: Spot | null | undefined,
  currency: SpotCurrency,
  history: Series,
  now = Date.now(),
): PriceMove {
  const price = spot ? spot[currency] : 0
  const target = now - DAY
  let previous: number | undefined
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i][0] <= target) {
      previous = history[i][1]
      break
    }
  }
  if (previous == null) previous = history[0]?.[1] ?? price
  return { price, previous, percent: previous > 0 ? (price / previous - 1) * 100 : 0 }
}

export type HeroChange = { amount: number; percent: number; label: string }

/** The change shown under the hero value for the selected range. Falls back to
    the 24 h spot move when the range has fewer than two bars or a zero first bar. */
export function heroChange(
  ranges: PortfolioRange[],
  range: string,
  sats: number,
  price: number,
  previous: number,
): HeroChange {
  const current = ranges.find((entry) => entry.value === range)
  const bars = current?.bars ?? []
  const first = bars[0]?.value ?? 0
  const last = bars[bars.length - 1]?.value ?? satsToFiat(sats, price)
  if (bars.length > 1 && first > 0) {
    return {
      amount: last - first,
      percent: ((last - first) / first) * 100,
      label: current?.changeLabel ?? "",
    }
  }
  return {
    amount: satsToFiat(sats, price - previous),
    percent: previous > 0 ? (price / previous - 1) * 100 : 0,
    label: "Last 24 h",
  }
}

function sampleEvenly(series: Series, count: number): Series {
  if (series.length <= count) return series
  const out: Series = []
  const step = (series.length - 1) / (count - 1)
  for (let i = 0; i < count; i++) out.push(series[Math.round(i * step)])
  return out
}

/** Candles for the spot tile: consecutive points become open/close pairs. */
/** Fallback candles when real OHLC is unavailable: one body per bucket, with
    high/low equal to the body's extremes. We never invent wicks — a synthesised
    wick would show volatility the feed never reported. */
export function candlesFor(series: Series, windowMs: number, count = 42): Candle[] {
  const cutoff = (series.at(-1)?.[0] ?? Date.now()) - windowMs
  const window = series.filter(([time]) => time >= cutoff)
  const sampled = sampleEvenly(window, count)
  return sampled.map(([time, close], index) => {
    const open = index > 0 ? sampled[index - 1][1] : close
    const high = Math.max(open, close)
    const low = Math.min(open, close)
    return { time, open, high, low, close, volume: 0 }
  })
}

export type PnlPoint = { date: string; values: Record<string, number> }

/** The last `days` of value-vs-cost for the PnL tile. A year by default: 90 days
    hid every cycle that matters, and the history feed carries a year of closes.
    The value line is a true equity curve: each day's balance is today's sats
    minus the net flows that happened after it, priced at that day's close. */
export function pnlSeries(series: Series, sats: number, costBasis: number, days = 365, activity: ActivityEntry[] = []): PnlPoint[] {
  const cutoff = (series.at(-1)?.[0] ?? Date.now()) - days * DAY
  const flows = [...activity].sort((a, b) => a.timeMs - b.timeMs)
  const totalNet = flows.reduce((sum, entry) => sum + entry.netSats, 0)
  let prefix = 0
  let fi = 0
  return dailyCloses(series)
    .filter(([time]) => time >= cutoff)
    .map(([time, price]) => {
      while (fi < flows.length && flows[fi].timeMs <= time) {
        prefix += flows[fi].netSats
        fi++
      }
      const satsAtDay = Math.max(0, sats - (totalNet - prefix))
      return {
        date: new Date(time).toISOString().slice(0, 10),
        values: { value: satsToFiat(satsAtDay, price), cost: costBasis },
      }
    })
}

/** "just now" / "14:32" / "Nov 2" / "Mar 12, 2025" for activity rows. */
export function timeLabel(timeMs: number, now = Date.now()): string {
  const delta = now - timeMs
  if (delta < 60_000) return "just now"
  if (delta < DAY) return TIME.format(new Date(timeMs))
  const date = new Date(timeMs)
  const sameYear = date.getUTCFullYear() === new Date(now).getUTCFullYear()
  return (sameYear ? MONTH_DAY : MONTH_DAY_YEAR).format(date)
}

/** One day of the flow curve, oldest first. */
export type FlowPoint = { date: string; value: number }

export type NetFlow = {
  /** One point per UTC day in the window, oldest first; `value` is the running net in fiat. */
  points: FlowPoint[]
  /** The whole window's net flow, in fiat (the last point). */
  total: number
  /** The newest day's net flow, in fiat. */
  latest: number
  /** The whole window's net flow in sats — the unpriced truth. */
  sats: number
}

/**
 * The running net flow of the activity feed, one point per UTC day. Every entry
 * counts (pending included) and every sats is priced at today's rate: the tile
 * answers "am I accumulating?", not "what was it worth back then".
 *
 * 365 days — activity is now paged back to the window, so the year view is real
 * for most wallets (the per-address page cap still bounds a very busy address).
 */
export function netFlow(activity: ActivityEntry[], price: number, days = 365, now = Date.now()): NetFlow {
  const last = Math.floor(now / DAY)
  const first = last - (days - 1)
  const perDay = new Map<number, number>()
  for (const entry of activity) {
    const day = Math.floor(entry.timeMs / DAY)
    if (day < first || day > last) continue
    perDay.set(day, (perDay.get(day) ?? 0) + entry.netSats)
  }
  const points: FlowPoint[] = []
  let running = 0
  for (let day = first; day <= last; day++) {
    running += perDay.get(day) ?? 0
    points.push({ date: new Date(day * DAY).toISOString().slice(0, 10), value: satsToFiat(running, price) })
  }
  return {
    points,
    total: satsToFiat(running, price),
    latest: satsToFiat(perDay.get(last) ?? 0, price),
    sats: running,
  }
}

/** A transaction worth pinning to the price chart. */
export type SpotMarker = {
  timeMs: number
  direction: "in" | "out"
  /** The move in sats, always positive: `direction` carries the sign. */
  sats: number
}

/**
 * The transactions worth marking on the candles: the largest ones inside the
 * visible window, oldest first.
 *
 * A year of weekly buys is 52 entries and the plot is ~300 px wide, so the
 * selection is by size, not by date — a handful of deliberate moves rather than
 * every confirmation. Pending entries are skipped: their timestamp is the page
 * load, not a block time, so they would sit on today whatever happened.
 */
export function spotMarkers(activity: ActivityEntry[], fromMs: number, toMs: number, limit = 4): SpotMarker[] {
  const inside: SpotMarker[] = []
  for (const entry of activity) {
    if (entry.pending || entry.timeMs < fromMs || entry.timeMs > toMs) continue
    inside.push({ timeMs: entry.timeMs, direction: entry.direction, sats: Math.abs(entry.netSats) })
  }
  inside.sort((a, b) => b.sats - a.sats)
  return inside.slice(0, Math.max(0, limit)).sort((a, b) => a.timeMs - b.timeMs)
}

/** One source and what it is worth, in the card's currency. */
export type AllocationClass = {
  key: string
  label: string
  /** The amount held, in the card's currency. */
  value: number
  /** The same amount in sats - the unpriced truth, and the unit the rest of the page uses. */
  sats: number
  /** A CSS colour. */
  color: string
}

/** One hue per source: three accents and a second step of two. The last colour
    is reserved for the "Others" fold so every rendered row stays distinct. */
export const ALLOCATION_COLORS = [
  "var(--accent)",
  "var(--data)",
  "var(--positive)",
  "var(--accent-strong)",
  "var(--data-strong)",
] as const
/** The neutral that belongs to the "Others" row only and never to a source. */
export const ALLOCATION_OTHERS_COLOR = "var(--fg-soft)"

/**
 * The Allocation tile's rows: sources with a positive balance, the largest
 * `limit` (at most the palette size) kept, and the remainder folded into a
 * single neutral "Others" row when it holds any sats.
 */
export function allocationClasses(
  rows: AllocationRow[],
  price: number,
  options: { limit?: number } = {},
): AllocationClass[] {
  const limit = Math.max(
    1,
    Math.min(options.limit ?? ALLOCATION_COLORS.length, ALLOCATION_COLORS.length),
  )
  const live = rows.filter((row) => row.sats > 0)
  const top = live.slice(0, limit)
  const rest = live.slice(limit).reduce((sum, row) => sum + row.sats, 0)
  const classes: AllocationClass[] = top.map((row, index) => ({
    key: row.descriptor,
    label: row.label ?? shortLabel(row.descriptor),
    value: satsToFiat(row.sats, price),
    sats: row.sats,
    color: ALLOCATION_COLORS[index],
  }))
  if (rest > 0) {
    classes.push({
      key: "others",
      label: "Others",
      value: satsToFiat(rest, price),
      sats: rest,
      color: ALLOCATION_OTHERS_COLOR,
    })
  }
  return classes
}
