"use client"

import * as React from "react"
import { formatCount } from "@/lib/locale"
import { formatDate } from "@/lib/chart-format"
import { formatSignedUsd, formatUsd } from "@/lib/bench/format"
import { DUEL_MS, DUEL_RACE_MS, DUEL_SETTLE_MS, easeInOutCubic, easeOutCubic, phaseAt, valueAt } from "@/lib/bench/reveal"
import type { BenchResult } from "@/lib/bench/engine"
import { cn } from "@/lib/utils"

/** Gap inside which the live lead reads "Level" instead of flickering. */
const DEADBAND = 20
/** Head-days a crossing ring stays visible after the front has passed it. */
const RING_DAYS = 60
/** Days of sweep over which a trade dot reaches full size. */
const DOT_DAYS = 18
/** Gap scale of the tug bar: tanh(gap / TUG_SCALE) maps a lead to its swing. */
const TUG_SCALE = 600

export interface DuelOutcome {
  label: string
  tone: "positive" | "danger" | "neutral"
}

interface DuelStageProps {
  result: BenchResult
  /** The chosen profile's display name ("Dual MA Crossover"). */
  strategyName: string
  /** "DCA" or "buy and hold", as the bench copy writes it. */
  baselineName: string
  /** The verdict pill shown once the race settles. */
  outcome: DuelOutcome
  /** The race and its settle reached the end: reveal the ledger under it. */
  onSettled: () => void
  /** Click anywhere, Escape or Skip: jump straight to the settled result. */
  onSkip: () => void
  /** Replay the duel once it has settled. */
  onReplay?: () => void
  /** Replay is unavailable (reduced motion). */
  replayDisabled?: boolean
  /** The run scene is still playing (duel race or ledger hand-off). */
  busy?: boolean
  /** Reduced motion or a cut scene: show the finish frame flat, no race. */
  instant?: boolean
}

const shortDate = (t: number) => formatDate(t, { month: "short", day: "numeric", year: "numeric" })
const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

interface Slice {
  n: number
  strat: number[]
  base: number[]
  times: number[]
  axisMax: number
  yTicks: number[]
  xTickIndices: number[]
  xLabels: string[]
  trades: Array<{ index: number; side: "BUY" | "SELL"; value: number }>
  flips: number[]
}

/** The equity curves in dollars, ready for the duel: no sats, no KPI cards. */
function sliceForDuel(result: BenchResult): Slice {
  const n = result.points.length
  const strat = result.points.map((point) => point.stratEquity)
  const base = result.points.map((point) => point.baseEquity)
  const times = result.points.map((point) => point.t)
  const diff = strat.map((value, i) => value - base[i])
  const { axisMax, ticks: yTicks } = niceAxis(Math.max(...strat, ...base), 3)
  const xTickIndices = [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1]
  const xLabels = xTickIndices.map((i) => formatDate(result.points[i].t, { month: "short", year: "2-digit" }))

  const timeIndex = new Map(result.points.map((point, i) => [point.t, i]))
  const trades: Slice["trades"] = []
  for (const trade of result.trades) {
    const index = timeIndex.get(trade.time)
    if (index === undefined) continue
    trades.push({ index, side: trade.side, value: strat[index] })
  }

  // Lead changes outside the ±$20 band: the moments the duel changes hands.
  const leads = diff.map((d) => (d > DEADBAND ? "strat" : d < -DEADBAND ? "base" : "even"))
  const flips: number[] = []
  let lastSide: "strat" | "base" | null = null
  for (let i = 0; i < n; i++) {
    const side = leads[i]
    if (side === "even") continue
    if (lastSide === null) {
      lastSide = side
      continue
    }
    if (side !== lastSide) {
      flips.push(i)
      lastSide = side
    }
  }
  return { n, strat, base, times, axisMax, yTicks, xTickIndices, xLabels, trades, flips }
}

/** Nice round axis ceiling and ticks from the data peak (0, 2k, 4k, 6k). */
function niceAxis(maxValue: number, divisions = 3): { axisMax: number; ticks: number[] } {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return { axisMax: 1, ticks: [0, 1] }
  const raw = maxValue / divisions
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  const axisMax = Math.ceil(maxValue / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= axisMax + step * 1e-6; v += step) ticks.push(Math.round(v * 100) / 100)
  return { axisMax, ticks }
}

interface Chart {
  width: number
  height: number
  left: number
  right: number
  top: number
  bottom: number
  x: (index: number) => number
  y: (value: number) => number
  line: (values: readonly number[]) => string
}

function makeChart(width: number, height: number, count: number, axisMax: number): Chart {
  const left = 62
  const right = 20
  const top = 32
  const bottom = 36
  const innerW = Math.max(1, width - left - right)
  const innerH = Math.max(1, height - top - bottom)
  const x = (index: number) => left + (count <= 1 ? 0 : (index / (count - 1)) * innerW)
  const y = (value: number) => top + innerH * (1 - value / axisMax)
  const line = (values: readonly number[]) => {
    let d = ""
    for (let i = 0; i < values.length; i++) d += `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(values[i]).toFixed(1)}`
    return d
  }
  return { width, height, left, right, top, bottom, x, y, line }
}

/** Measures an element's content width; 0 until the first layout pass. */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T | null>(null)
  const [width, setWidth] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const w = el.clientWidth
      setWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w))
    }
    read()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

/** rAF clock for the duel; calls `onDone` once when the hold ends. */
function useDuelClock(durationMs: number, onDone: () => void, instant: boolean): number {
  const [t, setT] = React.useState(instant ? durationMs : 0)
  const onDoneRef = React.useRef(onDone)
  React.useEffect(() => {
    onDoneRef.current = onDone
  })
  React.useEffect(() => {
    if (instant) {
      setT(durationMs)
      return
    }
    let raf = 0
    let done = false
    const start = performance.now()
    const tick = (now: number) => {
      const next = Math.min(durationMs, now - start)
      setT(next)
      if (next < durationMs) {
        raf = requestAnimationFrame(tick)
      } else if (!done) {
        done = true
        onDoneRef.current()
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [durationMs, instant])
  return instant ? durationMs : t
}

const leadTone = (lead: "strat" | "base" | "even") =>
  lead === "strat"
    ? "bg-accent-tint text-accent-strong"
    : lead === "base"
      ? "bg-data-tint text-data-strong"
      : "bg-surface-soft text-fg-normal"

const verdictTone = (tone: DuelOutcome["tone"]) =>
  tone === "positive"
    ? "bg-positive-tint text-positive-strong"
    : tone === "danger"
      ? "bg-danger-tint text-danger-strong"
      : "bg-surface-soft text-fg-normal"

/**
 * The run scene's duel: Strategy and the baseline (DCA or buy and hold) race
 * across the equity chart in dollars. Both heads sweep the curves with their
 * running values, the leader badge pops when the lead changes, a ring flashes
 * where the curves cross, trade dots bloom as the front reaches them, and the
 * tug bar under the legend swings with the gap. After the finish settle the
 * verdict pill holds and the duel stays as the results hero: the ledger
 * reveals beneath it and `Replay` reruns the race in place.
 */
export function DuelStage({
  result,
  strategyName,
  baselineName,
  outcome,
  onSettled,
  onSkip,
  onReplay,
  replayDisabled = false,
  busy = false,
  instant = false,
}: DuelStageProps) {
  const t = useDuelClock(DUEL_MS, onSettled, instant)
  const [wrapRef, width] = useWidth<HTMLDivElement>()
  const clipId = React.useId().replace(/:/g, "")
  const data = React.useMemo(() => sliceForDuel(result), [result])
  const { n, strat, base, times, axisMax, yTicks, xTickIndices, xLabels, trades, flips } = data
  const baseLabel = capitalised(baselineName)

  const compact = width > 0 && width < 560
  const height = compact ? 300 : width < 800 ? 340 : 400
  const geo = React.useMemo(() => makeChart(width, height, n, axisMax), [width, height, n, axisMax])
  const stratPath = React.useMemo(() => geo.line(strat), [geo, strat])
  const basePath = React.useMemo(() => geo.line(base), [geo, base])

  const p = easeInOutCubic(phaseAt(t, 0, DUEL_RACE_MS))
  const head = p * (n - 1)
  const hi = Math.min(n - 1, Math.max(0, Math.round(head)))
  const stratNow = valueAt(strat, head)
  const baseNow = valueAt(base, head)
  const gap = stratNow - baseNow
  const lead: "strat" | "base" | "even" = gap > DEADBAND ? "strat" : gap < -DEADBAND ? "base" : "even"
  const atFinish = t >= DUEL_RACE_MS
  const settle = easeOutCubic(phaseAt(t, DUEL_RACE_MS, DUEL_RACE_MS + DUEL_SETTLE_MS))
  const tug = Math.min(0.975, Math.max(0.025, 0.5 + 0.5 * Math.tanh(gap / TUG_SCALE)))

  const clipW = p <= 0 ? 0 : geo.x(head) + 2
  const shownTrades = trades.filter((trade) => trade.index <= head)
  const rings = flips.filter((index) => head >= index && head - index < RING_DAYS)
  const xTicks = width > 0 && compact ? [0, n - 1] : xTickIndices

  const headX = geo.x(head)
  const stratY = geo.y(stratNow)
  const baseY = geo.y(baseNow)
  const leader = lead === "base" ? { x: headX, y: baseY, color: "var(--data)" } : { x: headX, y: stratY, color: "var(--accent)" }

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="typo-label-02-medium inline-flex items-center gap-2 text-fg-normal">
            <span aria-hidden className="size-2.5 rounded-full bg-accent" />
            Strategy
            <span className="typo-label-02-semibold tabular-nums text-fg-loud">{formatUsd(stratNow)}</span>
          </span>
          <span className="typo-label-02-medium inline-flex items-center gap-2 text-fg-normal">
            <span aria-hidden className="size-2.5 rounded-full bg-data" />
            {baseLabel}
            <span className="typo-label-02-semibold tabular-nums text-fg-loud">{formatUsd(baseNow)}</span>
          </span>
        </div>
        {atFinish ? (
          <span
            key="verdict"
            className={cn(
              "bench-pop typo-label-01-semibold inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 leading-snug tabular-nums",
              verdictTone(outcome.tone),
            )}
          >
            {outcome.label}
          </span>
        ) : (
          <span
            key={lead}
            className={cn(
              "bench-pop typo-label-01-semibold inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 leading-snug tabular-nums",
              leadTone(lead),
            )}
          >
            {lead === "even" ? (
              <>
                Level <span className="opacity-80">±{formatUsd(Math.abs(gap))}</span>
              </>
            ) : (
              <>
                {lead === "strat" ? "Strategy" : baseLabel} leads{" "}
                <span className="opacity-80">{formatSignedUsd(gap)}</span>
              </>
            )}
          </span>
        )}
      </div>

      {/* The tug-of-war bar: Strategy's blue on the left, the baseline's amber
          on the right, the boundary and its knob swinging with the live gap. */}
      <div className="relative mt-3 h-4 w-full" aria-hidden>
        <div className="relative flex h-4 w-full overflow-hidden rounded-full bg-surface-soft">
          <div className="h-full bg-accent" style={{ width: `${(tug * 100).toFixed(2)}%` }} />
          <div className="h-full flex-1 bg-data" />
          <span className="absolute left-1/2 top-0 h-full w-[2px] -translate-x-1/2 bg-white/70" />
        </div>
        <span
          className="pointer-events-none absolute top-1/2 h-6 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg-loud shadow-sm"
          style={{ left: `${(tug * 100).toFixed(2)}%` }}
        />
      </div>

      <div className="relative mt-3" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Strategy equity against ${baseLabel} in dollars, racing from left to right`}
            className="block select-none"
          >
            <defs>
              <clipPath id={`${clipId}-reveal`}>
                <rect x={0} y={0} width={clipW} height={height} />
              </clipPath>
            </defs>

            {yTicks.map((tick) => (
              <g key={tick}>
                <line
                  x1={geo.left}
                  x2={width - 12}
                  y1={geo.y(tick)}
                  y2={geo.y(tick)}
                  stroke="var(--border-soft)"
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : "3 4"}
                />
                <text
                  x={geo.left - 10}
                  y={geo.y(tick) + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--chart-label)"
                  className="tabular-nums"
                >
                  {formatUsd(tick)}
                </text>
              </g>
            ))}
            {xTicks.map((idx) => (
              <text
                key={idx}
                x={geo.x(idx)}
                y={height - 12}
                textAnchor={idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}
                fontSize={11}
                fill="var(--chart-label)"
              >
                {xLabels[xTickIndices.indexOf(idx)]}
              </text>
            ))}

            <g clipPath={`url(#${clipId}-reveal)`}>
              <path d={basePath} fill="none" stroke="var(--data)" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
              <path d={stratPath} fill="none" stroke="var(--accent)" strokeWidth={2.75} strokeLinecap="round" strokeLinejoin="round" />
            </g>

            {rings.map((index) => {
              const u = Math.min(1, Math.max(0, (head - index) / RING_DAYS))
              const color = strat[index] - base[index] > 0 ? "var(--accent)" : "var(--data)"
              return (
                <circle
                  key={index}
                  cx={geo.x(index)}
                  cy={geo.y(strat[index])}
                  r={4 + 22 * easeOutCubic(u)}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  opacity={(1 - u) * 0.85}
                />
              )
            })}

            {shownTrades.map((trade) => {
              const pop = easeOutCubic(Math.min(1, Math.max(0, (head - trade.index) / DOT_DAYS)))
              return (
                <circle
                  key={trade.index}
                  cx={geo.x(trade.index)}
                  cy={geo.y(trade.value)}
                  r={1.6 + 2.6 * pop}
                  fill={trade.side === "BUY" ? "var(--positive)" : "var(--danger)"}
                  stroke="var(--chart-background)"
                  strokeWidth={1.5}
                />
              )
            })}

            <circle cx={headX} cy={baseY} r={12} fill="var(--data)" opacity={0.16} />
            <circle cx={headX} cy={baseY} r={4.5} fill="var(--data)" stroke="var(--chart-background)" strokeWidth={2} />
            {!atFinish && lead === "base" && (
              <circle className="bench-ping" cx={headX} cy={baseY} r={8} fill="none" stroke="var(--data)" strokeWidth={2} />
            )}

            <circle cx={headX} cy={stratY} r={12} fill="var(--accent)" opacity={0.16} />
            <circle cx={headX} cy={stratY} r={4.5} fill="var(--accent)" stroke="var(--chart-background)" strokeWidth={2} />
            {!atFinish && lead === "strat" && (
              <circle className="bench-ping" cx={headX} cy={stratY} r={8} fill="none" stroke="var(--accent)" strokeWidth={2} />
            )}

            {atFinish && (
              <circle
                cx={leader.x}
                cy={leader.y}
                r={6 + 16 * settle}
                fill="none"
                stroke={leader.color}
                strokeWidth={2}
                opacity={(1 - settle) * 0.7}
              />
            )}
          </svg>
        )}
      </div>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="typo-label-01-medium tabular-nums text-fg-normal">
          {atFinish
            ? `Final · ${shortDate(times[n - 1])}`
            : `Day ${formatCount(hi + 1)} of ${formatCount(n)} · ${shortDate(times[hi])}`}
        </p>
        <div className="flex items-center gap-4">
          <p className="typo-label-01-regular text-fg-normal">Curves in dollars · {strategyName}</p>
          {atFinish ? (
            onReplay ? (
              <button
                type="button"
                onClick={onReplay}
                disabled={busy || replayDisabled}
                aria-label="Replay the duel"
                className={cn(
                  "typo-label-02-medium rounded-sm px-1 py-0.5 underline underline-offset-4 outline-none transition-[color,opacity] duration-150 focus-visible:ring-2 focus-visible:ring-focus",
                  busy || replayDisabled
                    ? "cursor-default text-fg-normal opacity-40"
                    : "text-fg-normal pointer-fine:hover:text-fg-loud",
                )}
              >
                Replay
              </button>
            ) : null
          ) : (
            <button
              type="button"
              onClick={onSkip}
              className="typo-label-02-medium rounded-sm px-1 py-0.5 text-fg-normal underline underline-offset-4 outline-none transition-colors duration-150 pointer-fine:hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
            >
              Skip
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
