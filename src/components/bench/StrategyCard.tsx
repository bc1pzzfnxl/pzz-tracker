"use client"

import * as React from "react"
import { LineSparkline } from "@/components/charts/sparkline"
import { ChartCard } from "@/components/ui/chart-card"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { formatSignedPct } from "@/lib/bench/format"
import { axisSummary, type ParamSpec, type ParamValues, type StrategyDesc } from "@/lib/bench/strategies"
import { cn } from "@/lib/utils"
import { brandPalette, GlimmScope, type GlimmScopeHandle } from "glimm/react"
import FlipCard from "./flip-card"
import { Slider } from "./Slider"

/** What the strategy step knows about one profile: its copy, its curve over the
 *  shared window, and whether the window is long enough to run it at all. */
export interface ProfileRun {
  desc: StrategyDesc
  /** The parameters this run was built with (a draft while the card is open). */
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
   *  the window: the card then explains itself and its Choose button is dead. */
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
 * One strategy profile as a flip card (ReactBits FlipCard, vendored in
 * ./flip-card). The front is the profile — tag, rule, its own equity, sats
 * alpha, trade count — on the kit's ChartCard surface with a cobalt→cream
 * gradient edge: the holographic cue lives on the border and in the front-only
 * tilt/glare springs, never behind the text. The back is how it trades, with
 * the parameters that make it trade differently, and the choice itself.
 * Flipping is inspecting, not deciding: only Choose commits and hands over to
 * money. The hidden face is inert inside FlipCard, so keyboard focus can only
 * land on the face that is showing.
 */
export function StrategyCard({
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
  const itemRef = React.useRef<HTMLLIElement | null>(null)
  const closeRef = React.useRef<HTMLButtonElement | null>(null)
  // The glimm sweep is scoped to this card alone: the band crosses the card as
  // its back lands, and nothing outside the card moves.
  const scopeRef = React.useRef<GlimmScopeHandle | null>(null)
  const flipPalette = React.useMemo(() => brandPalette(["#3157D5", "#A3C2FF", "#FFF4D6"]) ?? "ember", [])
  // Under 400px the wrapped title/rule need the room the sparkline gives back,
  // or the footer clips at the card's fixed height (measured at 320px).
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

  // Opening moves focus into the face that just arrived, so a keyboard user is
  // not left on a card front they can no longer see.
  React.useEffect(() => {
    if (open) closeRef.current?.focus()
  }, [open])

  const close = () => {
    onClose()
    requestAnimationFrame(() => {
      itemRef.current?.querySelector<HTMLElement>('[role="button"]')?.focus()
    })
  }

  const front = (
    <ChartCard
      className="h-full border border-transparent"
      style={{
        // Gradient edge only: the first layer paints the solid surface inside the
        // padding box, the brand ramp shows through the transparent border.
        backgroundImage:
          "linear-gradient(var(--surface-white), var(--surface-white)), linear-gradient(135deg, rgba(49,87,213,0.55), rgba(163,194,255,0.35) 45%, rgba(255,244,214,0.55))",
        backgroundOrigin: "border-box",
        backgroundClip: "padding-box, border-box",
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="typo-label-02-semibold uppercase tracking-[0.14em] text-fg-soft">{desc.profile.tag}</span>
        <span className="typo-label-02-medium tabular-nums text-fg-soft">
          {trades === null ? "—" : `${trades} ${trades === 1 ? "trade" : "trades"}`}
        </span>
      </div>

      <div>
        <h3 className="typo-heading-03-semibold text-fg-loud">{desc.name}</h3>
        <p className="typo-description-02-medium mt-1 text-fg-normal">{desc.profile.rule}</p>
      </div>

      <div>
        <p className="typo-label-02-medium text-fg-soft">Equity over the window</p>
        {data.length > 1 ? (
          <div className="mt-2 rounded-2xl border border-border-sub bg-surface-soft px-3 py-2">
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
            className="mt-2 flex items-center justify-center rounded-2xl border border-border-sub bg-surface-soft px-4 text-center"
            style={{ height: sparkHeight + 16 }}
          >
            <span className="typo-label-02-medium text-data-strong">{reason ?? "Needs more history"}</span>
          </div>
        )}
      </div>

      <div className="mt-auto grid grid-cols-[1fr_auto] items-start gap-3 border-t border-border-sub pt-4">
        <div className="min-w-0">
          <p className={cn("typo-heading-03-semibold tabular-nums", alphaNegative ? "text-danger-strong" : "text-positive-strong")}>
            {alphaText}
          </p>
          <p className="typo-label-01-regular text-fg-soft">{alphaCaption}</p>
        </div>
        <div className="text-end">
          <p className="typo-heading-03-semibold tabular-nums text-fg-loud">{axisSummary(desc, values)}</p>
          <p className={available ? "typo-label-02-medium text-fg-normal" : "typo-label-01-regular text-fg-soft"}>
            {available ? "Tune →" : (reason ?? error)}
          </p>
        </div>
      </div>
    </ChartCard>
  )

  const back = (
    <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-border-sub bg-surface-white">
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <span className="typo-label-02-semibold uppercase tracking-[0.14em] text-fg-soft">{desc.profile.tag}</span>
          <h3 className="typo-heading-03-semibold text-fg-loud">{desc.name}</h3>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            close()
          }}
          aria-label={`Close ${desc.name}`}
          className="typo-label-02-medium flex size-11 shrink-0 items-center justify-center rounded-full text-fg-soft outline-none transition-colors duration-150 hover:bg-surface-soft hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
        >
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4 4 L12 12 M12 4 L4 12" />
          </svg>
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto overscroll-contain px-5 pb-3" data-no-flip>
        <dl className="mt-3 space-y-1.5">
          {desc.profile.how.map((row) => (
            <div key={row.label} className="flex gap-3">
              <dt className="typo-label-02-semibold w-12 shrink-0 text-fg-soft">{row.label}</dt>
              <dd className="typo-label-02-regular text-fg-normal">{row.text}</dd>
            </div>
          ))}
        </dl>

        {error ? <p className="typo-label-02-medium mt-3 text-danger-strong">{error}</p> : null}
        {!error && reason ? <p className="typo-label-02-medium mt-3 text-data-strong">{reason}</p> : null}

        <div className="mt-4 grid gap-x-5 gap-y-3">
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
        {/* Hidden-content cue: the scroll region fades into the pinned footer. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-b from-transparent to-surface-white" />
      </div>

      <div className="px-5 pb-5">
        <button
          type="button"
          disabled={!available}
          onClick={(event) => {
            event.stopPropagation()
            onChoose()
          }}
          className={cn(
            "typo-label-02-semibold flex h-11 w-full items-center justify-center gap-2 rounded-full outline-none transition-[transform,opacity,background-color] duration-150 ease-out",
            "bg-surface-loud text-fg-white active:scale-[0.98] motion-reduce:active:scale-100",
            "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-white",
            "disabled:cursor-not-allowed disabled:opacity-45",
          )}
        >
          {selected ? "Keep this profile" : "Choose this profile"}
          <span aria-hidden>→</span>
        </button>
        <p className="typo-label-01-regular mt-2 text-center text-fg-soft">Fees and slippage included on both sides</p>
      </div>
    </div>
  )

  return (
    <li
      ref={itemRef}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation()
          close()
        }
      }}
    >
      {/* The scope canvas is square; the card is not — clip its corners to the card radius. */}
      <div className="[&_canvas]:rounded-[24px]">
      <GlimmScope ref={scopeRef} origin={[0.5, 0.5]} direction="origin" sweepMs={450} palette={flipPalette} pageEffect={false}>
      <FlipCard
        front={front}
        back={back}
        flipped={open}
        onFlipChange={(flipped) => {
          if (!flipped) {
            onClose()
            return
          }
          const scope = scopeRef.current
          if (!scope) onOpen()
          else scope.play({ change: onOpen })
        }}
        width="100%"
        height={440}
        radius={24}
        background="transparent"
        tilt
        tiltMax={6}
        glare
        glareOpacity={0.12}
        draggable={false}
        hoverScale={1.01}
        shadow
        shadowOpacity={0.16}
        stiffness={180}
        damping={26}
        ariaLabel={`${desc.name}: inspect and tune`}
        className="focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
      />
      </GlimmScope>
      </div>
    </li>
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
