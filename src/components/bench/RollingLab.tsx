"use client"

import * as React from "react"
import { ChevronDown, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { InfoTip } from "@/components/ui/info-tip"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatSignedPct, formatUsd } from "@/lib/bench/format"
import {
  rollingWindows,
  type RollingHorizon,
  type RollingMoney,
  type RollingResult,
  type RollingSummary,
  type RollingWindowRow,
} from "@/lib/bench/rolling"
import type { Ohlc } from "@/lib/bench/engine"
import type { ParamValues, StrategyDesc } from "@/lib/bench/strategies"
import { formatDay, formatPercent } from "@/lib/chart-format"
import { formatCount, plural } from "@/lib/locale"

const DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }

function day(iso: string | null): string {
  return iso === null ? "—" : formatDay(iso, DAY)
}

function pct(value: number | null, digits = 1): string {
  return value === null || !Number.isFinite(value) ? "—" : formatSignedPct(value, digits)
}

function returnPct(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : formatSignedPct(value * 100, 1)
}

function money(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : formatUsd(value)
}

function share(summary: RollingSummary | null): string {
  return summary === null ? "—" : formatPercent(summary.positiveShare, { maximumFractionDigits: 1 })
}

function SummaryRow({
  label,
  hint,
  summary,
  kind,
}: {
  label: string
  hint: string
  summary: RollingSummary | null
  kind: "alpha" | "return" | "money"
}) {
  const fmt = kind === "return" ? returnPct : kind === "money" ? money : pct
  return (
    <TableRow>
      <TableCell className="typo-body-03-medium whitespace-nowrap px-2 text-fg-normal">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          {label}
          <InfoTip label={label}>{hint}</InfoTip>
        </span>
      </TableCell>
      <TableCell className="typo-body-03-semibold px-2 text-right tabular-nums text-fg-loud">
        {fmt(summary?.median ?? null)}
      </TableCell>
      <TableCell className="typo-body-03-regular px-2 text-right tabular-nums text-fg-normal">
        {fmt(summary?.low ?? null)}
      </TableCell>
      <TableCell className="typo-body-03-regular px-2 text-right tabular-nums text-fg-normal">
        {fmt(summary?.high ?? null)}
      </TableCell>
      <TableCell className="typo-body-03-regular px-2 text-right tabular-nums text-fg-normal">
        {kind === "money" ? "—" : share(summary)}
      </TableCell>
    </TableRow>
  )
}

function SummaryTable({ horizon }: { horizon: RollingHorizon }) {
  const s = horizon.summary
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-border-soft">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="typo-label-02-semibold h-auto px-2 py-2.5 text-fg-normal">Metric</TableHead>
            <TableHead className="typo-label-02-semibold h-auto px-2 py-2.5 text-right text-fg-normal">Median</TableHead>
            <TableHead className="typo-label-02-semibold h-auto px-2 py-2.5 text-right text-fg-normal">Low</TableHead>
            <TableHead className="typo-label-02-semibold h-auto px-2 py-2.5 text-right text-fg-normal">High</TableHead>
            <TableHead className="typo-label-02-semibold h-auto px-2 py-2.5 text-right text-fg-normal">Positive</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <SummaryRow
            label="Sats alpha vs DCA"
            hint="Per-window sats alpha against the DCA baseline: (strategy sats − DCA sats) / DCA sats. Positive means the strategy beat DCA in that window."
            summary={s.satsAlpha}
            kind="alpha"
          />
          <SummaryRow
            label="Equity alpha vs DCA"
            hint="Per-window dollar equity alpha against the DCA baseline: (strategy equity − DCA equity) / DCA equity."
            summary={s.equityAlpha}
            kind="alpha"
          />
          <SummaryRow
            label="Strategy return"
            hint="Per-window final strategy equity against total paid-in capital (start capital + weekly deposits), before annualising."
            summary={s.stratReturn}
            kind="return"
          />
          <SummaryRow
            label="DCA return"
            hint="Per-window final DCA baseline equity against total paid-in capital."
            summary={s.baseReturn}
            kind="return"
          />
          <SummaryRow
            label="Strategy fees"
            hint="Strategy trading fees paid inside each window, already deducted from final equity."
            summary={s.strategyFees}
            kind="money"
          />
          <SummaryRow
            label="DCA fees"
            hint="Fees paid by the DCA baseline inside each window, already deducted from final equity."
            summary={s.baselineFees}
            kind="money"
          />
        </TableBody>
      </Table>
    </div>
  )
}

function StatusBadge({ status }: { status: RollingWindowRow["status"] }) {
  return (
    <span
      className={
        status === "included"
          ? "inline-flex rounded-full bg-positive-tint px-2 py-0.5 typo-label-02-medium text-positive-strong"
          : "inline-flex rounded-full bg-surface-soft px-2 py-0.5 typo-label-02-medium text-fg-normal"
      }
    >
      {status === "included" ? "Included" : "Excluded"}
    </span>
  )
}

function AllWindows({ horizon, warmup }: { horizon: RollingHorizon; warmup: number }) {
  const [open, setOpen] = React.useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="inline"
          className="h-auto gap-1.5 rounded-full px-2 py-1 typo-body-03-medium text-fg-normal hover:text-fg-loud"
        >
          <ChevronDown
            aria-hidden
            size={14}
            strokeWidth={2}
            className={
              open
                ? "rotate-180 transition-transform duration-150 ease-out motion-reduce:transition-none"
                : "transition-transform duration-150 ease-out motion-reduce:transition-none"
            }
          />
          {open ? "Hide all windows" : "Show all windows"} ({formatCount(horizon.candidateCount)})
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">
        {open ? (
          <>
            <p className="mb-2 typo-body-03-regular text-fg-normal text-pretty">
              Every weekly candidate start through {day(horizon.lastEnd)} · warmup required: {formatCount(warmup)}{" "}
              {plural(warmup, "day")}. Excluded windows start before the strategy is decidable.
            </p>
            <div className="max-h-[32rem] overflow-y-auto overscroll-contain rounded-2xl border border-border-soft">
              <Table className="[&_td]:px-1.5 [&_th]:px-1.5 [&_th]:whitespace-normal [&_th]:align-bottom [&_td]:text-base [&_th]:text-base [&_td]:leading-[1.4] [&_th]:leading-[1.2]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Window</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Sats alpha</TableHead>
                    <TableHead className="text-right">Equity alpha</TableHead>
                    <TableHead className="text-right">Strategy</TableHead>
                    <TableHead className="text-right">DCA</TableHead>
                    <TableHead className="text-right">Paid in</TableHead>
                    <TableHead className="text-right">Strategy ret.</TableHead>
                    <TableHead className="text-right">DCA ret.</TableHead>
                    <TableHead className="text-right">Strategy fees</TableHead>
                    <TableHead className="text-right">DCA fees</TableHead>
                    <TableHead className="text-right">Trades</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {horizon.rows.map((row) => (
                    <TableRow key={`${row.startIndex}-${row.status}`}>
                      <TableCell className="tabular-nums">
                        {row.start} → {row.end}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={row.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{pct(row.satsAlpha)}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(row.equityAlpha)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.finalStrat)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.finalBase)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.invested)}</TableCell>
                      <TableCell className="text-right tabular-nums">{returnPct(row.stratReturn)}</TableCell>
                      <TableCell className="text-right tabular-nums">{returnPct(row.baseReturn)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.strategyFees)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(row.baselineFees)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.trades === null ? "—" : formatCount(row.trades)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  )
}

function HorizonBlock({ horizon, warmup, result }: { horizon: RollingHorizon; warmup: number; result: RollingResult }) {
  return (
    <section className="min-w-0 rounded-2xl border border-border-soft bg-surface-white p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="typo-body-04-semibold leading-snug text-fg-loud">{horizon.label}</h3>
        <p className="typo-label-02-regular tabular-nums text-fg-normal">
          {formatCount(horizon.days)} daily candles · start every {formatCount(result.stepDays)}{" "}
          {plural(result.stepDays, "day")}
        </p>
      </div>

      <dl className="mt-3 grid gap-x-8 gap-y-2 typo-body-03-regular leading-snug text-fg-normal sm:grid-cols-2">
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
          <dt className="text-fg-soft">Windows</dt>
          <dd className="min-w-0 tabular-nums">
            {formatCount(horizon.includedCount)} included · {formatCount(horizon.excludedCount)} excluded ·{" "}
            {formatCount(horizon.candidateCount)} candidates
          </dd>
        </div>
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
          <dt className="text-fg-soft">Warmup</dt>
          <dd className="tabular-nums">{formatCount(warmup)} days required before a window starts</dd>
        </div>
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
          <dt className="text-fg-soft">Candidate starts</dt>
          <dd className="tabular-nums">
            {day(horizon.firstStart)} → {day(horizon.lastStart)}
          </dd>
        </div>
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
          <dt className="text-fg-soft">Included starts</dt>
          <dd className="tabular-nums">
            {day(horizon.firstIncludedStart)} → {day(horizon.lastIncludedStart)}
          </dd>
        </div>
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
          <dt className="text-fg-soft">Window ends</dt>
          <dd className="tabular-nums">
            {day(horizon.firstEnd)} → {day(horizon.lastEnd)}
          </dd>
        </div>
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
          <dt className="text-fg-soft">Last loaded candle</dt>
          <dd className="tabular-nums">{day(result.lastCandleDay)}</dd>
        </div>
      </dl>

      {horizon.includedCount === 0 ? (
        <p className="mt-3 typo-body-03-regular text-fg-normal text-pretty">
          No full {horizon.label} window fits after the {formatCount(warmup)}-day warmup before the selected end date.
          Pick a longer loaded history or shorter periods to see rolling results.
        </p>
      ) : (
        <SummaryTable horizon={horizon} />
      )}
      <AllWindows horizon={horizon} warmup={warmup} />
    </section>
  )
}

interface RollingLabProps {
  candles: Ohlc[]
  endDay: string
  desc: StrategyDesc
  params: ParamValues
  money: RollingMoney
}

/** Rolling-window sensitivity tab: overlapping weekly-start windows at fixed
 *  horizons over the loaded history up to the selected end date. */
export function RollingLab({ candles, endDay, desc, params, money }: RollingLabProps) {
  const [result, setResult] = React.useState<RollingResult | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(true)

  React.useEffect(() => {
    let cancelled = false
    setPending(true)
    setResult(null)
    setError(null)
    // Debounce so dragging a slider settles before the weekly backtests run.
    const timer = window.setTimeout(() => {
      try {
        const next = rollingWindows({ candles, endDay, desc, params, money })
        if (!cancelled) {
          setResult(next)
          setPending(false)
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Couldn't compute rolling windows.")
          setPending(false)
        }
      }
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [candles, endDay, desc, params, money])

  return (
    <div className="mt-3 min-w-0 rounded-3xl bg-surface-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="typo-heading-01-semibold leading-tight text-balance text-fg-loud">Rolling windows</h2>
        <p className="typo-label-02-regular tabular-nums text-fg-normal">
          History through {day(result?.lastCandleDay ?? endDay)}
        </p>
      </div>
      <p className="mt-1.5 typo-body-03-regular text-fg-normal text-pretty">
        Re-runs the selected strategy and DCA on overlapping weekly-start windows at fixed horizons across the loaded
        history up to the selected end date ({day(endDay)}). Each window uses the same money plan, fees, slippage and
        baseline as the run above.
      </p>
      <Alert role="note" className="mt-3">
        <TriangleAlert aria-hidden size={16} strokeWidth={2} />
        <AlertDescription className="typo-body-03-regular text-fg-normal">
          <p>
            Exploratory sensitivity check: windows overlap and the strategy is ranked on the same history, so this is
            not an out-of-sample proof. Windows need the full horizon after the strategy warmup; earlier starts are
            listed as excluded.
          </p>
        </AlertDescription>
      </Alert>

      {pending ? (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-border-soft bg-surface-soft px-4 py-3 typo-body-03-regular text-fg-normal">
          <Spinner aria-hidden className="size-4" />
          Computing weekly rolling windows…
        </div>
      ) : error ? (
        <p role="status" className="mt-4 typo-body-03-regular text-danger-strong">
          {error}
        </p>
      ) : result ? (
        <div className="mt-4 grid gap-4">
          {result.horizons.map((horizon) => (
            <HorizonBlock
              key={horizon.days}
              horizon={horizon}
              warmup={result.warmup}
              result={result}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
