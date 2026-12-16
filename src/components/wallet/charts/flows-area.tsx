"use client"

// The Flows tile: the running net of every sats in and out, one point per day,
// priced at today's rate. Bklit's area chart draws the curve; the tile keeps
// its own total, its change and the year-long copy.

import * as React from "react"

import { Area } from "@/components/charts/area"
import { AreaChart } from "@/components/charts/area-chart"
import { Grid } from "@/components/charts/grid"
import { ChartTooltip } from "@/components/charts/tooltip"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import { ChartCard } from "@/components/ui/chart-card"
import { formatCompactCurrency, formatCurrency, formatDay } from "@/lib/chart-format"
import type { FlowPoint } from "@/lib/present"
import { cn } from "@/lib/utils"
import { SKULLET_BLOCK, useSampleMode } from "@/components/ui/loading"
import { ChangeNote, TileHeading } from "./parts"
import { APP_LOCALE } from "@/lib/locale"

type FlowsAreaProps = Omit<React.ComponentProps<"div">, "children"> & {
  title?: string
  description?: string
  totalLabel?: string
  /** The window's net flow, in the card's currency; omitted when there is no activity to total. */
  total?: number
  changeLabel?: string
  /** The newest day's net flow; omitted when there is no activity to total. */
  change?: number
  /** One point per day, oldest first. */
  data: FlowPoint[]
  currency: string
  locale?: string
}

function FlowsArea({
  title = "Flows",
  description,
  totalLabel = "Net flow",
  total,
  changeLabel,
  change,
  data,
  currency,
  locale = APP_LOCALE,
  className,
  ...props
}: FlowsAreaProps) {
  const points = React.useMemo(
    () => data.map((point) => ({ date: new Date(`${point.date}T00:00:00Z`), value: point.value })),
    [data],
  )
  const labels = React.useMemo(
    () => data.map((point) => formatDay(point.date, { month: "short", day: "numeric" }, locale)),
    [data, locale],
  )
  const money = React.useCallback(
    (value: number) => formatCurrency(value, { locale, currency, maximumFractionDigits: 2 }),
    [currency, locale],
  )
  const axisMoney = React.useCallback(
    (value: number) => formatCompactCurrency(value, { locale, currency }),
    [currency, locale],
  )
  const first = points[0]?.date.getTime() ?? 0
  const last = points[points.length - 1]?.date.getTime() ?? 0

  return (
    <ChartCard className={cn("h-full gap-4", className)} {...props}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TileHeading title={title} description={description} />
        {total != null ? (
          <div className="text-right">
            <p className="typo-label-01-regular text-fg-soft">{totalLabel}</p>
            <p className="typo-heading-03-semibold mt-1 tabular-nums text-fg-loud">{money(total)}</p>
            {change != null ? (
              <ChangeNote className="mt-1" amount={change} label={changeLabel} currency={currency} locale={locale} />
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="min-h-[168px] flex-1" aria-hidden {...(useSampleMode() ? SKULLET_BLOCK : {})}>
        <AreaChart
          data={points}
          aspectRatio="auto"
          style={{ height: "100%" }}
          margin={{ top: 14, right: 8, bottom: 38, left: 46 }}
          animationDuration={600}
        >
          <Grid horizontal />
          <Area dataKey="value" fill="var(--chart-1)" stroke="var(--chart-1)" strokeWidth={2} fadeEdges={false} />
          <YAxis numTicks={4} formatValue={axisMoney} />
          <XAxis numTicks={4} labels={labels} labelClassName="text-[11px]" />
          <ChartTooltip
            rows={(point) => [{ color: "var(--chart-1)", label: "Net flow", value: money(Number(point.value)) }]}
            showDots
          />
        </AreaChart>
      </div>

      {total != null ? (
        <p className="sr-only">
          Net flow over the last year, {money(points[0]?.value ?? 0)} at the start of the window and {money(total)} now,
          between {new Date(first).toISOString().slice(0, 10)} and {new Date(last).toISOString().slice(0, 10)}.
        </p>
      ) : null}
    </ChartCard>
  )
}

export { FlowsArea, type FlowsAreaProps }
