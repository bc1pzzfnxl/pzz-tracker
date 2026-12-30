// The bench run policy: one home for the effective start index, profile
// classification, the selected run, the default runs shared by the sidebar and
// the envelope band, and the parameter grid. No React here so it can be tested
// directly and the UI cannot restate any of these rules.

import { runBench, weeklyDeposits, type BenchConfig, type BenchPoint, type BenchResult, type Ohlc } from "./engine"
import type { MoneyPlan } from "./money"
import { STRATEGIES, defaultParams, type ParamSpec, type ParamValues, type Strategy, type StrategyDesc } from "./strategies"
import { fitsWindow, windowBounds, windowStartIndex, type DateRange, type WindowBounds } from "./windows"

/** What a profile row knows about one run: its copy, its curve over the
 *  shared window, and whether the window is long enough to run it at all.
 *  Kept compatible with the old StrategyRow shape while that component is
 *  still around. */
export interface ProfileRun {
  desc: StrategyDesc
  /** The parameters this run was built with. */
  values: ParamValues
  curve: number[] | null
  satsAlpha: number | null
  /** Dollar alpha vs the baseline: the honest headline when a run ends in cash,
   *  where satsAlpha can only read −100% however well the exit timed. */
  equityAlpha: number | null
  /** True when the run ends holding no BTC (sold out, or never bought). */
  endsInCash: boolean
  trades: number | null
  /** Timestamp of the first simulated candle, or null when the run is unavailable. */
  startTime: number | null
  /** False when the parameters cannot build a strategy, or the warmup cannot fit
   *  the window: the row then explains itself and its Choose button is dead. */
  available: boolean
  /** Build or run error (contradictory periods, bad data), shown in red. */
  error: string | null
  /** True when the error came from building the strategy with these values. */
  invalidParams?: boolean
  /** Window problem ("Needs more history" or an invalid range), shown neutral. */
  reason: string | null
}

/** The money half of a run; the start index is derived per strategy. */
export type MoneyConfig = Omit<BenchConfig, "startIndex">

/** Everything a run needs besides the strategy and its parameters. */
export interface RunInputs {
  candles: Ohlc[]
  range: DateRange
  money: MoneyConfig
}

/** The selected date range resolved against the loaded candles: bounds are
 *  inclusive indices in the full series, while `candles` is sliced through the
 *  selected end date so runs never simulate past it. */
export interface ResolvedWindow {
  bounds: WindowBounds
  candles: Ohlc[]
}

/** Resolve the UI date range to candle indices and truncate the series at the
 *  end date (pre-start candles stay for indicator warmup). */
export function resolveWindow(candles: Ohlc[], range: DateRange): ResolvedWindow | null {
  const bounds = windowBounds(candles, range)
  return bounds ? { bounds, candles: candles.slice(0, bounds.end + 1) } : null
}

/** The absolute candle index where a strategy may start: never before the
 *  selected date range opens and never before its own indicator warmup. */
export function startIndexFor(candles: readonly Ohlc[], range: DateRange, warmup: number): number {
  const bounds = windowBounds(candles, range)
  return bounds ? windowStartIndex(bounds, warmup) : 0
}

/** Ending in cash is a property of the final point, not of a scrubbed frame:
 *  the strategy held no BTC when the simulation ended. */
export function resultEndsInCash(result: { points: readonly BenchPoint[] }): boolean {
  return (result.points.at(-1)?.stratSats ?? 0) === 0
}

function configFor(window: ResolvedWindow, inputs: RunInputs, warmup: number): BenchConfig {
  return {
    ...inputs.money,
    startIndex: windowStartIndex(window.bounds, warmup),
  }
}

/** A profile run together with the raw engine result, so other views (the
 *  sidebar, the envelope band) reuse the exact same run instead of re-running. */
export interface ProfileOutcome {
  profile: ProfileRun
  result: BenchResult | null
}

/** Sidebar row built from an engine result. */
export function profileFromResult(desc: StrategyDesc, values: ParamValues, result: BenchResult): ProfileRun {
  return {
    desc,
    values,
    curve: result.points.map((point) => point.stratEquity),
    satsAlpha: result.stats.satsAlpha,
    equityAlpha: result.stats.equityAlpha,
    endsInCash: resultEndsInCash(result),
    trades: result.stats.trades,
    startTime: result.points[0]?.t ?? null,
    available: true,
    error: null,
    reason: null,
  }
}

function unavailableProfile(
  desc: StrategyDesc,
  values: ParamValues,
  fields: { error?: string | null; reason?: string | null; invalidParams?: boolean },
): ProfileRun {
  return {
    desc,
    values,
    curve: null,
    satsAlpha: null,
    equityAlpha: null,
    endsInCash: false,
    trades: null,
    startTime: null,
    available: false,
    error: fields.error ?? null,
    ...(fields.invalidParams ? { invalidParams: true } : {}),
    reason: fields.reason ?? null,
  }
}

/** Build and run one profile on its own honest window. A build error, a warmup
 *  that cannot fit the window, and an engine error each keep their own
 *  explanation and flags instead of pretending to run. */
export function classifyProfile(inputs: RunInputs, desc: StrategyDesc, values: ParamValues): ProfileOutcome {
  let strategy: Strategy
  try {
    strategy = desc.build(values)
  } catch (error) {
    return {
      profile: unavailableProfile(desc, values, {
        error: error instanceof Error ? error.message : "These parameters do not build a valid strategy.",
        invalidParams: true,
      }),
      result: null,
    }
  }
  const window = resolveWindow(inputs.candles, inputs.range)
  if (!window) {
    return {
      profile: unavailableProfile(desc, values, { reason: "Choose a valid date range" }),
      result: null,
    }
  }
  if (!fitsWindow(window.bounds, strategy.warmup)) {
    return {
      profile: unavailableProfile(desc, values, { reason: "Needs more history" }),
      result: null,
    }
  }
  try {
    const result = runBench(window.candles, configFor(window, inputs, strategy.warmup), strategy)
    return { profile: profileFromResult(desc, values, result), result }
  } catch (error) {
    return {
      profile: unavailableProfile(desc, values, {
        error: error instanceof Error ? error.message : "Couldn't run this profile on this date range.",
      }),
      result: null,
    }
  }
}

/** The other profiles at their defaults, computed once per money/window change
 *  and reused by both the sidebar and the envelope band. */
export function defaultProfileRuns(inputs: RunInputs): ProfileOutcome[] {
  if (inputs.candles.length === 0) return []
  return STRATEGIES.map((desc) => classifyProfile(inputs, desc, defaultParams(desc)))
}

export type SelectedResult =
  | { ok: true; value: BenchResult }
  | { ok: false; error: string }

export interface Selection {
  /** Engine outcome for the results pane, or null when there is nothing to run. */
  result: SelectedResult | null
  /** Sidebar row for the selected profile, built from the same run. */
  profile: ProfileRun | null
}

/** Run the selected profile once with its own parameters; the results pane and
 *  its sidebar row both read this outcome. */
export function runSelection(
  inputs: RunInputs,
  desc: StrategyDesc,
  values: ParamValues,
  strategy: Strategy | undefined,
): Selection {
  if (inputs.candles.length === 0) return { result: null, profile: null }
  let built = strategy
  if (!built) {
    try {
      built = desc.build(values)
    } catch (error) {
      return {
        result: null,
        profile: unavailableProfile(desc, values, {
          error: error instanceof Error ? error.message : "These parameters do not build a valid strategy.",
          invalidParams: true,
        }),
      }
    }
  }
  const window = resolveWindow(inputs.candles, inputs.range)
  if (!window) {
    return {
      result: { ok: false, error: "Choose a date range within the loaded history." },
      profile: unavailableProfile(desc, values, { reason: "Choose a valid date range" }),
    }
  }
  if (!fitsWindow(window.bounds, built.warmup)) {
    // The results pane keeps the engine's own shortfall message while the
    // sidebar row classifies the same outcome as a window need.
    let message: string | null = null
    try {
      runBench(window.candles, configFor(window, inputs, built.warmup), built)
    } catch (error) {
      message = error instanceof Error ? error.message : null
    }
    return {
      result: { ok: false, error: message ?? "Couldn't run the backtest on this date range." },
      profile: unavailableProfile(desc, values, { reason: "Needs more history" }),
    }
  }
  try {
    const value = runBench(window.candles, configFor(window, inputs, built.warmup), built)
    return { result: { ok: true, value }, profile: profileFromResult(desc, values, value) }
  } catch (error) {
    const message = error instanceof Error ? error.message : null
    return {
      result: { ok: false, error: message ?? "Couldn't run the backtest on this date range." },
      profile: unavailableProfile(desc, values, {
        error: message ?? "Couldn't run this profile on this date range.",
      }),
    }
  }
}

/** Sidebar rows: the chosen profile reflects the live parameters and result,
 *  while the other three keep their default runs. */
export function sidebarProfiles(
  selection: Selection,
  selectedId: string,
  defaults: readonly ProfileOutcome[],
): ProfileRun[] {
  const selected = selection.profile
  if (!selected) return []
  return STRATEGIES.map((s) => {
    if (s.id === selectedId) return selected
    const match = defaults.find((outcome) => outcome.profile.desc.id === s.id)
    if (!match) throw new Error(`Missing default run for ${s.id}`)
    return match.profile
  })
}

export interface FieldRun {
  id: string
  points: BenchPoint[]
}

/** One other strategy's points aligned to the selected run's dates. A day
 *  before that run starts stays absent rather than borrowing a neighbour or 0. */
export type AlignedRun = Array<BenchPoint | undefined>

export interface Field {
  /** Selected run first, then the other default runs that succeeded. */
  runs: FieldRun[]
  /** Other runs aligned by timestamp to the selected run's points. */
  peloton: AlignedRun[]
}

/** Align another run's points to the selected run's dates by timestamp (`t`).
 *  A missing point stays undefined so the band skips that day. */
export function alignPoints(selected: readonly BenchPoint[], other: readonly BenchPoint[]): AlignedRun {
  const byTime = new Map<number, BenchPoint>()
  for (const point of other) byTime.set(point.t, point)
  return selected.map((point) => byTime.get(point.t))
}

/** The envelope band's runs: the selected run plus the other strategies from
 *  the SAME default runs the sidebar reads, aligned to the selected run's dates
 *  so a profile whose own warmup pushed its start later leaves honest gaps. */
export function buildField(
  selectedId: string,
  selected: BenchResult,
  defaults: readonly ProfileOutcome[],
): Field | null {
  const runs: FieldRun[] = [{ id: selectedId, points: selected.points }]
  for (const outcome of defaults) {
    const id = outcome.profile.desc.id
    if (id === selectedId || !outcome.result) continue
    runs.push({ id, points: outcome.result.points })
  }
  if (runs.length < 2) return null
  const peloton = runs.slice(1).map((run) => alignPoints(selected.points, run.points))
  return { runs, peloton }
}

/** Six axis values around the current setting, clamped to the spec bounds.
 *  Spanning the full registry range produced a grid where a third of the cells
 *  were impossible (fast ≥ slow) and the rest useless (EMA 300 over 4 years). */
export function axisValues(spec: ParamSpec, current = 0, count = 6): number[] {
  const min = spec.min ?? 0
  const max = spec.max ?? 1
  const isInt = spec.kind === "int"
  const base = current > 0 ? current : Number(spec.default) || min
  let lo = Math.max(min, base * 0.45)
  let hi = Math.min(max, base * 1.85)
  if (hi <= lo) {
    lo = min
    hi = max
  }
  const round = (v: number) => {
    const stepped = spec.step && spec.step >= 1 ? Math.round(v / spec.step) * spec.step : Math.round(v * 100) / 100
    return isInt ? Math.round(stepped) : stepped
  }
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    const v = round(lo + ((hi - lo) * i) / (count - 1))
    if (!out.includes(v)) out.push(v)
  }
  return out
}

export interface GridAxes {
  xs: number[]
  ys: number[]
  axName: string
  ayName: string
  axDisplay: string
  ayDisplay: string
}

/** The grid's axes and display labels for the chosen profile's current values. */
export function gridAxes(desc: StrategyDesc, params: ParamValues): GridAxes | null {
  const [axName, ayName] = desc.axes
  const axSpec = desc.specs.find((s) => s.name === axName)
  const aySpec = desc.specs.find((s) => s.name === ayName)
  if (!axSpec || !aySpec) return null
  return {
    xs: axisValues(axSpec, Number(params[axName] ?? axSpec.default)),
    ys: axisValues(aySpec, Number(params[ayName] ?? aySpec.default)),
    axName,
    ayName,
    axDisplay: axSpec.display,
    ayDisplay: aySpec.display,
  }
}

/** The 36-cell parameter grid: each cell re-runs the whole backtest on the
 *  selected window, with its own warmup floor so no cell starts before its
 *  indicators are valid. Invalid combinations become NaN, not a plausible 0. */
export function evaluateGrid(
  inputs: RunInputs,
  desc: StrategyDesc,
  params: ParamValues,
  metric: "sats" | "equity",
): number[][] {
  if (inputs.candles.length === 0) return []
  const axes = gridAxes(desc, params)
  if (!axes) return []
  const window = resolveWindow(inputs.candles, inputs.range)
  if (!window) return []
  return axes.ys.map((yv) =>
    axes.xs.map((xv) => {
      try {
        const strategy = desc.build({ ...params, [axes.axName]: xv, [axes.ayName]: yv })
        const ran = runBench(window.candles, configFor(window, inputs, strategy.warmup), strategy)
        return metric === "sats" ? ran.stats.satsAlpha : ran.stats.equityAlpha
      } catch {
        return NaN
      }
    }),
  )
}

export interface Contribution {
  deposits: number
  total: number
  initial: number
}

/** What the plan really puts in over the simulated window, from the same weekly
 *  boundaries the engine injects on — so the promise and the run agree. */
export function contributionFor(
  candles: Ohlc[],
  startIndex: number,
  plan: Pick<MoneyPlan, "initialCapital" | "weeklyDCA">,
): Contribution | null {
  if (candles.length === 0) return null
  const weekly = weeklyDeposits(candles, startIndex, plan.weeklyDCA)
  return { ...weekly, initial: plan.initialCapital, total: plan.initialCapital + weekly.total }
}
