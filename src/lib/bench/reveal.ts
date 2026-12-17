// Run scene: pressing Run plays a simulation race on the equity curves, then
// lets the verdict and the deep stats land in a short cascade. All timings live
// here so the page and its tests read one schedule.

/** The curve race, in ms. The equity clip reveal and the frame tween share it. */
export const RUN_RACE_MS = 2000

/** Per-chart reveal for the cascade plots, in ms. */
export const RUN_CHART_MS = 600

/** Easing of the race: the chart clip reveal and the frame tween follow it. */
export const RUN_EASE: [number, number, number, number] = [0.85, 0, 0.15, 1]

/** Ordered steps of the scene, as step indices. */
export const RUN_STEP = {
  race: 0,
  verdict: 1,
  table: 2,
  gap: 3,
  waterfall: 4,
  done: 5,
} as const

/** When each step starts, in ms from the Run click: race, verdict, metrics
 *  table, gap chart, waterfall chart, settled (last chart drawn at 2220 + 600). */
export const RUN_STEP_AT_MS = [0, RUN_RACE_MS, 2080, 2150, 2220, 2900] as const

/** Delay from one step to the next, in ms; 0 at or past the last step. */
export function runStepDelay(step: number): number {
  const at = RUN_STEP_AT_MS[step]
  const next = RUN_STEP_AT_MS[step + 1]
  if (at === undefined || next === undefined) return 0
  return next - at
}

/** Frame index reached at tween progress in [0, 1]. */
export function frameAtProgress(progress: number, maxFrame: number): number {
  const p = Math.min(1, Math.max(0, progress))
  return Math.round(p * maxFrame)
}
