"use client"

import * as React from "react"
import { TriangleAlert } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

import { formatSignedPct } from "@/lib/bench/format"
import { MEMPOOL_NOTE } from "@/lib/bench/provenance"
import type { CurveData } from "@/lib/bench/curve"
import type { ParamSpec, ParamValues } from "@/lib/bench/strategies"
import { cn } from "@/lib/utils"

import {
  TONE_COLOR,
  TraceIndicatorChart,
  TracePriceChart,
  indicatorText,
} from "./StrategyRuleChart"

function formatThreshold(value: number, spec: ParamSpec | undefined): string {
  if (!spec) return Number.isInteger(value) ? String(value) : value.toFixed(2)
  if ((spec.step ?? 1) < 1) return value.toFixed(1)
  return String(Math.round(value))
}

function numericSpec(specs: ParamSpec[], key: string): ParamSpec | undefined {
  return specs.find((spec) => spec.name === key && (spec.kind === "int" || spec.kind === "float"))
}

/** Next threshold value for a ± step, clamped to its valid RSI sibling range. */
function steppedValue(
  spec: ParamSpec,
  current: number,
  direction: -1 | 1,
  thresholds: CurveData["thresholds"],
): number {
  const step = spec.step ?? 1
  let low = spec.min ?? 0
  let high = spec.max ?? 100
  if (spec.name === "oversold") {
    const overbought = thresholds.find((item) => item.key === "overbought")?.value
    if (overbought != null) high = Math.min(high, overbought - step)
  }
  if (spec.name === "overbought") {
    const oversold = thresholds.find((item) => item.key === "oversold")?.value
    if (oversold != null) low = Math.max(low, oversold + step)
  }
  const raw = direction > 0 ? current + step : current - step
  const clamped = Math.min(high, Math.max(low, raw))
  const decimals = step < 1 ? (String(step).split(".")[1]?.length ?? 1) : 0
  return Number(clamped.toFixed(decimals))
}

function indicatorCaption(data: CurveData): string {
  const { params, strategyId } = data
  if (strategyId === "MACD_TREND") {
    return `MACD ${String(params.fast ?? 12)} ${String(params.slow ?? 26)} ${String(params.signal ?? 9)}`
  }
  if (strategyId === "RSI_DCA") return `RSI ${String(params.period ?? 14)} · zones & thresholds`
  if (strategyId === "MA_CROSS") {
    return `${String(params.matype ?? "EMA")} ${String(params.fast ?? 21)} / ${String(params.slow ?? 55)}`
  }
  return `Trend SMA ${String(params.weeks ?? 200)}W · Overvalued ${String(params.ratio ?? 2.5)}x`
}

function latestPrimary(data: CurveData): number | null {
  for (let index = data.rows.length - 1; index >= 0; index--) {
    const value = data.rows[index]?.[data.primaryKey]
    if (typeof value === "number" && Number.isFinite(value)) return value
  }
  return null
}

interface StrategyLabProps {
  /** Null while the parameters cannot build a strategy; controls stay usable. */
  data: CurveData | null
  setParam: (name: string, value: ParamValues[string]) => void
}

/** The chosen profile's live rule chart (price lane + indicator/rule lane and
 *  its threshold handles), spanning the Curves & data section. */
export function StrategyLab({ data, setParam }: StrategyLabProps) {
  if (!data) {
    return (
      <div className="flex min-h-56 items-center justify-center rounded-2xl border border-dashed border-border-sub bg-surface-soft p-6 text-center">
        <p className="max-w-prose typo-body-02-regular text-fg-normal text-pretty">
          Fix the parameters above to draw this profile's rule chart.
        </p>
      </div>
    )
  }
  return <StrategyLabChart data={data} setParam={setParam} />
}

function StrategyLabChart({
  data,
  setParam,
}: {
  data: CurveData
  setParam: (name: string, value: ParamValues[string]) => void
}) {
  const thresholds = data.thresholds
  const latest = React.useMemo(() => latestPrimary(data), [data])
  const filteredCount = React.useMemo(
    () => data.events.filter((event) => event.kind === "filtered").length,
    [data.events],
  )
  const signalCount = React.useMemo(
    () =>
      data.events.filter(
        (event) =>
          event.kind === "cross-up" || event.kind === "cross-down" || event.kind === "filtered",
      ).length,
    [data.events],
  )
  const alpha = data.stats.equityAlpha
  const alphaFinite = Number.isFinite(alpha)
  const alphaTone = !alphaFinite
    ? "text-fg-normal"
    : alpha > 0
      ? "text-positive-strong"
      : alpha < 0
        ? "text-danger-strong"
        : "text-fg-normal"
  const isRsi = thresholds.some((threshold) => threshold.key === "oversold")
  const isMacd = Boolean(data.histKey)
  const hasFiltered = filteredCount > 0

  return (
    <div className="min-w-0 rounded-2xl border border-border-soft bg-surface-white p-4">
      {data.source === "mempool" ? (
        <Alert role="note" className="mb-3 max-w-prose">
          <TriangleAlert aria-hidden size={16} strokeWidth={2} />
          <AlertDescription className="text-fg-normal">
            <p>{MEMPOOL_NOTE}</p>
          </AlertDescription>
        </Alert>
      ) : null}
      <ul className="mb-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 typo-label-01-regular text-fg-normal">
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 shrink-0 rounded-full bg-accent" aria-hidden="true" />
          {data.primaryLabel}
        </li>
        {data.secondaryKey ? (
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 shrink-0 rounded-full bg-data" aria-hidden="true" />
            {data.secondaryLabel ?? "Signal"}
          </li>
        ) : null}
        {isMacd ? (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="flex h-2 w-3 shrink-0 items-end gap-px">
              <span className="h-1.5 w-1 bg-positive" />
              <span className="h-2 w-1 bg-danger" />
            </span>
            Histogram
          </li>
        ) : null}
        <li className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full bg-positive" aria-hidden="true" />
          Buy
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full bg-danger" aria-hidden="true" />
          Sell
        </li>
        {hasFiltered ? (
          <li className="flex items-center gap-1.5">
            <span className="size-2 shrink-0 rounded-full bg-fg-soft" aria-hidden="true" />
            Filtered
          </li>
        ) : null}
        {isRsi ? (
          <li className="flex items-center gap-1.5">
            <span className="size-2 shrink-0 rounded-full bg-positive/30" aria-hidden="true" />
            Dip zone
          </li>
        ) : null}
      </ul>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
              Price · daily candles
            </p>
            <p className="typo-label-01-regular text-fg-normal">executions on open</p>
          </div>
          <TracePriceChart data={data} showAxis className="mt-1 h-48 sm:h-56 xl:h-64" />
        </div>

        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
              {indicatorCaption(data)}
            </p>
            <p className="typo-label-01-regular text-fg-normal">thresholds & strategy signals</p>
          </div>
          <TraceIndicatorChart data={data} showAxis className="mt-1 h-48 sm:h-56 xl:h-64" />
        </div>
      </div>

      <div className="mt-3 flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border-soft pt-3">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 typo-label-01-regular text-fg-normal">
          <span>{data.primaryLabel}</span>
          <span className="typo-label-02-semibold tabular-nums text-fg-loud">
            {latest == null ? "-" : indicatorText(latest, data.unit)}
          </span>
        </p>
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 typo-label-01-regular text-fg-normal">
          <span>Executions</span>
          <span className="typo-label-02-semibold tabular-nums text-fg-loud">{data.stats.trades}</span>
          <span className="tabular-nums">
            ({data.stats.buys} buy / {data.stats.sells} sell)
          </span>
        </p>
        {signalCount > 0 ? (
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 typo-label-01-regular text-fg-normal">
            <span>Signals</span>
            <span className="typo-label-02-semibold tabular-nums text-fg-loud">{signalCount}</span>
            {filteredCount > 0 ? <span className="tabular-nums">({filteredCount} filtered)</span> : null}
          </p>
        ) : null}
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 typo-label-01-regular text-fg-normal">
          <span>Equity alpha</span>
          <span className={cn("typo-label-02-semibold tabular-nums", alphaTone)}>
            {alphaFinite ? formatSignedPct(alpha, 2) : "-"}
          </span>
        </p>
      </div>

      {thresholds.length > 0 ? (
        <div className="mt-3 flex min-w-0 flex-col gap-2 border-t border-border-soft pt-3">
          <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">Threshold handles</p>
          <div role="group" aria-label="Threshold handles" className="flex min-w-0 flex-wrap items-center gap-1.5">
            {thresholds.map((threshold) => {
              const spec = numericSpec(data.specs, threshold.key)
              const value = threshold.value
              const lower = spec ? steppedValue(spec, value, -1, thresholds) : null
              const upper = spec ? steppedValue(spec, value, 1, thresholds) : null
              const canLower = spec != null && lower != null && lower < value - 1e-9
              const canRaise = spec != null && upper != null && upper > value + 1e-9
              return (
                <div
                  key={threshold.key}
                  className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 rounded-full border border-border-soft bg-surface-white px-2.5 py-1.5"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: TONE_COLOR[threshold.tone] }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 typo-label-01-regular text-fg-normal">{threshold.label}</span>
                  <span className="typo-label-02-semibold tabular-nums text-fg-loud">
                    {formatThreshold(value, spec)}
                  </span>
                  {spec ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Lower ${threshold.label}`}
                        disabled={!canLower}
                        onClick={() => {
                          if (spec && lower != null) setParam(spec.name, lower)
                        }}
                        className="size-6 shrink-0 gap-0 p-0 typo-label-02-semibold leading-none hover:border-border-sub hover:bg-surface-soft disabled:opacity-40 pointer-coarse:size-11"
                      >
                        <span aria-hidden="true">-</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Raise ${threshold.label}`}
                        disabled={!canRaise}
                        onClick={() => {
                          if (spec && upper != null) setParam(spec.name, upper)
                        }}
                        className="size-6 shrink-0 gap-0 p-0 typo-label-02-semibold leading-none hover:border-border-sub hover:bg-surface-soft disabled:opacity-40 pointer-coarse:size-11"
                      >
                        <span aria-hidden="true">+</span>
                      </Button>
                    </span>
                  ) : (
                    <span className="typo-label-01-regular text-fg-normal">fixed</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
