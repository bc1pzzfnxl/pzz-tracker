"use client"

import * as React from "react"
import { LineSparkline } from "@/components/charts/sparkline"
import { decimateTimeSeries } from "@/components/charts/decimate-time-series"
import { Slider } from "@/components/bench/Slider"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { formatSignedPct } from "@/lib/bench/format"
import { axisPairs, type ParamSpec, type ParamValues, type StrategyDesc } from "@/lib/bench/strategies"
import { cn } from "@/lib/utils"
import { Check, ChevronDown } from "lucide-react"

/** What the strategy step knows about one profile: its copy, its curve over the
 *  shared window, and whether the window is long enough to run it at all. */
export interface ProfileRun {
  desc: StrategyDesc
  /** The parameters this run was built with (a draft while the row is open). */
  values: ParamValues
  curve: number[] | null
  satsAlpha: number | null
  /** Dollar alpha vs the baseline: the honest headline when a run ends in cash,
   *  where satsAlpha can only read −100% however well the exit timed. */
  equityAlpha: number | null
  /** True when the run ends holding no BTC (sold out, or never bought). */
  endsInCash: boolean
  trades: number | null
  /** False when the parameters cannot build a strategy, or the warmup cannot fit
   *  the window: the row then explains itself and its Choose button is dead. */
  available: boolean
  /** Build error (contradictory periods), shown in red. */
  error: string | null
  /** True when the error came from building the strategy with these values. */
  invalidParams?: boolean
  /** Window problem ("Needs 4 years"), shown neutral with the rest of the copy. */
  reason: string | null
}

/** The column template shared by the header row and every closed row, so each
 *  label sits over the values it describes. Below xl the row falls back to a
 *  compact summary (name + alpha) and the panel carries the rest. */
export const STRATEGY_ROW_GRID =
  "xl:grid xl:grid-cols-[minmax(0,1fr)_112px_168px_64px_132px_20px] xl:items-center xl:gap-5"

function unitFor(name: string): string {
  if (name === "baseBuy" || name === "dipBuy" || name === "takeProfit") return "%"
  if (name === "ratio") return "x"
  if (name === "weeks") return "w"
  return ""
}

function paramText(spec: ParamSpec, value: number | string | boolean): string {
  if (typeof value === "boolean") return value ? "On" : "Off"
  if (typeof value === "string") return value
  const rounded = spec.kind === "int" ? Math.round(value) : Math.round(value * 100) / 100
  return `${rounded}${unitFor(spec.name)}`
}

function tradesText(trades: number | null): string {
  if (trades === null) return "—"
  return `${trades} ${trades === 1 ? "trade" : "trades"}`
}

/**
 * One strategy profile as a database-style row (Panelo Collapsible, vendored
 * in @/components/ui/collapsible). Closed, the row is a table line: profile
 * (tag, Current, name, rule), equity sparkline, headline alpha, trades and
 * labelled axis settings. Open, it carries the full equity curve, how it
 * trades, the real parameter controls, and the choice. Expanding is inspecting,
 * not deciding: only Choose commits and hands over to money. Rows are
 * independent — several can be open at once, each keeping its own draft;
 * collapsing keeps the draft, choosing discards it.
 */
export function StrategyRow({
  profile,
  open,
  selected,
  onParam,
  onOpen,
  onClose,
  onChoose,
}: {
  profile: ProfileRun
  open: boolean
  selected: boolean
  onParam: (name: string, value: number | string | boolean) => void
  onOpen: () => void
  onClose: () => void
  onChoose: () => void
}) {
  const { desc, values, curve, satsAlpha, equityAlpha, endsInCash, trades, available, error, reason } = profile
  const itemRef = React.useRef<HTMLDivElement | null>(null)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  // Under 400px the wrapped title/rule need the room the sparkline gives back.
  const [compact, setCompact] = React.useState(false)
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 399px)")
    const sync = () => setCompact(mq.matches)
    sync()
    mq.addEventListener("change", sync)
    return () => mq.removeEventListener("change", sync)
  }, [])
  const sparkHeight = compact ? 96 : 120
  const data = React.useMemo(() => (curve ?? []).map((value) => ({ value })), [curve])
  // A 112px summary sparkline needs the shape, not all 2,920 points.
  const rowData = React.useMemo(() => decimateTimeSeries(data, 100), [data])

  // A run that ends in cash reads −100% in sats however well it timed: headline
  // the dollar alpha there, and say so in the caption.
  const shownAlpha = available && endsInCash ? equityAlpha : satsAlpha
  const alphaText = shownAlpha === null || !Number.isFinite(shownAlpha) ? "—" : formatSignedPct(shownAlpha, 1)
  const alphaNegative = shownAlpha !== null && Number.isFinite(shownAlpha) && shownAlpha < 0
  const alphaCaption = endsInCash && available ? (trades === 0 ? "equity · never bought" : "equity · ended in cash") : "sats alpha vs baseline"

  const collapse = () => {
    onClose()
    requestAnimationFrame(() => triggerRef.current?.focus())
  }

  return (
    <div
      ref={itemRef}
      className="not-last:border-b border-border-soft"
      onKeyDown={(event) => {
        // Escape collapses this row (but a slider drag gets its own Escape first).
        if (open && event.key === "Escape" && !(event.target as HTMLElement).closest('input[type="range"]')) {
          event.stopPropagation()
          collapse()
        }
      }}
    >
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          if (next) onOpen()
          else onClose()
        }}
      >
        <CollapsibleTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-4 py-5 text-left outline-none transition-colors duration-150 hover:bg-surface-soft/60 focus-visible:ring-2 focus-visible:ring-focus xl:gap-5 xl:px-5",
              STRATEGY_ROW_GRID,
            )}
          >
            <span className="min-w-0 flex-1 xl:flex-none">
              <span className={cn("mb-1.5 flex flex-wrap items-center gap-2", !selected && "hidden min-[480px]:flex")}>
                <span className="typo-label-01-semibold hidden shrink-0 items-center rounded-full bg-surface-soft px-2 py-0.5 uppercase tracking-[0.08em] text-fg-soft min-[480px]:inline-flex">
                  {desc.profile.tag}
                </span>
                {selected ? (
                  <span className="typo-label-02-medium inline-flex shrink-0 items-center gap-1 text-positive-strong">
                    <Check aria-hidden size={13} strokeWidth={2.5} />
                    Current
                  </span>
                ) : null}
              </span>
              <span className="typo-heading-01-semibold block leading-tight text-fg-loud xl:typo-heading-02-semibold">{desc.name}</span>
              <span className="typo-description-02-medium mt-1.5 hidden max-w-[52ch] leading-relaxed text-fg-soft md:block">{desc.profile.rule}</span>
            </span>

            <span className="hidden xl:block">
              {rowData.length > 1 ? (
                <LineSparkline
                  data={rowData}
                  dataKey="value"
                  height={44}
                  animate={false}
                  interactive={false}
                  endDot
                  padding={{ top: 2, right: 2, bottom: 2, left: 2 }}
                  color="var(--fg-soft)"
                />
              ) : (
                <span className="typo-label-01-regular leading-5 text-fg-soft">{reason ?? "—"}</span>
              )}
            </span>

            <span className="shrink-0 text-end xl:text-start">
              <span
                className={cn(
                  "typo-heading-01-semibold block leading-tight tabular-nums xl:typo-heading-02-semibold",
                  !available ? "text-fg-disable" : alphaNegative ? "text-danger-strong" : "text-positive-strong",
                )}
              >
                {alphaText}
              </span>
              <span className="typo-label-01-regular mt-1 hidden leading-5 text-fg-soft min-[480px]:block">{alphaCaption}</span>
            </span>

            <span className="hidden xl:block">
              <span className="typo-label-03-semibold block tabular-nums text-fg-loud">
                {trades === null ? "—" : trades}
              </span>
            </span>

            <span className="hidden xl:block">
              {axisPairs(desc, values).map((axis) => (
                <span key={axis.label} className="flex items-baseline gap-1.5 leading-5 whitespace-nowrap">
                  <span className="typo-label-01-regular text-fg-soft">{axis.label}</span>
                  <span className="typo-label-02-medium tabular-nums text-fg-normal">{axis.value}</span>
                </span>
              ))}
            </span>

            <ChevronDown
              aria-hidden
              className={cn("size-4 shrink-0 text-fg-soft transition-transform duration-200 ease-out motion-reduce:transition-none", open && "rotate-180")}
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
          <div className="px-4 pb-8 pt-4 sm:px-5">
            <div className="grid gap-8 md:grid-cols-2">
              <div className="min-w-0">
                {/* Below md the closed row hides the rule; the panel carries it. */}
                <div className="mb-5 md:hidden">
                  <p className="typo-description-02-medium max-w-[60ch] leading-relaxed text-fg-normal">{desc.profile.rule}</p>
                </div>
                <p className="typo-label-02-medium text-fg-soft">Equity over the window · {tradesText(trades)}</p>
                {data.length > 1 ? (
                  <div className="mt-3 rounded-2xl border border-border-sub bg-surface-soft px-3 py-2">
                    <LineSparkline
                      data={data}
                      dataKey="value"
                      height={sparkHeight}
                      animate={false}
                      interactive={false}
                      endDot
                      padding={{ top: 6, right: 6, bottom: 6, left: 6 }}
                      color="var(--fg-loud)"
                    />
                  </div>
                ) : (
                  <div
                    className="mt-3 flex items-center justify-center rounded-2xl border border-border-sub bg-surface-soft px-4 text-center"
                    style={{ height: sparkHeight + 16 }}
                  >
                    <span className="typo-label-02-medium text-fg-normal">{reason ?? "Needs more history"}</span>
                  </div>
                )}
                <p className="typo-label-02-medium mt-6 text-fg-soft">How it trades</p>
                <dl className="mt-3 space-y-2.5">
                  {desc.profile.how.map((row) => (
                    <div key={row.label} className="flex gap-3">
                      <dt className="typo-label-02-semibold w-12 shrink-0 leading-6 text-fg-soft">{row.label}</dt>
                      <dd className="typo-label-02-regular leading-6 text-fg-normal">{row.text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div>
                <p className="typo-label-02-medium text-fg-soft">Parameters</p>
                <div className="mt-4 grid content-start gap-x-5 gap-y-5">
                  {error ? <p className="typo-label-02-medium text-danger-strong">{error}</p> : null}
                  {desc.specs.map((spec) => (
                    <div key={spec.name}>
                      {spec.kind === "int" || spec.kind === "float" ? (
                        <Slider
                          label={spec.display}
                          display={paramText(spec, values[spec.name] ?? spec.default)}
                          min={spec.min ?? 0}
                          max={spec.max ?? 100}
                          step={spec.step ?? 1}
                          value={Number(values[spec.name] ?? spec.default)}
                          onChange={(value) => onParam(spec.name, value)}
                        />
                      ) : spec.kind === "bool" ? (
                        <ParamChoice
                          label={spec.display}
                          value={(values[spec.name] ?? spec.default) === true ? "on" : "off"}
                          options={[
                            { value: "on", label: "On" },
                            { value: "off", label: "Off" },
                          ]}
                          onChange={(value) => onParam(spec.name, value === "on")}
                        />
                      ) : (
                        <ParamChoice
                          label={spec.display}
                          value={String(values[spec.name] ?? spec.default)}
                          options={(spec.options ?? []).map((option) => ({ value: option, label: option }))}
                          onChange={(value) => onParam(spec.name, value)}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!available}
                onClick={onChoose}
                className={cn(
                  "typo-label-02-semibold flex h-11 min-w-44 flex-1 items-center justify-center gap-2 rounded-full outline-none transition-[transform,opacity,background-color] duration-150 ease-out sm:flex-none sm:px-8",
                  "bg-surface-loud text-fg-white active:scale-[0.98] motion-reduce:active:scale-100",
                  "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-white",
                  "disabled:cursor-not-allowed disabled:opacity-45",
                )}
              >
                {selected ? "Keep this profile" : "Choose this profile"}
                <span aria-hidden>→</span>
              </button>
              <p className="typo-label-01-regular text-fg-soft">Fees and slippage included on both sides</p>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}

function ParamChoice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (value: string) => void
}) {
  return (
    <div>
      <span className="typo-label-02-medium text-fg-normal">{label}</span>
      <div className="mt-2">
        <ChartSegmentedControl
          size="text"
          variant="rounded"
          duration={200}
          aria-label={label}
          items={options}
          value={value}
          onValueChange={onChange}
        />
      </div>
    </div>
  )
}
