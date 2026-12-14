"use client"

import * as React from "react"
import { LineSparkline } from "@/components/charts/sparkline"
import { Slider } from "@/components/bench/Slider"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { formatSignedPct } from "@/lib/bench/format"
import { axisSummary, type ParamSpec, type ParamValues, type StrategyDesc } from "@/lib/bench/strategies"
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
  /** Window problem ("Needs 4 years"), shown in amber. */
  reason: string | null
}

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

/**
 * One strategy profile as a database-style row (Panelo Collapsible, vendored
 * in @/components/ui/collapsible). Closed, the row is the summary: name, tag,
 * rule, headline alpha, trades and axis settings. Open, it carries the equity
 * sparkline, how it trades, the real parameter controls, and the choice.
 * Expanding is inspecting, not deciding: only Choose commits and hands over
 * to money. Rows are independent — several can be open at once, each keeping
 * its own draft; collapsing keeps the draft, choosing discards it.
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
            className="flex w-full items-center gap-3 rounded-xl px-4 py-4 text-left outline-none transition-colors duration-150 hover:bg-surface-soft/60 focus-visible:ring-2 focus-visible:ring-focus"
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="typo-heading-01-semibold min-w-0 flex-1 truncate text-fg-loud">{desc.name}</span>
                  {/* The tag yields to the name on narrow screens — the name is the identifier. */}
                  <span className="typo-label-02-medium hidden shrink-0 items-center rounded-full bg-surface-soft px-2 py-0.5 uppercase tracking-[0.08em] text-fg-soft min-[480px]:inline-flex">
                    {desc.profile.tag}
                  </span>
                  {selected ? (
                    <span className="flex shrink-0 items-center gap-1 text-positive-strong">
                      <Check aria-hidden size={14} strokeWidth={2.25} />
                      <span className="sr-only">current profile</span>
                    </span>
                  ) : null}
                </span>
                <span className="typo-label-01-regular mt-1 hidden leading-5 text-fg-soft md:block">{desc.profile.rule}</span>
              </span>
              <span className="shrink-0 text-end">
                <span className={cn("typo-heading-01-semibold block tabular-nums", !available ? "text-fg-disable" : alphaNegative ? "text-danger-strong" : "text-positive-strong")}>{alphaText}</span>
                <span className="typo-label-01-regular mt-0.5 hidden leading-5 text-fg-soft min-[480px]:block">{alphaCaption}</span>
              </span>
              <span className="hidden shrink-0 text-end tabular-nums text-fg-soft sm:block">
                <span className="typo-label-01-regular block leading-5">
                  {trades === null ? "—" : `${trades} ${trades === 1 ? "trade" : "trades"}`}
                </span>
                <span className="typo-label-01-medium block leading-5 text-fg-normal">{axisSummary(desc, values)}</span>
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className={cn("size-4 shrink-0 text-fg-soft transition-transform duration-200 ease-out motion-reduce:transition-none", open && "rotate-180")}
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0">
          <div className="px-4 pb-6 pt-2">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="min-w-0">
                {/* On narrow screens the closed row truncates the name; the panel restates it in full. */}
                <h3 className="typo-heading-01-semibold mb-3 text-fg-loud min-[480px]:hidden">{desc.name}</h3>
                <p className="typo-description-02-medium leading-relaxed text-fg-normal">{desc.profile.rule}</p>
                <p className="typo-label-02-medium mt-6 text-fg-soft">Equity over the window</p>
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
                    <span className="typo-label-02-medium text-data-strong">{reason ?? "Needs more history"}</span>
                  </div>
                )}
                <dl className="mt-6 space-y-2">
                  {desc.profile.how.map((row) => (
                    <div key={row.label} className="flex gap-3">
                      <dt className="typo-label-02-semibold w-12 shrink-0 text-fg-soft">{row.label}</dt>
                      <dd className="typo-label-02-regular leading-5 text-fg-normal">{row.text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="grid content-start gap-x-5 gap-y-4">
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
            <div className="mt-6 flex flex-wrap items-center gap-3">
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
