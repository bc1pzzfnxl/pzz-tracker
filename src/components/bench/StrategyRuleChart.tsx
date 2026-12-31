"use client"

import * as React from "react"
import { curveLinear } from "d3-shape"

import { Band } from "@/components/charts/band"
import { Candlestick } from "@/components/charts/candlestick"
import { ComposedChart } from "@/components/charts/composed-chart"
import { Grid } from "@/components/charts/grid"
import { Line } from "@/components/charts/line"
import { Scatter } from "@/components/charts/scatter"
import { SeriesBar } from "@/components/charts/series-bar"
import { ChartTooltip } from "@/components/charts/tooltip"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import { formatDate, formatNumber } from "@/lib/chart-format"
import { formatBtc, formatSats, formatUsd } from "@/lib/bench/format"
import { cn } from "@/lib/utils"

import type { CurveData, CurveThreshold, RuleEvent } from "@/lib/bench/curve"
import type { TradeFill } from "@/lib/bench/engine"

export type TraceRow = Record<string, unknown>

export const TONE_COLOR: Record<CurveThreshold["tone"], string> = {
  accent: "var(--accent)",
  data: "var(--data)",
  positive: "var(--positive)",
  danger: "var(--danger)",
  neutral: "var(--fg-soft)",
}

export function eventColor(event: RuleEvent): string {
  if (event.kind === "filtered") return "var(--fg-soft)"
  if (event.kind === "sell" || event.kind === "cross-down") return "var(--danger)"
  if (event.kind === "buy" || event.kind === "seed" || event.kind === "cross-up") return "var(--positive)"
  return "var(--accent)"
}

export function groupEventsByTime(events: RuleEvent[]): Map<number, RuleEvent[]> {
  const map = new Map<number, RuleEvent[]>()
  for (const event of events) {
    const list = map.get(event.time)
    if (list) list.push(event)
    else map.set(event.time, [event])
  }
  return map
}

export function buildTraceRows(data: CurveData): TraceRow[] {
  const oversold = data.thresholds.find((threshold) => threshold.key === "oversold")?.value
  const overbought = data.thresholds.find((threshold) => threshold.key === "overbought")?.value

  const rows: TraceRow[] = data.rows.map((row) => {
    const next: TraceRow = { ...row }
    for (const threshold of data.thresholds) next[`thr_${threshold.key}`] = threshold.value
    if (oversold != null) {
      next.zoneDipLow = 0
      next.zoneDipHigh = oversold
    }
    if (overbought != null) {
      next.zoneTpLow = overbought
      next.zoneTpHigh = 100
    }
    if (data.histKey) {
      const hist = row[data.histKey]
      if (typeof hist === "number" && Number.isFinite(hist)) {
        next.histUp = hist >= 0 ? hist : undefined
        next.histDown = hist < 0 ? hist : undefined
      }
    }
    return next
  })

  const byTime = new Map<number, TraceRow>()
  for (const row of rows) if (typeof row.time === "number") byTime.set(row.time, row)

  for (const event of data.events) {
    const row = byTime.get(event.time)
    if (!row) continue
    if (event.executed) {
      if (event.side === "BUY") row.execBuy = event.price
      else if (event.side === "SELL") row.execSell = event.price
    }
    if (event.kind === "cross-up") row.sigBuy = event.indicatorValue ?? undefined
    else if (event.kind === "cross-down") row.sigSell = event.indicatorValue ?? undefined
    else if (event.kind === "filtered") row.sigFiltered = event.indicatorValue ?? undefined
  }

  return rows
}

function compactPrice(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1000) return `${value < 0 ? "-" : ""}$${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`
  return `${value < 0 ? "-" : ""}$${abs.toFixed(abs >= 100 ? 0 : 1)}`
}

export function priceText(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-"
  const sign = value < 0 ? "-" : ""
  const abs = Math.abs(value)
  return `${sign}$${formatNumber(abs, { minimumFractionDigits: abs >= 100 ? 0 : 2, maximumFractionDigits: abs >= 100 ? 0 : 2 })}`
}

export function indicatorText(value: unknown, unit: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-"
  if (unit === "USD") {
    const abs = Math.abs(value)
    const digits = abs >= 100 ? 1 : 2
    return `${value < 0 ? "-" : ""}$${formatNumber(abs, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
  }
  if (unit === "RSI") return formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  if (unit === "×") return `${formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`
  return `${formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`
}

function indicatorAxis(value: number, unit: string): string {
  if (!Number.isFinite(value)) return ""
  if (unit === "USD") {
    const abs = Math.abs(value)
    if (abs >= 1000) return `${value < 0 ? "-" : ""}$${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`
    return `${value < 0 ? "-" : ""}$${abs.toFixed(abs >= 100 ? 0 : abs >= 10 ? 1 : 2)}`
  }
  if (unit === "×") return `${value.toFixed(value >= 10 ? 0 : 1)}×`
  return String(Math.round(value))
}

function dateLabel(point: TraceRow): string {
  const raw = point.date
  const date = raw instanceof Date ? raw : new Date(typeof raw === "number" || typeof raw === "string" ? raw : Number.NaN)
  if (Number.isNaN(date.getTime())) return ""
  return formatDate(date, { month: "short", day: "numeric", year: "numeric" })
}

export function TipBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-[180px] max-w-[250px] flex-col gap-1.5 p-2.5">
      {title ? <p className="typo-label-01-semibold text-fg-loud">{title}</p> : null}
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  )
}

export function TipRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="flex min-w-0 items-center gap-1.5 typo-label-01-regular text-fg-normal">
        {color ? (
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        ) : null}
        <span className="truncate">{label}</span>
      </span>
      <span className="shrink-0 typo-label-01-medium tabular-nums text-fg-loud">{value}</span>
    </div>
  )
}

/** Fill details for a trade dot: exact BTC/sats, unit fill price, gross USD
 *  notional, fee and the explicit net USD cash flow. */
export function TradeTipRows({ side, fill }: { side: "BUY" | "SELL"; fill: TradeFill }) {
  return (
    <>
      <TipRow label={side === "BUY" ? "Bought" : "Sold"} value={formatBtc(fill.btc)} />
      <TipRow label="Sats" value={formatSats(fill.btc * 1e8)} />
      <TipRow label="Fill price" value={formatUsd(fill.price)} />
      <TipRow label="Gross value" value={formatUsd(fill.grossUsd)} />
      <TipRow label="Fee" value={formatUsd(fill.feeUsd)} />
      <TipRow label={side === "BUY" ? "Net spent" : "Net received"} value={formatUsd(fill.netUsd)} />
    </>
  )
}

function EventTip({ event }: { event: RuleEvent }) {
  if (!event.executed || !event.fill || !event.side) return null
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 typo-label-01-semibold text-fg-loud">
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: eventColor(event) }}
        />
        <span className="min-w-0 text-pretty">{event.label}</span>
      </div>
      <TradeTipRows side={event.side} fill={event.fill} />
    </div>
  )
}

function ensureIndicatorDomain(data: CurveData, rows: TraceRow[]): Record<string, [number, number]> | undefined {
  if (data.primaryDomain) return { left: data.primaryDomain }
  const keys: Array<[string, string?]> = [[data.primaryKey]]
  if (data.secondaryKey) keys.push([data.secondaryKey])
  if (data.histKey) keys.push([data.histKey])
  for (const threshold of data.thresholds) keys.push([`thr_${threshold.key}`])
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const row of rows) {
    for (const [key] of keys) {
      const value = row[key]
      if (typeof value === "number" && Number.isFinite(value)) {
        if (value < min) min = value
        if (value > max) max = value
      }
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined
  const span = max - min || Math.max(Math.abs(max), 1) * 0.2
  const pad = span * 0.08
  return { left: [min - pad, max + pad] }
}

const CHART_MARGIN = { top: 10, right: 8, bottom: 36, left: 54 }

/** The top TradingView-style lane: daily candles with real execution arrows. */
export function TracePriceChart({
  data,
  className,
  showAxis = true,
}: {
  data: CurveData
  className?: string
  showAxis?: boolean
}) {
  const rows = React.useMemo(() => buildTraceRows(data), [data])
  const eventsByTime = React.useMemo(() => groupEventsByTime(data.events), [data.events])
  const dense = data.stats.trades > 40
  const radius = dense ? 2.25 : 3.75

  const renderTooltip = React.useCallback(
    ({ point }: { point: TraceRow; index: number }) => {
      const events = eventsByTime.get(Number(point.time)) ?? []
      return (
        <TipBox title={dateLabel(point)}>
          <div className="flex flex-col gap-1 border-b border-border-soft pb-1">
            <TipRow label="Open" value={priceText(point.open)} />
            <TipRow label="High" value={priceText(point.high)} />
            <TipRow label="Low" value={priceText(point.low)} />
            <TipRow label="Close" value={priceText(point.close)} />
          </div>
          {events.map((event, index) => {
            const key = `${event.time}-${event.kind}-${index}`
            if (event.executed && event.fill && event.side) return <EventTip key={key} event={event} />
            return (
              <TipRow
                key={key}
                label={event.label}
                value={event.executed ? priceText(event.price) : "signal"}
                color={eventColor(event)}
              />
            )
          })}
        </TipBox>
      )
    },
    [eventsByTime],
  )

  return (
    <div
      className={cn("min-w-0", className ?? "h-36 sm:h-44")}
      role="img"
      aria-label={`Daily BTC price candles with ${data.stats.buys} buys and ${data.stats.sells} sells marked`}
    >
      {/* Rule lab charts pre-reveal while hidden and update on every tuning
          step; snap data changes statically instead of re-morphing paths or
          y-domains on each change. */}
      <ComposedChart
        data={rows}
        margin={showAxis ? CHART_MARGIN : { ...CHART_MARGIN, bottom: 8 }}
        aspectRatio=""
        style={{ height: "100%" }}
        animationDuration={0}
        yDomainTween={false}
        yDomainTweenDuration={0}
      >
        <Grid horizontal numTicksRows={4} />
        <Candlestick
          yAxisId="price"
          positiveFill="var(--chart-positive)"
          negativeFill="var(--chart-negative)"
          fadedOpacity={0.35}
          widthRatio={0.68}
        />
        <Scatter
          yAxisId="price"
          dataKey="execBuy"
          fill="var(--positive)"
          radius={radius}
          strokeWidth={0}
          outlineWidth={1}
          outlineColor="var(--surface-white)"
          fadeOnHover={false}
          showActiveHighlight={false}
        />
        <Scatter
          yAxisId="price"
          dataKey="execSell"
          fill="var(--danger)"
          radius={radius}
          strokeWidth={0}
          outlineWidth={1}
          outlineColor="var(--surface-white)"
          fadeOnHover={false}
          showActiveHighlight={false}
        />
        <YAxis yAxisId="price" numTicks={3} formatValue={compactPrice} />
        {showAxis ? <XAxis numTicks={4} labels={data.labels} /> : null}
        <ChartTooltip
          className="rounded-2xl border border-border-sub bg-surface-white shadow-lg"
          backgroundColor="var(--surface-white)"
          content={renderTooltip}
          indicatorEnd="plot"
        />
      </ComposedChart>
    </div>
  )
}

/** The rule lane: RSI zones / MACD lines+histogram / fast+slow MAs / ratio,
 *  thresholds, cross signals, filtered signals and executions for RSI/MACRO. */
export function TraceIndicatorChart({
  data,
  className,
  showAxis = true,
}: {
  data: CurveData
  className?: string
  showAxis?: boolean
}) {
  const rows = React.useMemo(() => buildTraceRows(data), [data])
  const eventsByTime = React.useMemo(() => groupEventsByTime(data.events), [data.events])
  const domains = React.useMemo(() => ensureIndicatorDomain(data, rows), [data, rows])
  const isMacd = Boolean(data.histKey)
  const isMa = data.strategyId === "MA_CROSS"
  const showTradeDotsOnIndicator = !isMacd && !isMa
  const dense = data.stats.trades > 40
  const radius = dense ? 2 : 3.5
  const oversold = data.thresholds.find((threshold) => threshold.key === "oversold")?.value
  const overbought = data.thresholds.find((threshold) => threshold.key === "overbought")?.value
  const showRsiBands = oversold != null && overbought != null

  const renderTooltip = React.useCallback(
    ({ point }: { point: TraceRow; index: number }) => {
      const events = eventsByTime.get(Number(point.time)) ?? []
      return (
        <TipBox title={dateLabel(point)}>
          <div className="flex flex-col gap-1">
            <TipRow label={data.primaryLabel} value={indicatorText(point[data.primaryKey], data.unit)} color="var(--accent)" />
            {data.secondaryKey ? (
              <TipRow
                label={data.secondaryLabel ?? "Signal"}
                value={indicatorText(point[data.secondaryKey], data.unit)}
                color="var(--data)"
              />
            ) : null}
            {data.histKey ? (
              <TipRow label="Histogram" value={indicatorText(point[data.histKey], data.unit)} color="var(--fg-soft)" />
            ) : null}
          </div>
          {events.length > 0 ? (
            <div className="flex flex-col gap-1.5 border-t border-border-soft pt-1.5">
              {events.map((event, index) => {
                const key = `${event.time}-${event.kind}-${index}`
                if (event.executed && event.fill && event.side) return <EventTip key={key} event={event} />
                return (
                  <TipRow
                    key={key}
                    label={event.label}
                    value={event.indicatorValue == null ? "signal" : indicatorText(event.indicatorValue, data.unit)}
                    color={eventColor(event)}
                  />
                )
              })}
            </div>
          ) : null}
        </TipBox>
      )
    },
    [data, eventsByTime],
  )

  return (
    <div
      className={cn("min-w-0", className ?? "h-40 sm:h-52")}
      role="img"
      aria-label={`${data.primaryLabel}${data.secondaryLabel ? ` and ${data.secondaryLabel}` : ""} with thresholds and strategy signals`}
    >
      {/* Same static live-update snap as the price lane above. */}
      <ComposedChart
        data={rows}
        margin={showAxis ? CHART_MARGIN : { ...CHART_MARGIN, bottom: 8 }}
        aspectRatio=""
        style={{ height: "100%" }}
        animationDuration={0}
        yDomainTween={false}
        yDomainTweenDuration={0}
        yDomains={domains}
        maxBarSize={5}
      >
        <Grid horizontal numTicksRows={3} />
        {showRsiBands ? (
          <>
            <Band
              upperKey="zoneDipHigh"
              lowerKey="zoneDipLow"
              fill="var(--positive)"
              fillOpacity={0.08}
              stroke="transparent"
              strokeWidth={0}
              showInTooltip={false}
              curve={curveLinear}
            />
            <Band
              upperKey="zoneTpHigh"
              lowerKey="zoneTpLow"
              fill="var(--danger)"
              fillOpacity={0.07}
              stroke="transparent"
              strokeWidth={0}
              showInTooltip={false}
              curve={curveLinear}
            />
          </>
        ) : null}
        {data.histKey ? (
          <>
            <SeriesBar dataKey="histUp" fill="var(--positive)" radius={0} fadedOpacity={0.35} />
            <SeriesBar dataKey="histDown" fill="var(--danger)" radius={0} fadedOpacity={0.35} />
          </>
        ) : null}
        {data.thresholds.map((threshold) => (
          <Line
            key={threshold.key}
            dataKey={`thr_${threshold.key}`}
            stroke={TONE_COLOR[threshold.tone]}
            strokeWidth={1.1}
            strokeDasharray="4 4"
            fadeEdges={false}
            showHighlight={false}
            animate={false}
          />
        ))}
        {data.secondaryKey ? (
          <Line dataKey={data.secondaryKey} stroke="var(--data)" strokeWidth={2} fadeEdges={false} />
        ) : null}
        <Line dataKey={data.primaryKey} stroke="var(--accent)" strokeWidth={2.4} fadeEdges={false} />
        {showTradeDotsOnIndicator ? (
          <>
            <Scatter
              dataKey="buy"
              fill="var(--positive)"
              radius={radius}
              strokeWidth={0}
              outlineWidth={1}
              outlineColor="var(--surface-white)"
              fadeOnHover={false}
              showActiveHighlight={false}
            />
            <Scatter
              dataKey="sell"
              fill="var(--danger)"
              radius={radius}
              strokeWidth={0}
              outlineWidth={1}
              outlineColor="var(--surface-white)"
              fadeOnHover={false}
              showActiveHighlight={false}
            />
          </>
        ) : (
          <>
            <Scatter
              dataKey="sigBuy"
              fill="var(--positive)"
              radius={4}
              strokeWidth={0}
              outlineWidth={1.25}
              outlineColor="var(--surface-white)"
              fadeOnHover={false}
              showActiveHighlight={false}
            />
            <Scatter
              dataKey="sigSell"
              fill="var(--danger)"
              radius={4}
              strokeWidth={0}
              outlineWidth={1.25}
              outlineColor="var(--surface-white)"
              fadeOnHover={false}
              showActiveHighlight={false}
            />
            <Scatter
              dataKey="sigFiltered"
              fill="var(--fg-soft)"
              radius={2.75}
              strokeWidth={0}
              fadeOnHover={false}
              showActiveHighlight={false}
            />
          </>
        )}
        <YAxis numTicks={3} formatValue={(value) => indicatorAxis(value, data.unit)} />
        {showAxis ? <XAxis numTicks={4} labels={data.labels} /> : null}
        <ChartTooltip
          className="rounded-2xl border border-border-sub bg-surface-white shadow-lg"
          backgroundColor="var(--surface-white)"
          content={renderTooltip}
          dotSize={4}
        />
      </ComposedChart>
    </div>
  )
}
