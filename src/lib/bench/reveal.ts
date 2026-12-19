// Run scene: pressing Run plays the equity duel on the chart, then hands the
// pane over to the detailed results in a short cascade. All timings and the
// easing math live here so the page, the duel stage and the tests share one clock.

/** The duel race sweep across both curves, in ms. */
export const DUEL_RACE_MS = 3600

/** Finish settle after the sweep (final ring and verdict pill), in ms. */
export const DUEL_SETTLE_MS = 520

/** Hold on the settled verdict pill after the settle, before the hand-off, in ms. */
export const DUEL_HOLD_MS = 280

/** Total duel intro length: the results hand-off starts here. */
export const DUEL_MS = DUEL_RACE_MS + DUEL_SETTLE_MS + DUEL_HOLD_MS

/** Per-chart reveal for the cascade plots (gap and waterfall), in ms. */
export const RUN_CHART_MS = 600

/** Ordered results steps after the hand-off, as step indices. */
export const RUN_STEP = {
  verdict: 1,
  table: 2,
  gap: 3,
  waterfall: 4,
  done: 5,
} as const

/** When each step starts, in ms after the hand-off: verdict, metrics table,
 *  gap chart, waterfall chart, settled (last chart drawn at 560 + 600). */
export const RUN_STEP_AT_MS = [0, 0, 400, 480, 560, 1200] as const

/** One beat of the results landing: start after the hand-off, duration and
 *  upward travel, in ms / px. */
export interface LandingBeat {
  at: number
  ms: number
  y: number
}

/** Landing beat of the curves card as the ledger appears under the kept duel.
 *  The pill, counters and timeline belong to the duel itself now, so the
 *  ledger's own blocks rise in their RUN_STEP slots below this one. */
export const RUN_LAND = {
  curves: { at: 0, ms: 240, y: 10 },
} as const satisfies Record<string, LandingBeat>

/** Delay from one step to the next, in ms; 0 at or past the last step. */
export function runStepDelay(step: number): number {
  const at = RUN_STEP_AT_MS[step]
  const next = RUN_STEP_AT_MS[step + 1]
  if (at === undefined || next === undefined) return 0
  return next - at
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export const easeOutCubic = (p: number) => 1 - Math.pow(1 - clamp01(p), 3)

export const easeInOutCubic = (p: number) => {
  const t = clamp01(p)
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** Local 0..1 progress of time `t` inside [start, end]. */
export const phaseAt = (t: number, start: number, end: number) => clamp01((t - start) / (end - start))

/** Interpolated series value at a fractional index. */
export function valueAt(values: readonly number[], head: number): number {
  const last = values.length - 1
  const h = Math.min(last, Math.max(0, head))
  const i = Math.floor(h)
  const f = h - i
  const a = values[i] ?? 0
  const b = values[Math.min(last, i + 1)] ?? a
  return lerp(a, b, f)
}
