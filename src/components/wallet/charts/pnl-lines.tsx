"use client"

// The PnL tile: the portfolio's value against its cost basis, one line each.
// The gap between them is the unrealised result, so both lines share one
// y-axis and the headline quotes the current difference.

import * as React from "react"

import { Grid } from "@/components/charts/grid"
import { Line } from "@/components/charts/line"
import { LineChart } from "@/components/charts/line-chart"
import { ChartTooltip } from "@/components/charts/tooltip"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import { ChartCard } from "@/components/ui/chart-card"
import { formatCompactCurrency, formatCurrency, formatDay } from "@/lib/chart-format"
import type { PnlPoint } from "@/lib/present"
import { cn } from "@/lib/utils"
import { SKULLET_BLOCK, useSampleMode } from "@/components/ui/loading"
import { ChangeNote, PlotLegend, TileHeading } from "./parts"
import { APP_LOCALE } from "@/lib/locale"

/** One line: the key it reads in each point's `values`, its name, its colour. */
type PnlSeries = { key: string; label: string; color: string }

const DAY = 86_400_000

type PnlLinesProps = Omit<React.ComponentProps<"div">, "children"> & {
  title?: string
  /** The label over the headline figure ("Unrealized"). */
  totalLabel?: string
  /** The headline figure, in the card's currency. */
  total: number
  /** The headline move, in percent. */
  change: number
  changeLabel?: string
  series?: PnlSeries[]
  /** One day of every line, oldest first. */
  data: PnlPoint[]
  currency: string
  locale?: string
}

function PnlLines({
  title = "Unrealized PnL",
  totalLabel = "Unrealized",
  total,
  change,
  changeLabel,
  series = [],
  data,
  currency,
  locale = APP_LOCALE,
  className,
  ...props
}: PnlLinesProps) {
  const points = React.useMemo(
    () => data.map((point) => ({ date: new Date(`${point.date}T00:00:00Z`), ...point.values })),
    [data],
  )
  const labels = React.useMemo(() => {
    // Multi-year history repeats month names on the axis, so quote the year
    // there; a short history keeps the compact month + day label.
    const span = data.length > 1 ? Date.parse(data[data.length - 1].date) - Date.parse(data[0].date) : 0
    const options: Intl.DateTimeFormatOptions =
      span > 365 * DAY ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" }
    return data.map((point) => formatDay(point.date, options, locale))
  }, [data, locale])
  const money = React.useCallback(
    (value: number) => formatCurrency(value, { locale, currency, maximumFractionDigits: 2 }),
    [currency, locale],
  )
  const axisMoney = React.useCallback(
    (value: number) => formatCompactCurrency(value, { locale, currency }),
    [currency, locale],
  )
  const rows = React.useCallback(
    (point: Record<string, unknown>) =>
      series.map((line) => ({
        color: line.color,
        label: line.label,
        value: money(Number(point[line.key] ?? 0)),
      })),
    [money, series],
  )

  return (
    <ChartCard className={cn("h-full gap-4", className)} {...props}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TileHeading title={title} />
        <div className="text-right">
          <p className="typo-label-01-regular text-fg-soft">{totalLabel}</p>
          <p className="typo-heading-03-semibold mt-1 tabular-nums text-fg-loud">{money(total)}</p>
          <ChangeNote className="mt-1" percent={change} label={changeLabel} currency={currency} locale={locale} />
        </div>
      </div>

      <div className="min-h-[196px] flex-1" aria-hidden {...(useSampleMode() ? SKULLET_BLOCK : {})}>
        <LineChart data={points} aspectRatio="auto" style={{ height: "100%" }} margin={{ top: 14, right: 8, bottom: 38, left: 46 }} animationDuration={600}>
          <Grid horizontal />
          {series.map((line) => (
            <Line key={line.key} dataKey={line.key} stroke={line.color} strokeWidth={2} fadeEdges={false} />
          ))}
          <YAxis numTicks={4} formatValue={axisMoney} />
          <XAxis numTicks={4} labels={labels} labelClassName="text-[11px]" />
          <ChartTooltip rows={rows} showDots dotSize={4} />
        </LineChart>
      </div>

      <PlotLegend items={series} />
    </ChartCard>
  )
}

export { PnlLines, type PnlLinesProps, type PnlSeries }
