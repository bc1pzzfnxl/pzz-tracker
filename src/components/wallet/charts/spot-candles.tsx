"use client"

// The Bitcoin tile: real OHLC candles per period, drawn with Bklit's
// candlestick primitives. The period control and the spot figure stay ours; the
// candles' geometry, hover fade and tooltip come from the library.

import * as React from "react"

import { Candlestick } from "@/components/charts/candlestick"
import { useChart } from "@/components/charts/chart-context"
import { ComposedChart } from "@/components/charts/composed-chart"
import { Grid } from "@/components/charts/grid"
import { SeriesBar } from "@/components/charts/series-bar"
import { ChartTooltip } from "@/components/charts/tooltip"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import type { YDomainOverride } from "@/components/charts/y-domain-utils"
import { ChartCard } from "@/components/ui/chart-card"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import type { Candle } from "@/lib/candles"
import { formatCompactCurrency, formatCurrency, formatDay, formatNumber, formatSats, formatTime } from "@/lib/chart-format"
import type { SpotMarker } from "@/lib/present"
import { cn } from "@/lib/utils"
import { SKULLET_BLOCK, useSampleMode } from "@/components/ui/loading"
import { ChangeNote, TileHeading } from "./parts"
import { APP_LOCALE } from "@/lib/locale"

/** A transaction pinned to the candle that contains it. */
type PinnedMark = { index: number; time: number; direction: "in" | "out"; sats: number }

/** One segment of the period control, with its candles. */
type SpotPeriod = { value: string; label: string; candles: Candle[] }

/** One figure under the price (the spot with its 24 h change). */
type SpotStat = {
  label: string
  value: number
  change: number
  changeLabel: string
  /** A CSS colour for the marker. */
  color: string
}

type SpotCandlesProps = Omit<React.ComponentProps<"div">, "children"> & {
  title?: string
  /** The 24px coin before the title. */
  icon?: React.ReactNode
  /** The unit of the volume ("BTC"). */
  symbol?: string
  periods?: SpotPeriod[]
  period?: string
  defaultPeriod?: string
  onPeriodChange?: (period: string) => void
  stats?: SpotStat[]
  /** The transactions pinned to the candles, already chosen for this period. */
  markers?: SpotMarker[]
  currency: string
  locale?: string
}

const DAY = 86_400_000

/**
 * Two scales in one frame: the volume reads from the baseline in the bottom
 * third, the price floats above it. `price` pads its lower edge by 0.45 of its
 * own range, which is what leaves the volume band empty of candles.
 */
const yDomains: Record<string, YDomainOverride> = {
  volume: ([, max]) => [0, max * 3.2],
  price: ([min, max]) => {
    const range = max - min || Math.abs(max) || 1
    return [min - range * 0.45, max + range * 0.04]
  },
}

/** Volume is context, not a series: it stays grey whatever the candle colour. */
const VOLUME_FILL = "color-mix(in oklab, var(--fg-soft) 34%, transparent)"

/**
 * Axis labels follow the candles' own spacing rather than the period's name:
 * hourly candles read as times, daily ones as month and day, monthly ones as
 * the month alone.
 */
function candleLabels(candles: Candle[], locale: string): string[] {
  const gaps: number[] = []
  for (let i = 1; i < candles.length; i++) gaps.push(candles[i].time - candles[i - 1].time)
  gaps.sort((a, b) => a - b)
  const gap = gaps[Math.floor(gaps.length / 2)] ?? DAY
  if (gap < DAY) return candles.map((candle) => formatTime(candle.time, { hour: "numeric" }, locale))
  // A span longer than a year would repeat month names on the axis, so add the
  // year to daily and monthly labels. Hourly labels stay as times.
  const span = (candles.at(-1)?.time ?? 0) - (candles[0]?.time ?? 0)
  const multiYear = span > 365 * DAY
  if (gap < 32 * DAY) {
    const options: Intl.DateTimeFormatOptions = multiYear ? { month: "short", day: "numeric", year: "2-digit" } : { month: "short", day: "numeric" }
    return candles.map((candle) => formatDay(new Date(candle.time).toISOString(), options, locale))
  }
  const options: Intl.DateTimeFormatOptions = multiYear ? { month: "short", year: "2-digit" } : { month: "short" }
  return candles.map((candle) => formatDay(new Date(candle.time).toISOString(), options, locale))
}

function SpotCandles({
  title = "Bitcoin",
  icon,
  symbol = "BTC",
  periods = [],
  period: periodProp,
  defaultPeriod,
  onPeriodChange,
  stats = [],
  markers = [],
  currency,
  locale = APP_LOCALE,
  className,
  ...props
}: SpotCandlesProps) {
  const [period, setPeriod] = React.useState(periodProp ?? defaultPeriod ?? periods[0]?.value ?? "")
  React.useEffect(() => {
    if (periodProp !== undefined) setPeriod(periodProp)
  }, [periodProp])
  const pick = (next: string) => {
    if (periodProp === undefined) setPeriod(next)
    onPeriodChange?.(next)
  }

  const current = periods.find((entry) => entry.value === period) ?? periods[0]
  const candles = current?.candles ?? []
  const data = React.useMemo(
    () =>
      candles.map((candle) => ({
        date: new Date(candle.time),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      })),
    [candles],
  )
  const labels = React.useMemo(() => candleLabels(candles, locale), [candles, locale])
  const hasVolume = React.useMemo(() => data.some((candle) => candle.volume > 0), [data])
  // Each transaction is pinned to the candle that contains its block time, so
  // the mark and the tooltip row point at the same column: a block at 23:40 UTC
  // belongs to that day, not the next one.

  const pins = React.useMemo<PinnedMark[]>(
    () =>
      markers.map((marker) => {
        let index = 0
        for (let i = 0; i < candles.length; i++) {
          if (candles[i].time <= marker.timeMs) index = i
          else break
        }
        return { index, time: candles[index]?.time ?? marker.timeMs, direction: marker.direction, sats: marker.sats }
      }),
    [markers, candles],
  )
  const money = React.useCallback(
    (value: number, digits = 2) => formatCurrency(value, { locale, currency, maximumFractionDigits: digits }),
    [currency, locale],
  )
  const axisMoney = React.useCallback((value: number) => formatCompactCurrency(value, { locale, currency }), [currency, locale])
  // Volume is quoted in the coin, not in money: the footer says "volume in BTC".
  const coinVolume = React.useCallback(
    (value: number) => `${formatNumber(value, { locale, maximumFractionDigits: 2 })} ${symbol}`,
    [locale, symbol],
  )
  const spot = stats[0]

  return (
    <ChartCard className={cn("h-full gap-4", className)} {...props}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TileHeading title={title} icon={icon} />
        {periods.length > 1 ? (
          <ChartSegmentedControl
            items={periods.map((entry) => ({ value: entry.value, label: entry.label }))}
            value={period}
            onValueChange={pick}
            size="fit"
            variant="rounded"
            duration={200}
          />
        ) : null}
      </div>

      {spot ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="typo-heading-03-semibold tabular-nums text-fg-loud">{money(spot.value)}</p>
          <ChangeNote amount={spot.change} label={spot.changeLabel} currency={currency} locale={locale} />
        </div>
      ) : null}

      <div className="min-h-[188px] flex-1" aria-hidden {...(useSampleMode() ? SKULLET_BLOCK : {})}>
        {data.length === 0 ? (
          <p className="typo-label-02-regular flex h-full items-center justify-center text-center text-fg-soft">
            No candles for this period.
          </p>
        ) : (
          <ComposedChart
            data={data}
            margin={{ top: 14, right: 8, bottom: 38, left: 46 }}
            aspectRatio=""
            style={{ height: "100%" }}
            animationDuration={600}
            maxBarSize={9}
            yDomains={yDomains}
          >
            <Grid horizontal />
            <SpotEventRug pins={pins} />
            <SeriesBar dataKey="volume" yAxisId="volume" fill={VOLUME_FILL} fadedOpacity={0.25} radius={2} />
            <Candlestick yAxisId="price" positiveFill="var(--chart-positive)" negativeFill="var(--chart-negative)" fadedOpacity={0.3} widthRatio={0.55} />
            <YAxis yAxisId="price" numTicks={4} formatValue={axisMoney} />
            <XAxis numTicks={4} labels={labels} labelClassName="text-[11px]" />
            <ChartTooltip
              className="min-w-[196px]"
              content={({ point, index }) => (
                <CandleTooltip point={point} index={index} money={money} volume={coinVolume} pins={pins} />
              )}
              indicatorEnd="plot"
            />
          </ComposedChart>
        )}
      </div>

      <p className="typo-label-01-regular text-fg-soft">
        {current
          ? `${candles.length} ${current.label} candles${hasVolume ? ` · volume in ${symbol}` : ""}${
              pins.length > 0 ? ` · ${pins.length} transaction${pins.length === 1 ? "" : "s"} pinned` : ""
            }`
          : "No candles"}
      </p>
    </ChartCard>
  )
}

/** The hover card: the candle's four figures, then the transactions pinned to
 *  that candle. Plain rows — the chart itself carries no icon. */
function CandleTooltip({
  point,
  index,
  money,
  volume,
  pins,
}: {
  point: Record<string, unknown>
  index: number
  money: (value: number, digits?: number) => string
  volume: (value: number) => string
  pins: PinnedMark[]
}) {
  const line = (name: string, value: string, key?: string) => (
    <div key={key} className="flex items-baseline justify-between gap-5">
      <span className="typo-label-01-regular text-fg-soft">{name}</span>
      <span className="typo-label-01-medium tabular-nums text-fg-loud">{value}</span>
    </div>
  )
  const day = pins.filter((pin) => pin.index === index)
  return (
    <div className="flex flex-col gap-1 p-3">
      {line("Open", money(Number(point.open)))}
      {line("High", money(Number(point.high)))}
      {line("Low", money(Number(point.low)))}
      {line("Close", money(Number(point.close)))}
      {Number(point.volume) > 0 ? line("Volume", volume(Number(point.volume))) : null}
      {day.length > 0 ? (
        <div className="mt-1 flex flex-col gap-1 border-t border-border-soft pt-1">
          {day.map((pin, at) =>
            line(pin.direction === "in" ? "Received" : "Sent", formatSats(pin.sats), `${at}-${pin.direction}`),
          )}
        </div>
      ) : null}
    </div>
  )
}

/** The wallet's own transactions on the price axis, as a rug under the plot:
 *  one 2 px tick per day, on the timeline rather than floating over the candles.
 *  It is the quietest mark that still says "I acted here", and it cannot turn
 *  into a blob when two transactions land on neighbouring days. The amount
 *  lives in the tooltip. */
function SpotEventRug({ pins }: { pins: PinnedMark[] }) {
  const { xScale, innerHeight } = useChart()
  const days = React.useMemo(() => {
    const seen = new Map<number, PinnedMark>()
    for (const pin of pins) if (!seen.has(pin.index)) seen.set(pin.index, pin)
    return [...seen.values()]
  }, [pins])
  if (days.length === 0) return null
  return (
    <g aria-hidden>
      {days.map((pin) => (
        <rect
          key={pin.index}
          x={xScale(new Date(pin.time)) - 1}
          y={innerHeight + 4}
          width={2}
          height={6}
          rx={1}
          fill="var(--fg-soft)"
        />
      ))}
    </g>
  )
}

SpotEventRug.displayName = "SpotEventRug"
// Post-overlay, like the registry's own markers: the rug sits in the bottom
// margin, outside the series clip.
;(SpotEventRug as unknown as Record<string, boolean>).__isPostOverlay = true

export { SpotCandles, type Candle, type SpotCandlesProps, type SpotPeriod, type SpotStat }