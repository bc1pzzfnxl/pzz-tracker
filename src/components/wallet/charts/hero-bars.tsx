"use client"

// The hero tile: what the wallet is worth, the move over the chosen range, and
// the range's closes as bars. Bklit draws the bars; the range control, the
// figure and its change stay ours.

import * as React from "react"

import { Bar } from "@/components/charts/bar"
import { BarChart } from "@/components/charts/bar-chart"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { Grid } from "@/components/charts/grid"
import { ChartTooltip } from "@/components/charts/tooltip"
import { YAxis } from "@/components/charts/y-axis"
import { ChartCard } from "@/components/ui/chart-card"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import type { PortfolioRange } from "@/lib/present"
import { formatCompactCurrency, formatCurrency } from "@/lib/chart-format"
import { cn } from "@/lib/utils"
import { SKULLET_BLOCK, useSampleMode } from "@/components/ui/loading"
import { ChangeNote, TileHeading } from "./parts"
import { APP_LOCALE } from "@/lib/locale"

type HeroBarsProps = Omit<React.ComponentProps<"div">, "children"> & {
  title?: string
  /** The portfolio's value now, in the card's currency. */
  value: number
  /** The change over the selected range. */
  change?: { amount: number; percent: number; label?: string }
  ranges?: PortfolioRange[]
  range?: string
  defaultRange?: string
  onRangeChange?: (range: string) => void
  currency: string
  locale?: string
}

function HeroBars({
  title = "Portfolio value",
  value,
  change,
  ranges = [],
  range: rangeProp,
  defaultRange,
  onRangeChange,
  currency,
  locale = APP_LOCALE,
  className,
  ...props
}: HeroBarsProps) {
  const [range, setRange] = React.useState(rangeProp ?? defaultRange ?? ranges[0]?.value ?? "")
  const sample = useSampleMode()
  React.useEffect(() => {
    if (rangeProp !== undefined) setRange(rangeProp)
  }, [rangeProp])
  const pick = (next: string) => {
    if (rangeProp === undefined) setRange(next)
    onRangeChange?.(next)
  }

  const current = ranges.find((entry) => entry.value === range) ?? ranges[0]
  const data = React.useMemo(
    () => (current?.bars ?? []).map((bar) => ({ name: bar.label, value: bar.value })),
    [current],
  )
  const money = React.useCallback(
    (amount: number) => formatCurrency(amount, { locale, currency, maximumFractionDigits: 2 }),
    [currency, locale],
  )
  const axisMoney = React.useCallback(
    (amount: number) => formatCompactCurrency(amount, { locale, currency }),
    [currency, locale],
  )
  const last = current?.bars.at(-1)

  return (
    <ChartCard className={cn("flex h-full min-h-[440px] flex-col gap-4", className)} {...props}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <TileHeading title={title} />
          <p className="typo-heading-04-semibold mt-3 tabular-nums text-fg-loud">{money(value)}</p>
          {change ? (
            <ChangeNote className="mt-2" amount={change.amount} percent={change.percent} label={change.label} currency={currency} locale={locale} />
          ) : null}
        </div>
        {ranges.length > 1 ? (
          <ChartSegmentedControl
            items={ranges.map((entry) => ({ value: entry.value, label: entry.label }))}
            value={range}
            onValueChange={pick}
            size="fit"
            variant="rounded"
            duration={200}
          />
        ) : null}
      </div>

      <div className="min-h-0 flex-1" aria-hidden {...(sample ? SKULLET_BLOCK : {})}>
        {data.length === 0 ? (
          <p className="typo-label-02-regular flex h-full items-center justify-center text-center text-fg-soft">
            No closes for this range yet.
          </p>
        ) : (
          <BarChart className="h-full" data={data} xDataKey="name" aspectRatio="auto" margin={{ top: 14, right: 4, bottom: 38, left: 52 }} barGap={0.62} animationDuration={600}>
            <Grid horizontal />
            <Bar dataKey="value" fill="var(--chart-1)" lineCap="round" />
            <YAxis numTicks={4} formatValue={axisMoney} />
            <BarXAxis maxLabels={7} />
            <ChartTooltip rows={(point) => [{ color: "var(--chart-1)", label: "Value", value: money(Number(point.value)) }]} showCrosshair={false} />
          </BarChart>
        )}
      </div>

      <p className="sr-only">
        {current ? `${current.label} range, ${data.length} points` : "No range selected"}, latest {money(last?.value ?? value)}.
      </p>
    </ChartCard>
  )
}

export { HeroBars, type HeroBarsProps }
