"use client"

import * as React from "react"
import { ArrowRight, Check, MousePointerClick, TriangleAlert, TrendingDown, TrendingUp, Wallet } from "lucide-react"
import { Band } from "@/components/charts/band"
import { Bar } from "@/components/charts/bar"
import { BarChart } from "@/components/charts/bar-chart"
import { BarTick, BarWhisker } from "@/components/charts/bar-whisker"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { boxPlotData, type BoxPlotRow } from "@/components/charts/box-plot"
import { Grid } from "@/components/charts/grid"
import { Line } from "@/components/charts/line"
import { LineChart } from "@/components/charts/line-chart"
import { ProfitLossLine, profitLossColor } from "@/components/charts/profit-loss-line"
import { Scatter } from "@/components/charts/scatter"
import { ChartTooltip } from "@/components/charts/tooltip"
import { waterfallData } from "@/components/charts/waterfall"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import { cachedBenchCandles, loadBenchCandles } from "@/lib/bench/cache"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { Loading } from "@/components/ui/loading"
import { useIsomorphicLayoutEffect, useReducedMotion } from "@/hooks/use-chart-motion"
import { BenchSample } from "./BenchSample"
import { splitOutcome } from "@/lib/bench/decompose"
import {
  runBench,
  weeklyDeposits,
  type BenchPoint,
  type BenchResult,
  type BenchTrade,
  type Ohlc,
} from "@/lib/bench/engine"
import {
  buildStrategy,
  defaultParams,
  describeStrategy,
  STRATEGIES,
  StrategyBuildError,
  type ParamSpec,
  type ParamValues,
  type Strategy,
  type StrategyDesc,
} from "@/lib/bench/strategies"
import { isNoisyPlan, moneyPlan, type ContributionMode } from "@/lib/bench/money"
import { defaultWindow, fitsWindow, minWindowYears, windowOptions, windowStartIndex } from "@/lib/bench/windows"
import { formatCompactSats, formatMdd, formatSats, formatSignedPct, formatSignedUsd, formatUsd } from "@/lib/bench/format"
import { APP_LOCALE, formatCount, plural } from "@/lib/locale"
import { Slider } from "./Slider"
import { cn } from "@/lib/utils"

type Status = "loading" | "ready" | "error"
type Pane = "empty" | "money" | "results"

/** One strategy's equity over the window, keyed by its id. */
type FieldRun = { id: string; points: BenchPoint[] }

/** What the bench knows about one profile: its copy, its curve over the shared
 *  window, and whether the window is long enough to run it at all. */
interface ProfileRun {
  desc: StrategyDesc
  /** The parameters this run was built with (a draft while editing). */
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
   *  the window: the profile then explains itself and cannot be run. */
  available: boolean
  /** Build error (contradictory periods), shown in red. */
  error: string | null
  /** True when the error came from building the strategy with these values. */
  invalidParams?: boolean
  /** Window problem ("Needs 4 years"), shown neutral with the rest of the copy. */
  reason: string | null
}

const shortDay = (t: number) =>
  new Date(t).toLocaleDateString(APP_LOCALE, { month: "short", day: "numeric", year: "numeric" })

const usd = formatUsd
const sats = formatSats

/** Six axis values around the current setting, clamped to the spec bounds.
 *  Spanning the full registry range produced a grid where a third of the cells
 *  were impossible (fast ≥ slow) and the rest useless (EMA 300 over 4 years). */
function axisValues(spec: ParamSpec, current = 0, count = 6): number[] {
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

/** The bench as a Workbench: the profiles stay on the left as a short list,
 *  always visible; the right pane is the question you are answering. Choosing a
 *  profile opens money, running it opens results, and changing your mind never
 *  costs a trip through a wizard. Header and page chrome live in AppShell; this
 *  stays mounted (hidden) across tab switches so its state survives. Data loads
 *  lazily on first activation. */
export function BenchBody() {
  const [status, setStatus] = React.useState<Status>("loading")
  const [source, setSource] = React.useState<"binance" | "mempool" | null>(null)
  const [candles, setCandles] = React.useState<Ohlc[]>([])
  const [strategyId, setStrategyId] = React.useState("MA_CROSS")
  const [params, setParams] = React.useState<ParamValues>(() => defaultParams(describeStrategy("MA_CROSS")))
  const [mode, setMode] = React.useState<ContributionMode>("weekly")
  const [feeBps, setFeeBps] = React.useState(10)
  const [dca, setDca] = React.useState(50)
  const [capital, setCapital] = React.useState(1000)
  const [periodYears, setPeriodYears] = React.useState(2)
  const [tab, setTab] = React.useState<"ledger" | "lab">("ledger")
  const [metricState, setMetricState] = React.useState<"sats" | "equity">("sats")
  // "auto" lets the run pick the reading: a strategy that ends in cash holds 0
  // BTC, so sats alpha reads −100% by construction and the dollar figure is the
  // meaningful one. A manual pick sticks until another profile is chosen.
  const metricChoice = React.useRef<"auto" | "sats" | "equity">("auto")
  const metric = metricState
  const setMetric = (m: "sats" | "equity") => {
    metricChoice.current = m
    setMetricState(m)
  }
  // The curves start in dollars, the unit the equity is actually held in; sats
  // is the second reading, for the KPI the bench is built around.
  const [curveUnit, setCurveUnit] = React.useState<"usd" | "sats">("usd")
  const [frame, setFrame] = React.useState(0)
  const [playing, setPlaying] = React.useState(false)
  const [pane, setPane] = React.useState<Pane>("empty")
  const asideRef = React.useRef<HTMLElement | null>(null)
  const paneRef = React.useRef<HTMLDivElement | null>(null)
  const headingRef = React.useRef<HTMLHeadingElement | null>(null)
  const prevPane = React.useRef<Pane>(pane)
  const reduce = React.useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  )

  // Glide: one shared accent tint slides between the profile rows instead of
  // the old and new rows cross-fading in place. Rows are measured against
  // the relative list; a hidden bench (`hidden` in AppShell) measures 0, so
  // nothing is painted until the pane is visible.
  const reducePill = useReducedMotion()
  const activeProfileId = pane !== "empty" ? strategyId : null
  const profileListRef = React.useRef<HTMLDivElement | null>(null)
  const profileRowRefs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const [pill, setPill] = React.useState<{ top: number; height: number } | null>(null)
  const [pillReady, setPillReady] = React.useState(false)

  const measurePill = React.useCallback(() => {
    const row = activeProfileId ? profileRowRefs.current[activeProfileId] : null
    if (!row || row.offsetHeight === 0) {
      setPill(null)
      return
    }
    setPill((prev) => {
      const next = { top: row.offsetTop, height: row.offsetHeight }
      return prev && prev.top === next.top && prev.height === next.height ? prev : next
    })
  }, [activeProfileId])

  useIsomorphicLayoutEffect(() => {
    measurePill()
  }, [measurePill, status])

  React.useEffect(() => {
    const list = profileListRef.current
    if (!list || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => measurePill())
    observer.observe(list)
    for (const row of Object.values(profileRowRefs.current)) if (row) observer.observe(row)
    return () => observer.disconnect()
  }, [measurePill, status])

  // Turn the slide on only after the pill has been placed and painted once
  // while visible, so revealing the bench never slides it in from the top.
  React.useEffect(() => {
    if (!pill || pillReady) return
    const frame = requestAnimationFrame(() => setPillReady(true))
    return () => cancelAnimationFrame(frame)
  }, [pill, pillReady])

  // A pane swap lands focus on the question now asked; on a phone it also
  // scrolls the pane into view because the profile list comes first.
  React.useEffect(() => {
    if (prevPane.current === pane) return
    prevPane.current = pane
    if (pane === "empty") return
    if (!reduce) {
      paneRef.current?.animate(
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" },
      )
    }
    headingRef.current?.focus({ preventScroll: true })
    if (window.matchMedia("(max-width: 1023px)").matches) {
      paneRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
    }
  }, [pane, reduce])

  const desc = describeStrategy(strategyId)

  const load = React.useCallback(async (signal?: AbortSignal) => {
    const hit = cachedBenchCandles()
    if (hit) {
      setCandles(hit.candles)
      setSource(hit.source)
      setFrame(hit.candles.length - 1)
      setStatus("ready")
      return
    }
    setStatus("loading")
    try {
      const res = await loadBenchCandles(signal)
      if (signal?.aborted) return
      if (!res) {
        setStatus("error")
        return
      }
      setCandles(res.candles)
      setSource(res.source)
      setFrame(res.candles.length - 1)
      setStatus("ready")
    } catch {
      if (signal?.aborted) return
      setStatus("error")
    }
  }, [])

  const started = React.useRef(false)
  React.useEffect(() => {
    if (started.current) return
    started.current = true
    const ctrl = new AbortController()
    void load(ctrl.signal)
    return () => ctrl.abort()
  }, [load])

  // The shell hides this pane with `hidden` instead of unmounting it. Stop the
  // replay when it leaves the screen, without needing to be told about tabs.
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setPlaying(false)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const setParam = (name: string, v: number | string | boolean) => {
    setParams((p) => ({ ...p, [name]: v }))
    setPlaying(false)
  }

  const resetMoney = () => {
    setMode("weekly")
    setFeeBps(10)
    setDca(50)
    setCapital(1000)
    setPeriodYears(defaultWindow(candles.length))
    setPlaying(false)
  }

  const selectProfile = (id: string) => {
    if (id !== strategyId) {
      setStrategyId(id)
      setParams(defaultParams(describeStrategy(id)))
      // A new profile re-picks the unit; a run ending in cash opens on dollars.
      metricChoice.current = "auto"
      const next = profiles.find((p) => p.desc.id === id)
      if (next?.endsInCash) setCurveUnit("usd")
    }
    setPlaying(false)
    setPane("money")
  }

  const restart = () => {
    setStrategyId("MA_CROSS")
    setParams(defaultParams(describeStrategy("MA_CROSS")))
    resetMoney()
    setPane("empty")
    setPlaying(false)
    requestAnimationFrame(() => {
      asideRef.current?.querySelector<HTMLElement>("#profiles-title")?.focus({ preventScroll: true })
    })
  }

  const plan = React.useMemo(() => moneyPlan(mode, capital, dca), [mode, capital, dca])

  // The build is either a strategy or a message naming the controls that clash;
  // the panel marks those controls, the list row only says to check them.
  const build = React.useMemo<{
    strategy: Strategy | undefined
    error: { message: string; params: string[] } | null
  }>(() => {
    try {
      return { strategy: buildStrategy(strategyId, params), error: null }
    } catch (e) {
      return {
        strategy: undefined,
        error: {
          message: e instanceof Error ? e.message : "These parameters do not build a valid strategy.",
          params: e instanceof StrategyBuildError ? e.params : [],
        },
      }
    }
  }, [strategyId, params])
  const built = build.strategy
  const buildError = build.error

  // One shared window for the hero AND every card: full candle array in, explicit
  // start out. The options are derived from the series actually loaded, so "4Y"
  // can no longer silently mean two years.
  const offeredYears = React.useMemo(() => windowOptions(candles.length), [candles.length])
  const windowStart = windowStartIndex(candles.length, periodYears)

  /** The money half of a run, shared by the hero and every card. */
  const moneyCfg = React.useMemo(
    () => ({
      initialCapital: plan.initialCapital,
      weeklyDCA: plan.weeklyDCA,
      feeRate: feeBps / 10_000,
      slippageRate: 0.0005,
      baseline: plan.baseline,
    }),
    [plan, feeBps],
  )

  const runCfg = React.useMemo(
    () => ({
      ...moneyCfg,
      startIndex: built ? Math.max(windowStart, built.warmup) : windowStart,
    }),
    [moneyCfg, built, windowStart],
  )

  /** One card's numbers on the shared window. A profile whose warmup cannot fit
   *  the window says why instead of pretending to run. */
  const profileFor = React.useCallback(
    (profileDesc: StrategyDesc, values: ParamValues): ProfileRun => {
      let strategy: Strategy
      try {
        strategy = profileDesc.build(values)
      } catch (error) {
        return {
          desc: profileDesc,
          values,
          curve: null,
          satsAlpha: null,
          equityAlpha: null,
          endsInCash: false,
          trades: null,
          available: false,
          error: error instanceof Error ? error.message : "These parameters do not build a valid strategy.",
          invalidParams: true,
          reason: null,
        }
      }
      if (!fitsWindow(candles.length, periodYears, strategy.warmup)) {
        const need = minWindowYears(candles.length, strategy.warmup)
        return {
          desc: profileDesc,
          values,
          curve: null,
          satsAlpha: null,
          equityAlpha: null,
          endsInCash: false,
          trades: null,
          available: false,
          error: null,
          reason: need === null ? "Needs more history" : `Needs ${need} ${plural(need, "year")}`,
        }
      }
      try {
        const ran = runBench(candles, { ...moneyCfg, startIndex: Math.max(windowStart, strategy.warmup) }, strategy)
        return {
          desc: profileDesc,
          values,
          curve: ran.points.map((point) => point.stratEquity),
          satsAlpha: ran.stats.satsAlpha,
          equityAlpha: ran.stats.equityAlpha,
          endsInCash: (ran.points.at(-1)?.stratSats ?? 0) === 0,
          trades: ran.stats.trades,
          available: true,
          error: null,
          reason: null,
        }
      } catch (error) {
        return {
          desc: profileDesc,
          values,
          curve: null,
          satsAlpha: null,
          equityAlpha: null,
          endsInCash: false,
          trades: null,
          available: false,
          error: error instanceof Error ? error.message : "Couldn't run this profile on this window.",
          reason: null,
        }
      }
    },
    [candles, moneyCfg, periodYears, windowStart],
  )

  /** The other profiles, each at its defaults: computed once per money/window
   *  change rather than on every parameter drag of the chosen one. */
  const defaultProfiles = React.useMemo(() => {
    if (candles.length === 0) return []
    return STRATEGIES.map((s) => profileFor(s, defaultParams(s)))
  }, [candles.length, profileFor])

  /** What the plan really puts in over the simulated window, from the same weekly
   *  boundaries the engine injects on — so the promise and the run agree. */
  const contributed = React.useMemo(() => {
    if (candles.length === 0) return null
    const start = built ? Math.max(windowStart, built.warmup) : windowStart
    const weekly = weeklyDeposits(candles, start, plan.weeklyDCA)
    return { ...weekly, initial: plan.initialCapital, total: plan.initialCapital + weekly.total }
  }, [candles, built, windowStart, plan])

  const noisy = contributed !== null && isNoisyPlan(plan.initialCapital, contributed.total - plan.initialCapital)

  // A window the series cannot serve must not stay selected after the data lands
  // (a stale 4Y against 730 candles).
  React.useEffect(() => {
    if (candles.length === 0) return
    if (!offeredYears.includes(periodYears as (typeof offeredYears)[number])) {
      setPeriodYears(defaultWindow(candles.length))
    }
  }, [candles.length, offeredYears, periodYears])

  const result = React.useMemo(() => {
    if (candles.length === 0 || !built) return null
    try {
      return { ok: true as const, value: runBench(candles, runCfg, built) }
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Couldn't run the backtest on this window." }
    }
  }, [candles, runCfg, built])

  React.useEffect(() => {
    if (metricChoice.current !== "auto" || !result) return
    const lastSats = result.ok ? (result.value.points.at(-1)?.stratSats ?? 0) : null
    setMetricState(lastSats === 0 ? "equity" : "sats")
  }, [result])

  // The sidebar list reads the same run as the results: the chosen profile uses
  // the live parameters, the others keep their defaults.
  const profiles = React.useMemo<ProfileRun[]>(() => {
    if (candles.length === 0) return []
    return STRATEGIES.map((s) => {
      if (s.id !== strategyId) return defaultProfiles.find((p) => p.desc.id === s.id) ?? profileFor(s, defaultParams(s))
      if (result?.ok) {
        const { points, stats } = result.value
        return {
          desc: s,
          values: params,
          curve: points.map((point) => point.stratEquity),
          satsAlpha: stats.satsAlpha,
          equityAlpha: stats.equityAlpha,
          endsInCash: (points.at(-1)?.stratSats ?? 0) === 0,
          trades: stats.trades,
          available: true,
          error: null,
          reason: null,
        }
      }
      return profileFor(s, params)
    })
  }, [candles.length, defaultProfiles, strategyId, result, profileFor, params])

  React.useEffect(() => {
    if (result?.ok) setFrame(result.value.points.length - 1)
  }, [result])

  React.useEffect(() => {
    if (!playing || reduce || !result?.ok) return
    const id = window.setInterval(() => {
      setFrame((f) => {
        if (f >= result.value.points.length - 1) {
          setPlaying(false)
          return f
        }
        return f + 3
      })
    }, 30)
    return () => window.clearInterval(id)
  }, [playing, reduce, result])

  const grid = React.useMemo(() => {
    // 36 full backtests on one fixed window (runCfg.startIndex): comparable.
    if (tab !== "lab" || candles.length === 0 || !built) return []
    const [axName, ayName] = desc.axes
    const axSpec = desc.specs.find((s) => s.name === axName)
    const aySpec = desc.specs.find((s) => s.name === ayName)
    if (!axSpec || !aySpec) return []
    const xs = axisValues(axSpec, Number(params[axName] ?? axSpec.default))
    const ys = axisValues(aySpec, Number(params[ayName] ?? aySpec.default))
    return ys.map((yv) =>
      xs.map((xv) => {
        try {
          const st = runBench(candles, runCfg, buildStrategy(strategyId, { ...params, [axName]: xv, [ayName]: yv })).stats
          return metric === "sats" ? st.satsAlpha : st.equityAlpha
        } catch {
          return NaN
        }
      }),
    )
  }, [candles, runCfg, built, desc, metric, params, strategyId, tab])

  const gridAxes = React.useMemo(() => {
    const [axName, ayName] = desc.axes
    const axSpec = desc.specs.find((s) => s.name === axName)!
    const aySpec = desc.specs.find((s) => s.name === ayName)!
    return {
      xs: axisValues(axSpec, Number(params[axName] ?? axSpec.default)),
      ys: axisValues(aySpec, Number(params[ayName] ?? aySpec.default)),
      axName,
      ayName,
      axDisplay: axSpec.display,
      ayDisplay: aySpec.display,
    }
  }, [desc, params])

  const bestHeat = React.useMemo(() => {
    let best: { v: number; x: number; y: number } | null = null
    grid.forEach((row, y) =>
      row.forEach((v, x) => {
        if (Number.isFinite(v) && (!best || v > best.v)) best = { v, x, y }
      }),
    )
    return best as { v: number; x: number; y: number } | null
  }, [grid])

  // Every strategy on the same window: the selected one with the user's own
  // parameters, the others at their defaults. The band behind the curves and
  // the sparkline in each pill read the same runs, so they can never disagree.
  const field = React.useMemo<FieldRun[] | null>(() => {
    if (candles.length === 0 || !built || !result?.ok) return null
    const runs: FieldRun[] = [{ id: strategyId, points: result.value.points }]
    for (const s of STRATEGIES) {
      if (s.id === strategyId) continue
      try {
        runs.push({
          id: s.id,
          points: runBench(candles, runCfg, buildStrategy(s.id, defaultParams(describeStrategy(s.id)))).points,
        })
      } catch {
        // A strategy that cannot run on this window contributes nothing.
      }
    }
    const length = runs[0].points.length
    return runs.every((run) => run.points.length === length) ? runs : null
  }, [candles, runCfg, built, result, strategyId])

  const peloton = React.useMemo<BenchPoint[][] | null>(
    () => (field ? field.filter((run) => run.id !== strategyId).map((run) => run.points) : null),
    [field, strategyId],
  )

  const baseline = plan.baseline === "LUMP_SUM" ? "buy and hold" : "DCA"

  const results = !built ? (
    <Notice
      title="Fix the parameters"
      body="These parameters do not build a strategy. Go back to the profile and adjust them."
      action={<BackStep onClick={() => setPane("money")}>Adjust profile settings</BackStep>}
    />
  ) : !result ? null : !result.ok ? (
      <Notice
        title="Not enough history"
        body={result.error}
        hint="Shorten the periods or choose a longer window, then run the backtest again."
        action={<BackStep onClick={() => setPane("money")}>Change the window</BackStep>}
      />
    ) : (
      <>
        <DuelHero
          baselineName={baseline}
          result={result.value}
          frame={frame}
          setFrame={(f) => {
            setPlaying(false)
            setFrame(f)
          }}
          playing={playing}
          setPlaying={setPlaying}
          reduce={reduce}
        />
        <ViewTabs value={tab} onChange={setTab} />
        <div role="tabpanel" id={`bench-panel-${tab}`} aria-labelledby={`bench-tab-${tab}`}>
          {tab === "ledger" ? (
            <Ledger
              baselineName={baseline}
              result={result.value}
              peloton={peloton}
              unit={curveUnit}
              onUnitChange={setCurveUnit}
            />
          ) : (
            <Lab
              result={result.value}
              grid={grid}
              axes={gridAxes}
              best={bestHeat}
              metric={metric}
              setMetric={setMetric}
              baselineName={baseline}
              params={params}
              setParam={setParam}
            />
          )}
        </div>
      </>
    )

  return (
    <div ref={rootRef} className="mt-8 pb-8">
      <div className="mb-4">
        <h1 className="typo-heading-02-semibold leading-tight text-fg-loud">Benchmark</h1>
        <p className="typo-label-02-regular mt-1.5 leading-5 text-fg-soft">
          {status === "ready" && source ? (
            <>
              Live: {source} daily, {formatCount(candles.length)} {plural(candles.length, "candle")}, USD
            </>
          ) : status === "error" ? (
            "Couldn't load price history"
          ) : (
            <span aria-hidden className="boot-skeleton inline-block h-3 w-56 align-middle" />
          )}
        </p>
      </div>

      {status === "error" ? (
        <div className="mt-3 flex min-h-[420px] flex-col items-center justify-center gap-2 rounded-3xl bg-surface-white px-6 text-center">
          <p className="typo-label-02-medium text-fg-loud">Couldn't load the benchmark price history.</p>
          <p className="typo-label-02-regular max-w-sm text-fg-soft">Check your connection, then retry.</p>
          <button
            type="button"
            onClick={() => load()}
            className="typo-label-02-medium mt-1 h-9 select-none rounded-full border border-border-soft px-4 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out pointer-fine:hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry loading
          </button>
        </div>
      ) : (
        <Loading loading={status === "loading"} label="Loading benchmark profiles" sample={<BenchSample />}>
        <>
          <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
            <aside ref={asideRef} className="rounded-3xl bg-surface-white p-5 lg:sticky lg:top-4">
              <h2
                id="profiles-title"
                tabIndex={-1}
                className="typo-label-01-semibold rounded-sm uppercase tracking-[0.08em] text-fg-soft outline-none"
              >
                Profiles
              </h2>
              <p className="typo-label-02-regular mt-2 leading-6 text-fg-soft">
                Select a profile to compare against the baseline. Every figure on the right reflects this choice. The
                pill is each profile's sats alpha against the baseline, or its equity alpha in dollars when the run ends
                in cash.
              </p>
              <div ref={profileListRef} className="relative mt-4 flex flex-col gap-1.5">
                {pill && (
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-x-0 top-0 z-0 rounded-2xl border border-accent-border bg-accent-tint",
                      pillReady && !reducePill && "transition-[transform,height] duration-[260ms] ease-out",
                    )}
                    style={{ height: pill.height, transform: `translateY(${pill.top}px)` }}
                  />
                )}
                {profiles.map((profile) => {
                    const active = activeProfileId === profile.desc.id
                    const alpha = profile.endsInCash ? profile.equityAlpha : profile.satsAlpha
                    const hasAlpha = profile.available && alpha !== null && Number.isFinite(alpha)
                    const negative = hasAlpha && (alpha as number) < 0
                    const meta = profile.available
                      ? `${profile.endsInCash ? "Ends in cash · " : ""}${
                          profile.trades !== null
                            ? `${formatCount(profile.trades)} ${plural(profile.trades, "trade")}`
                            : "—"
                        }`
                      : (profile.reason ?? (profile.invalidParams ? "Check parameters" : "Unavailable on this window"))
                    return (
                      <button
                        key={profile.desc.id}
                        ref={(el) => {
                          profileRowRefs.current[profile.desc.id] = el
                        }}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectProfile(profile.desc.id)}
                        className={cn(
                          "group relative z-10 flex w-full items-center gap-3 rounded-2xl border border-transparent bg-transparent px-3 py-3 text-left outline-none transition-[transform] duration-150 active:scale-[0.99] motion-reduce:active:scale-100",
                          !active && "pointer-fine:hover:bg-accent-soft",
                          "focus-visible:ring-2 focus-visible:ring-focus",
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,border-color,color] duration-200 ease-out motion-reduce:transition-none",
                            active
                              ? "scale-100 border-accent bg-accent text-accent-on"
                              : "scale-95 border-border-sub bg-surface-white text-transparent",
                          )}
                        >
                          <Check
                            size={12}
                            strokeWidth={3}
                            className={cn(
                              "transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none",
                              active ? "scale-100 opacity-100" : "scale-50 opacity-0",
                            )}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "typo-label-01-semibold uppercase tracking-[0.08em] transition-colors duration-150",
                              active ? "text-accent-strong" : "text-fg-soft",
                            )}
                          >
                            {profile.desc.profile.tag}
                          </span>
                          <span className="typo-label-02-semibold mt-0.5 block truncate text-fg-loud">
                            {profile.desc.name}
                          </span>
                          <span
                            className={cn(
                              "typo-label-01-regular mt-0.5 block transition-colors duration-150",
                              active ? "text-fg-normal" : "text-fg-soft",
                            )}
                          >
                            {meta}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "typo-label-01-semibold inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 tabular-nums",
                            !hasAlpha
                              ? "bg-surface-soft text-fg-soft"
                              : negative
                                ? "bg-danger-tint text-danger-strong"
                                : "bg-positive-tint text-positive-strong",
                          )}
                        >
                          {hasAlpha ? (
                            negative ? (
                              <TrendingDown aria-hidden size={12} strokeWidth={2.5} />
                            ) : (
                              <TrendingUp aria-hidden size={12} strokeWidth={2.5} />
                            )
                          ) : null}
                          {hasAlpha
                            ? formatSignedPct(alpha as number, 1)
                            : "—"}
                          {hasAlpha ? (
                            <span className="opacity-70">{profile.endsInCash ? "USD" : "sats"}</span>
                          ) : null}
                        </span>
                        <ArrowRight
                          aria-hidden
                          size={14}
                          className={cn(
                            "transition-[color,transform] duration-200 ease-out motion-reduce:transition-none",
                            active ? "translate-x-0.5 text-accent-strong" : "text-fg-soft",
                          )}
                        />
                      </button>
                    )
                  })}
                </div>
            </aside>

            <div ref={paneRef} className="min-w-0 scroll-mt-4">
              {pane === "empty" ? (
                <div className="flex flex-col items-center rounded-3xl border border-dashed border-accent-border bg-accent-soft px-6 py-12 text-center">
                  <span className="flex size-11 items-center justify-center rounded-2xl bg-accent text-accent-on">
                    <MousePointerClick aria-hidden size={20} strokeWidth={2} />
                  </span>
                  <p className="typo-heading-01-semibold mt-4 text-fg-loud">Pick a profile</p>
                  <p className="typo-description-02-medium mx-auto mt-2 max-w-md leading-relaxed text-fg-normal">
                    Choose a money plan and a window, then run the backtest. Each answer fills this pane.
                  </p>
                </div>
              ) : pane === "money" ? (
                <section className="rounded-3xl bg-surface-white p-6 sm:p-8">
                  <header className="mb-6">
                    <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Money &amp; window</p>
                    <h2
                      ref={headingRef}
                      tabIndex={-1}
                      className="typo-heading-01-semibold mt-1 rounded-sm leading-tight text-fg-loud outline-none"
                    >
                      {desc.name}
                    </h2>
                    <p className="typo-description-02-medium mt-2 leading-relaxed text-fg-soft">
                      Set what this profile trades with. Both sides receive the same money; only the timing differs.
                    </p>
                    <div className="mt-4 rounded-2xl border border-border-soft bg-surface-soft px-4 py-3.5">
                      <p className="typo-label-02-semibold text-fg-loud">How this profile works</p>
                      <p className="typo-description-02-medium mt-1.5 leading-relaxed text-fg-normal">{desc.profile.rule}</p>
                      <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-3">
                        {desc.profile.how.map((row) => (
                          <div key={row.label}>
                            <dt className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">{row.label}</dt>
                            <dd className="typo-label-01-regular mt-1 leading-5 text-fg-normal">{row.text}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </header>
                  <MoneyFields
                    mode={mode}
                    setMode={setMode}
                    capital={capital}
                    setCapital={setCapital}
                    dca={dca}
                    setDca={setDca}
                    feeBps={feeBps}
                    setFeeBps={setFeeBps}
                    offeredYears={offeredYears}
                    periodYears={periodYears}
                    setPeriodYears={setPeriodYears}
                    contributed={contributed?.total ?? null}
                    weeklyCount={contributed?.deposits ?? 0}
                    noisy={noisy}
                  />
                  <div className="mt-6 border-t border-border-sub pt-5">
                    <p className="typo-label-02-medium text-fg-soft">Profile parameters</p>
                    <div className="mt-4">
                      <StrategyParams desc={desc} values={params} onParam={setParam} error={buildError} />
                    </div>
                  </div>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <TextLink onClick={() => setPane("empty")}>Change profile</TextLink>
                      <ResetLink onClick={resetMoney}>Reset money</ResetLink>
                    </div>
                    <PrimaryButton
                      disabled={!built}
                      onClick={() => {
                        if (buildError) {
                          focusParam(buildError.params[0])
                          return
                        }
                        setPane("results")
                      }}
                    >
                      Run the backtest
                    </PrimaryButton>
                  </div>
                </section>
              ) : (
                <section className="rounded-3xl bg-surface-white p-6 sm:p-8">
                  <header className="mb-2">
                    <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Results</p>
                    <h2
                      ref={headingRef}
                      tabIndex={-1}
                      className="typo-heading-01-semibold mt-1 rounded-sm leading-tight text-fg-loud outline-none"
                    >
                      {desc.name} vs {baseline}
                    </h2>
                  </header>
                  {results}
                  <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                    <TextLink onClick={() => setPane("money")}>Adjust the money</TextLink>
                    <TextLink onClick={() => setPane("empty")}>Change profile</TextLink>
                    <TextLink onClick={restart}>Start over</TextLink>
                  </div>
                </section>
              )}
            </div>
          </div>

          <p className="typo-label-01-regular mt-8 text-center leading-5 text-fg-soft">
            Backtest, not advice. Signals fill at the next open (zero look-ahead), fees and slippage are included, and
            the optimizer is in-sample.
          </p>
        </>
        </Loading>
      )}
    </div>
  )
}

function unitFor(name: string): string {
  if (name === "baseBuy" || name === "dipBuy" || name === "takeProfit") return "%"
  if (name === "ratio") return "x"
  if (name === "weeks") return "w"
  return ""
}

function paramText(spec: ParamSpec, value: number | string | boolean): string {
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "string") return value
  const rounded = spec.kind === "int" ? Math.round(value) : Math.round(value * 100) / 100
  return `${rounded}${unitFor(spec.name)}`
}

/** Put focus on the first control a build error names. */
function focusParam(name: string | undefined) {
  if (!name) return
  const wrap = document.getElementById(`profile-param-${name}`)
  const target =
    wrap?.querySelector<HTMLElement>('[role="slider"]') ??
    wrap?.querySelector<HTMLElement>("input, button, [tabindex]")
  target?.focus({ preventScroll: false })
  wrap?.scrollIntoView({ block: "nearest" })
}

/** The chosen profile's real parameter controls, tuned before running it.
 *  Values that cannot form a strategy mark the controls they name right here,
 *  instead of writing the error into the profile list. */
function StrategyParams({
  desc,
  values,
  onParam,
  error,
}: {
  desc: StrategyDesc
  values: ParamValues
  onParam: (name: string, value: number | string | boolean) => void
  error: { message: string; params: string[] } | null
}) {
  const invalid = React.useMemo(() => new Set(error?.params ?? []), [error])
  return (
    <div>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        {desc.specs.map((spec) => (
          <div key={spec.name} id={`profile-param-${spec.name}`}>
            {spec.kind === "int" || spec.kind === "float" ? (
              <Slider
                label={spec.display}
                display={paramText(spec, values[spec.name] ?? spec.default)}
                min={spec.min ?? 0}
                max={spec.max ?? 100}
                step={spec.step ?? 1}
                value={Number(values[spec.name] ?? spec.default)}
                onChange={(value) => onParam(spec.name, value)}
                invalid={invalid.has(spec.name)}
              />
            ) : spec.kind === "bool" ? (
              <Choice
                label={spec.display}
                value={(values[spec.name] ?? spec.default) === true ? "on" : "off"}
                options={[
                  { value: "on", label: "Yes" },
                  { value: "off", label: "No" },
                ]}
                onChange={(value) => onParam(spec.name, value === "on")}
              />
            ) : (
              <Choice
                label={spec.display}
                value={String(values[spec.name] ?? spec.default)}
                options={(spec.options ?? []).map((option) => ({ value: option, label: option }))}
                onChange={(value) => onParam(spec.name, value)}
              />
            )}
          </div>
        ))}
      </div>
      {error ? (
        <p
          key={error.params.join("|") || error.message}
          role="status"
          className="bench-alert-in typo-label-02-medium mt-4 flex items-start gap-2 rounded-2xl border border-danger-border bg-danger-soft px-4 py-3 leading-5 text-danger-strong"
        >
          <TriangleAlert aria-hidden size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{error.message}</span>
        </p>
      ) : null}
    </div>
  )
}

function TextLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="typo-label-02-medium rounded-sm text-accent-strong underline underline-offset-4 outline-none transition-colors duration-150 pointer-fine:hover:text-accent focus-visible:ring-2 focus-visible:ring-focus"
    >
      {children}
    </button>
  )
}

function PrimaryButton({
  onClick,
  children,
  disabled = false,
}: {
  onClick: () => void
  children: React.ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      onClick={onClick}
      className={cn(
        "typo-label-02-semibold flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-6 text-accent-on shadow-sm outline-none transition-[transform,background-color,color,opacity] duration-150 ease-out pointer-fine:hover:bg-accent-strong active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-white",
        disabled &&
          "bg-surface-subdued text-fg-disable shadow-none pointer-fine:hover:bg-surface-subdued active:scale-100 motion-reduce:active:scale-100",
      )}
    >
      {children}
    </button>
  )
}

function DuelHero({
  baselineName,
  result,
  frame,
  setFrame,
  playing,
  setPlaying,
  reduce,
}: {
  baselineName: string
  result: NonNullable<ReturnType<typeof runBench>>
  frame: number
  setFrame: (f: number) => void
  playing: boolean
  setPlaying: (v: boolean) => void
  reduce: boolean
}) {
  const cur = result.points[Math.min(frame, result.points.length - 1)]
  const last = result.points[result.points.length - 1]
  const s = result.stats
  // The verdict describes how the simulation ENDED. Using the scrubbed frame
  // made it claim "finished in cash" at day 1, where no strategy has bought yet.
  const endsInCash = last.stratSats === 0
  const soldOut = endsInCash && result.trades.some((t) => t.side === "SELL")
  const neverBought = result.trades.length === 0
  const atStart = frame === 0
  const maxFrame = result.points.length - 1
  const tied = !Number.isFinite(s.satsAlpha) || Math.abs(s.satsAlpha) < 0.05
  const won = s.satsAlpha > 0
  const pct = (v: number) => formatSignedPct(v, 1)
  const day = (t: number) => new Date(t).toLocaleDateString(APP_LOCALE, { month: "short", day: "numeric", year: "numeric" })
  const shortWindow = s.days < 180

  const cashAlpha = s.equityAlpha
  const outcome = neverBought
    ? { label: "Never bought", tone: "danger" as const }
    : endsInCash
      ? {
          // Ending in cash is a state, not a defeat: the dollar result is the verdict.
          label:
            Number.isFinite(cashAlpha) && Math.abs(cashAlpha) >= 0.05
              ? `In cash · ${cashAlpha > 0 ? "beat" : "lagged"} ${baselineName} by ${formatSignedPct(Math.abs(cashAlpha), 1).replace("+", "")} in dollars`
              : "In cash · level with the baseline in dollars",
          tone: "neutral" as const,
        }
      : tied
        ? { label: "Dead heat", tone: "neutral" as const }
        : won
          ? { label: `Beat ${baselineName}`, tone: "positive" as const }
          : { label: `Lagged ${baselineName}`, tone: "danger" as const }
  const kpiLabel =
    cur.stratSats > 0
      ? "Strategy sats"
      : neverBought
        ? "Strategy · never bought"
        : atStart
          ? "Strategy · no BTC yet"
          : soldOut
            ? "Strategy · sold out · in cash"
            : "Strategy · in cash"

  return (
    <div>
      <span
        className={cn(
          "typo-label-01-semibold inline-flex items-center gap-1.5 rounded-full px-2.5 py-1",
          outcome.tone === "positive"
            ? "bg-positive-tint text-positive-strong"
            : outcome.tone === "danger"
              ? "bg-danger-tint text-danger-strong"
              : "bg-surface-soft text-fg-normal",
        )}
      >
        {outcome.tone === "neutral" ? null : outcome.tone === "positive" ? (
          <TrendingUp aria-hidden size={13} strokeWidth={2.5} />
        ) : (
          <TrendingDown aria-hidden size={13} strokeWidth={2.5} />
        )}
        {outcome.label}
      </span>
      {neverBought ? (
        <>
          <p className="typo-heading-02-semibold mt-3 text-fg-loud">
            The strategy never bought: {pct(s.equityAlpha)} in dollars, 0 sats
          </p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            Its entry rule never fired on this window, so it held cash the whole time. Loosen the periods or lower the
            entry thresholds, then run the backtest again.
          </p>
        </>
      ) : endsInCash ? (
        <>
          <p className="typo-heading-02-semibold mt-3 text-fg-loud">
            The strategy finished in cash: {pct(s.equityAlpha)} in dollars, no sats
          </p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            {soldOut
              ? "It sold everything on a bearish signal and never bought back. Sats alpha can only read −100%, which is why the dollar figure matters too."
              : "It ended with no BTC left. Sats alpha can only read −100%, which is why the dollar figure matters too."}
          </p>
        </>
      ) : tied ? (
        <>
          <p className="typo-heading-02-semibold mt-3 text-fg-loud">Dead heat in sats (within 0.1%)</p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            Timing and {baselineName} stacked the same BTC here. Equity alpha compares dollars left ({pct(s.equityAlpha)}).
          </p>
        </>
      ) : (
        <>
          <p className="typo-heading-02-semibold mt-3 text-fg-loud">
            {won ? `Timing beat ${baselineName}` : `${baselineName} beat timing`} by {formatSignedPct(Math.abs(s.satsAlpha), 1).replace("+", "")} in sats
          </p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            Sats alpha compares BTC stacked, equity alpha the dollars left ({pct(s.equityAlpha)}). They disagree when the
            strategy sells before a drop.
          </p>
        </>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-3xl border border-accent-border bg-accent-tint p-5">
          <p className="typo-label-02-semibold text-accent-strong">{kpiLabel}</p>
          <p className="typo-heading-03-semibold mt-1 text-fg-loud tabular-nums">{sats(cur.stratSats)}</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-accent-soft">
            <div
              className="h-full origin-left bg-accent"
              style={{ transform: `scaleX(${Math.min(1, cur.stratSats / Math.max(1, s.satsStrat))})` }}
            />
          </div>
          <p className="typo-label-02-medium mt-2 text-fg-normal">
            {usd(cur.stratEquity)}
            {cur.stratSats === 0 && !neverBought ? " · all in cash" : ""}
          </p>
        </div>
        <div className="rounded-3xl border border-data-border bg-data-tint p-5">
          <p className="typo-label-02-semibold text-data-strong">
            {baselineName[0].toUpperCase() + baselineName.slice(1)} sats
          </p>
          <p className="typo-heading-03-semibold mt-1 text-fg-loud tabular-nums">{sats(cur.baseSats)}</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-data-soft">
            <div
              className="h-full origin-left bg-data"
              style={{ transform: `scaleX(${Math.min(1, cur.baseSats / Math.max(1, s.satsBase))})` }}
            />
          </div>
          <p className="typo-label-02-medium mt-2 text-fg-normal">{usd(cur.baseEquity)}</p>
        </div>
      </div>

      <div className="mt-3 rounded-3xl bg-surface-white p-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (reduce) {
                setFrame(maxFrame)
                return
              }
              if (!playing && frame >= maxFrame) setFrame(0)
              setPlaying(!playing)
            }}
            aria-label={playing ? "Pause the replay" : "Replay the race"}
            className="typo-label-01-medium flex size-9 shrink-0 items-center justify-center rounded-full border border-border-soft text-fg-loud outline-none transition-[transform,opacity] duration-150 ease-out pointer-fine:hover:opacity-70 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus"
          >
            {playing ? "❚❚" : "▶"}
          </button>
          <div className="min-w-0 flex-1">
            <Slider
              label="Timeline"
              display={`${day(cur.t)} · day ${frame + 1} of ${result.points.length}`}
              min={0}
              max={maxFrame}
              step={1}
              value={frame}
              onChange={setFrame}
            />
          </div>
        </div>
        <p className="typo-label-01-regular mt-2 text-fg-soft">
          {atStart
            ? "Start of the simulation: the strategy still holds cash, the baseline has already bought."
            : `Values above are for ${day(cur.t)}.`}{" "}
          Simulated {formatCount(s.days)} days from {day(result.points[0].t)} · {formatCount(s.warmup)} candles skipped before
          the window ({formatCount(s.indicatorWarmup)} of them indicator warmup) · {usd(s.invested)} contributed ·{" "}
          {formatCount(s.trades)} {plural(s.trades, "trade")}
        </p>
        {shortWindow && (
          <Caveat>
            Short window: this strategy needs {formatCount(s.indicatorWarmup)} days of history before it can trade,
            leaving only {formatCount(s.days)} to compare. Shorten the periods or choose a longer window, then run the
            backtest again.
          </Caveat>
        )}
      </div>
    </div>
  )
}

/** One visual language per level: strategy = black pill, options inside a
 *  group = soft track with a white thumb, page sections = underlines. */
function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (v: string) => void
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

function MoneyFields({
  mode,
  setMode,
  capital,
  setCapital,
  dca,
  setDca,
  feeBps,
  setFeeBps,
  offeredYears,
  periodYears,
  setPeriodYears,
  contributed,
  weeklyCount,
  noisy,
}: {
  mode: ContributionMode
  setMode: (v: ContributionMode) => void
  capital: number
  setCapital: (v: number) => void
  dca: number
  setDca: (v: number) => void
  feeBps: number
  setFeeBps: (v: number) => void
  offeredYears: number[]
  periodYears: number
  setPeriodYears: (v: number) => void
  /** Everything this plan puts in over the simulated window, or null before the
   *  candles land. Comes from the engine's own weekly boundaries. */
  contributed: number | null
  weeklyCount: number
  noisy: boolean
}) {
  return (
    <div>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {mode !== "weekly" ? (
          <Slider
            label="Start capital"
            display={usd(capital)}
            min={250}
            max={10000}
            step={250}
            value={capital}
            onChange={setCapital}
          />
        ) : null}
        {mode !== "now" ? (
          <Slider
            label="Weekly buy"
            display={`${usd(dca)}/wk`}
            min={5}
            max={500}
            step={5}
            value={dca}
            onChange={setDca}
          />
        ) : null}
        <Slider
          label="Fee"
          display={`${feeBps} bps`}
          min={0}
          max={50}
          step={1}
          value={feeBps}
          onChange={setFeeBps}
        />
        <Choice
          label="Window"
          value={String(periodYears)}
          options={offeredYears.map((years) => ({ value: String(years), label: `${years}Y` }))}
          onChange={(v) => setPeriodYears(Number(v))}
        />
      </div>

      <div className="mt-4">
        <Choice
          label="How the money goes in"
          value={mode}
          options={[
            { value: "now", label: "Invest now" },
            { value: "weekly", label: "Invest weekly" },
            { value: "both", label: "Both" },
          ]}
          onChange={(v) => setMode(v as ContributionMode)}
        />
      </div>

      <p className="typo-label-02-medium mt-4 flex items-start gap-2 rounded-2xl bg-accent-soft px-4 py-3 leading-5 text-accent-strong">
        <Wallet aria-hidden size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
        <span>
          {contributed === null
            ? "Counting the deposits the simulation will actually make…"
            : mode === "now"
              ? `${usd(contributed)} in on day one, nothing after.`
              : mode === "weekly"
                ? `${usd(dca)} a week for ${formatCount(weeklyCount)} ${plural(weeklyCount, "week")}: ${usd(contributed)} in total.`
                : `${usd(capital)} in on day one plus ${usd(dca)} a week for ${formatCount(weeklyCount)} ${plural(weeklyCount, "week")}: ${usd(contributed)} in total.`}
        </span>
      </p>
      {noisy ? (
        <Caveat>
          {usd(dca)} a week is under a tenth of the {usd(capital)} you start with, so the weekly buys barely move the
          result. Raise the weekly buy, or choose Invest now to test the lump sum on its own.
        </Caveat>
      ) : null}
    </div>
  )
}

/** A caveat about how far to trust a run, not a data series: neutral surface
 *  and a warning icon, so the amber stays the baseline's colour. */
function Caveat({ children }: { children: React.ReactNode }) {
  return (
    <p className="typo-label-02-medium mt-2 flex items-start gap-2 rounded-2xl border border-border-soft bg-surface-soft px-4 py-3 leading-5 text-fg-normal">
      <TriangleAlert aria-hidden size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-fg-soft" />
      <span>{children}</span>
    </p>
  )
}

/** A step's dead end: what is wrong, and the step that fixes it. */
function Notice({
  title,
  body,
  hint,
  action,
  muted = false,
}: {
  title: string
  body?: string
  hint?: string
  action?: React.ReactNode
  muted?: boolean
}) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-3xl bg-surface-white p-6 text-center">
      <p
        className={`typo-heading-02-semibold ${
          muted ? "animate-pulse text-fg-soft motion-reduce:animate-none" : "text-fg-loud"
        }`}
      >
        {title}
      </p>
      {body ? <p className="typo-description-02-medium max-w-md text-fg-soft">{body}</p> : null}
      {hint ? <p className="typo-label-01-regular text-fg-soft">{hint}</p> : null}
      {action}
    </div>
  )
}

function BackStep({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="typo-label-02-medium mt-1 h-9 select-none rounded-full border border-border-soft px-4 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out pointer-fine:hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus"
    >
      {children}
    </button>
  )
}

function ResetLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="typo-label-01-medium text-fg-soft underline underline-offset-2 outline-none transition-colors duration-150 pointer-fine:hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
    >
      {children}
    </button>
  )
}

const VIEW_TABS = [
  { id: "ledger", label: "Curves & metrics" },
  { id: "lab", label: "Parameter grid" },
] as const

/** Two panes of one result: a real tablist, so Arrow keys, Home and End work and
 *  the panel is wired to its tab instead of floating under a row of buttons. */
function ViewTabs({ value, onChange }: { value: "ledger" | "lab"; onChange: (v: "ledger" | "lab") => void }) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const move = (index: number) => {
    const next = VIEW_TABS[(index + VIEW_TABS.length) % VIEW_TABS.length]
    onChange(next.id)
    refs.current[next.id]?.focus()
  }
  return (
    <div className="mt-4 flex gap-6 border-b border-border-sub" role="tablist" aria-label="Benchmark view">
      {VIEW_TABS.map((t, index) => (
        <button
          key={t.id}
          type="button"
          ref={(el) => {
            refs.current[t.id] = el
          }}
          role="tab"
          id={`bench-tab-${t.id}`}
          aria-selected={value === t.id}
          aria-controls={`bench-panel-${t.id}`}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault()
              move(index + 1)
            } else if (e.key === "ArrowLeft") {
              e.preventDefault()
              move(index - 1)
            } else if (e.key === "Home") {
              e.preventDefault()
              move(0)
            } else if (e.key === "End") {
              e.preventDefault()
              move(VIEW_TABS.length - 1)
            }
          }}
          className={`typo-label-02-medium -mb-px border-b-2 pb-2 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-focus ${
            value === t.id
              ? "border-accent font-semibold text-accent-strong"
              : "border-transparent text-fg-soft pointer-fine:hover:text-fg-loud"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

function Ledger({ baselineName, result, peloton, unit, onUnitChange }: {
  baselineName: string
  result: BenchResult
  peloton: BenchPoint[][] | null
  unit: "usd" | "sats"
  onUnitChange: (unit: "usd" | "sats") => void
}) {
  const pts = result.points
  const s = result.stats
  const gap = s.finalStrat - s.finalBase
  // The end value is in the header; what the reader cannot see is the extreme.
  const widest = React.useMemo(() => {
    let best: { t: number; value: number } | null = null
    for (const point of pts) {
      const value = point.stratEquity - point.baseEquity
      if (!best || Math.abs(value) > Math.abs(best.value)) best = { t: point.t, value }
    }
    return best
  }, [pts])
  const labels = React.useMemo(
    () =>
      pts.map((point) => new Date(point.t).toLocaleDateString(APP_LOCALE, { month: "short", year: "2-digit" })),
    [pts],
  )
  const rows: Array<[string, string, string]> = [
    ["Final equity", usd(s.finalStrat), usd(s.finalBase)],
    ["Sats stacked", sats(s.satsStrat), sats(s.satsBase)],
    ["Max drawdown", formatMdd(s.mddStrat), formatMdd(s.mddBase)],
    ["Trades / fees", `${formatCount(s.trades)} · ${usd(s.fees)}`, baselineName],
  ]
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-5">
      <div className="rounded-3xl bg-surface-white p-5 lg:col-span-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="typo-label-02-medium text-fg-soft">
            {unit === "sats" ? "Curves in sats" : "Curves in dollars"} · {result.strategyName}
          </p>
          <p
            className={`typo-label-02-semibold ${
              !Number.isFinite(s.satsAlpha)
                ? "text-fg-soft"
                : s.satsAlpha > 0
                  ? "text-positive-strong"
                  : s.satsAlpha < 0
                    ? "text-danger-strong"
                    : "text-fg-normal"
            }`}
          >
            Sats alpha {formatSignedPct(s.satsAlpha, 2)}{" "}
            <span className="text-fg-soft">· Equity alpha {formatSignedPct(s.equityAlpha, 2)}</span>
          </p>
        </div>
        <EquityCurves points={pts} labels={labels} peloton={peloton} unit={unit} trades={result.trades} />
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-2 rounded-full bg-accent" />Strategy</span>
          <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-2 rounded-full bg-data" />Baseline</span>
          {peloton ? (
            <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-3 rounded-[3px] bg-fg-soft/25" />Other strategies</span>
          ) : null}
          {result.trades.some((trade) => trade.side === "BUY") ? (
            <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-2 rounded-full bg-positive" />Buy</span>
          ) : null}
          {result.trades.some((trade) => trade.side === "SELL") ? (
            <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-2 rounded-full bg-danger" />Sell</span>
          ) : null}
          <div className="ml-auto">
            <ChartSegmentedControl
              size="text"
              variant="rounded"
              duration={200}
              aria-label="Show curves in"
              items={[
                { value: "usd", label: "Dollars" },
                { value: "sats", label: "Sats" },
              ]}
              value={unit}
              onValueChange={(next) => onUnitChange(next === "sats" ? "sats" : "usd")}
            />
          </div>
        </div>
        {peloton ? (
          <p className="typo-label-01-regular mt-1 text-fg-soft">
            The band shows the other strategies, each at its defaults: what the same money did without this pick.
          </p>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-3xl bg-surface-white lg:col-span-2">
        <table className="w-full text-left">
          <thead>
            <tr className="typo-label-01-medium text-fg-soft">
              <th className="px-4 py-3">Metric</th>
              <th className="px-4 py-3">Strategy</th>
              <th className="px-4 py-3">Baseline</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, a, b]) => (
              <tr key={k} className="border-t border-border-soft">
                <td className="typo-label-02-medium px-4 py-3 text-fg-normal">{k}</td>
                <td className="typo-label-02-semibold px-4 py-3 text-fg-loud">{a}</td>
                <td className="typo-label-02-medium px-4 py-3 text-fg-normal">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="typo-label-01-regular px-4 py-3 text-fg-soft">
          Zero look-ahead: signals at close fill at next open, fees + slippage included.
        </p>
      </div>

      <div className="rounded-3xl bg-surface-white p-5 lg:col-span-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="typo-label-02-medium text-fg-soft">Gap to {baselineName}, dollars</p>
          <p className="typo-label-02-semibold tabular-nums text-fg-loud">{formatSignedUsd(gap)}</p>
        </div>
        <GapCurves points={pts} labels={labels} baselineName={baselineName} />
        <p className="typo-label-01-regular mt-2 text-fg-soft">
          {gap >= 0 ? "Above" : "Below"} zero the strategy is {gap >= 0 ? "ahead of" : "behind"} the baseline at the end
          of the window. The two curves hide their own margin; this is it.
          {widest && Math.abs(widest.value) > Math.abs(gap) + 1 ? (
            <>
              {" "}
              Its widest {widest.value >= 0 ? "lead" : "lag"} was {usd(Math.abs(widest.value))} on{" "}
              {shortDay(widest.t)}.
            </>
          ) : null}
        </p>
        <p className="sr-only">
          The strategy ended {formatSignedUsd(gap)} against the baseline, at {usd(s.finalStrat)} versus{" "}
          {usd(s.finalBase)}.
        </p>
      </div>
      <div className="rounded-3xl bg-surface-white p-5 lg:col-span-2">
        <p className="typo-label-02-medium text-fg-soft">Where the money came from</p>
        <GapSplit result={result} />
        <p className="typo-label-01-regular mt-1 text-fg-soft">
          Your own dollars, the market's share, and what trading cost ({usd(s.fees)} here, already inside the final bar).
        </p>
      </div>
    </div>
  )
}

/** The strategy's equity against the baseline's, on Bklit's line chart so the
 *  curve answers a hover: which day, which value, and by how much. The band
 *  behind them is the field: min and max of the other strategies that day.
 *  `unit` switches the whole plot — dollars of equity, or sats stacked. Each
 *  trade paints a point on the strategy curve on its fill day: green for a
 *  buy, red for a sell. */
function EquityCurves({ points, labels, peloton, unit, trades }: {
  points: BenchPoint[]
  labels: string[]
  peloton: BenchPoint[][] | null
  unit: "usd" | "sats"
  trades: BenchTrade[]
}) {
  const rows = React.useMemo(() => {
    const byTime = new Map<number, BenchTrade>()
    for (const trade of trades) byTime.set(trade.time, trade)
    return points.map((point, index) => {
      const row: Record<string, unknown> = {
        date: new Date(point.t),
        strategy: unit === "sats" ? point.stratSats : point.stratEquity,
        baseline: unit === "sats" ? point.baseSats : point.baseEquity,
      }
      const trade = byTime.get(point.t)
      if (trade) {
        const marker: Record<string, unknown> = {
          value: unit === "sats" ? point.stratSats : point.stratEquity,
          tag: trade.tag,
          price: trade.price,
        }
        if (trade.side === "BUY") {
          row.buy = marker.value
          row.buyTag = marker.tag
          row.buyPrice = marker.price
        } else {
          row.sell = marker.value
          row.sellTag = marker.tag
          row.sellPrice = marker.price
        }
      }
      // Indexed, not looked up by date: every run shares the same window, so
      // the i-th point of each one is the same day. A run that cannot line up
      // leaves a gap in the band instead of shifting it.
      if (peloton) {
        let low = Number.POSITIVE_INFINITY
        let high = Number.NEGATIVE_INFINITY
        for (const run of peloton) {
          const other = run[index]
          const value = unit === "sats" ? other?.stratSats : other?.stratEquity
          if (typeof value !== "number" || !Number.isFinite(value)) continue
          low = Math.min(low, value)
          high = Math.max(high, value)
        }
        if (Number.isFinite(low) && Number.isFinite(high)) {
          row.othersLow = low
          row.othersHigh = high
        }
      }
      return row
    })
  }, [points, peloton, unit, trades])
  const value = React.useMemo(() => (unit === "sats" ? sats : usd), [unit])
  const axisValue = React.useMemo(() => (unit === "sats" ? formatCompactSats : usd), [unit])
  // Weekly-deposit strategies buy almost every week: 100+ full-size dots merge
  // into a beaded chain that buries the curve, so dense trade sets shrink.
  const dense = trades.length > 40
  const dotRadius = dense ? 2.25 : 4
  const dotOutline = dense ? 0.75 : 1.5
  const tooltipRows = React.useCallback(
    (point: Record<string, unknown>) => {
      const rows = [
        { color: "var(--accent)", label: "Strategy", value: value(Number(point.strategy)) },
        { color: "var(--data)", label: "Baseline", value: value(Number(point.baseline)) },
      ]
      if (typeof point.buyPrice === "number") {
        rows.push({ color: "var(--positive)", label: `Buy · ${String(point.buyTag ?? "")}`, value: usd(point.buyPrice) })
      }
      if (typeof point.sellPrice === "number") {
        rows.push({ color: "var(--danger)", label: `Sell · ${String(point.sellTag ?? "")}`, value: usd(point.sellPrice) })
      }
      return rows
    },
    [value],
  )
  return (
    <div className="mt-3 h-56" aria-hidden>
      <LineChart data={rows} aspectRatio="auto" style={{ height: "100%" }} margin={{ top: 14, right: 8, bottom: 38, left: 62 }} animationDuration={600}>
        <Grid horizontal />
        {peloton ? (
          <Band
            upperKey="othersHigh"
            lowerKey="othersLow"
            fill="var(--fg-soft)"
            fillOpacity={0.08}
            stroke="transparent"
            strokeWidth={0}
            showInTooltip={false}
          />
        ) : null}
        <Line dataKey="baseline" stroke="var(--data)" strokeWidth={2.5} fadeEdges={false} />
        <Line dataKey="strategy" stroke="var(--accent)" strokeWidth={2.5} fadeEdges={false} />
        <Scatter
          dataKey="buy"
          fill="var(--positive)"
          radius={dotRadius}
          strokeWidth={0}
          outlineWidth={dotOutline}
          outlineColor="var(--chart-background)"
          fadeOnHover={false}
          showActiveHighlight={false}
        />
        <Scatter
          dataKey="sell"
          fill="var(--danger)"
          radius={dotRadius}
          strokeWidth={0}
          outlineWidth={dotOutline}
          outlineColor="var(--chart-background)"
          fadeOnHover={false}
          showActiveHighlight={false}
        />
        <YAxis numTicks={4} formatValue={axisValue} />
        <XAxis numTicks={5} labels={labels} labelClassName="text-[10px]" />
        <ChartTooltip rows={tooltipRows} dotSize={4} />
      </LineChart>
    </div>
  )
}

/** The gap itself, signed, on its own axis: green while the strategy is ahead.
 *  The hidden `Line` is what registers the series with the y-domain and the
 *  tooltip, since `ProfitLossLine` never drives either. */
function GapCurves({ points, labels, baselineName }: { points: BenchPoint[]; labels: string[]; baselineName: string }) {
  const data = React.useMemo(
    () => points.map((point) => ({ date: new Date(point.t), gap: point.stratEquity - point.baseEquity })),
    [points],
  )
  const rows = React.useCallback(
    (point: Record<string, unknown>) => {
      const value = Number(point.gap)
      return [{ color: profitLossColor(value), label: `Gap to ${baselineName}`, value: formatSignedUsd(value) }]
    },
    [baselineName],
  )
  return (
    <div className="mt-3 h-36" aria-hidden>
      <LineChart data={data} aspectRatio="auto" style={{ height: "100%" }} margin={{ top: 10, right: 8, bottom: 32, left: 58 }} animationDuration={600}>
        <Grid horizontal highlightRowValues={[0]} />
        <Line dataKey="gap" stroke="transparent" strokeWidth={0} showHighlight={false} fadeEdges={false} />
        <ProfitLossLine dataKey="gap" strokeWidth={2} />
        <YAxis numTicks={3} formatValue={formatSignedUsd} />
        <XAxis numTicks={5} labels={labels} labelClassName="text-[10px]" />
        <ChartTooltip rows={rows} dotSize={4} />
      </LineChart>
    </div>
  )
}

/** The final equity split into money you paid in, money the market added, and
 *  what trading cost. A waterfall, because the point is that three bars land on
 *  the fourth: the number in the table. */
function GapSplit({ result }: { result: BenchResult }) {
  const split = React.useMemo(() => splitOutcome(result), [result])
  const rows = React.useMemo(
    () =>
      split
        ? waterfallData(
            [
              { label: "Paid in", value: split.paidIn, total: true },
              { label: "Market", value: split.market },
              { label: "Fees", value: -split.fees },
              { label: "Final", value: split.final, total: true },
            ],
            { colors: { total: "var(--fg-soft)", increase: "var(--positive)", decrease: "var(--danger)" } },
          )
        : [],
    [split],
  )

  if (!split) {
    return <p className="typo-label-02-regular mt-3 text-fg-soft">There is no equity result to split on this window.</p>
  }

  return (
    <>
      <div className="mt-3 h-44" aria-hidden>
        <BarChart
          className="h-full"
          data={rows}
          xDataKey="label"
          aspectRatio="auto"
          margin={{ top: 12, right: 8, bottom: 42, left: 56 }}
          barGap={0.5}
          animationDuration={600}
        >
          <Grid horizontal highlightRowValues={[0]} />
          <Bar baseKey="waterfallStart" dataKey="waterfallEnd" colorKey="waterfallColor" lineCap={2} />
          <YAxis numTicks={3} formatValue={usd} />
          <BarXAxis />
          <ChartTooltip
            dotColor={(point) => String(point.waterfallColor)}
            rows={(point) => {
              const end = Number(point.waterfallEnd)
              const start = Number(point.waterfallStart)
              const color = String(point.waterfallColor)
              return point.waterfallKind === "total"
                ? [{ color, label: "Equity", value: usd(end) }]
                : [{ color, label: "Change", value: formatSignedUsd(end - start) }]
            }}
          />
        </BarChart>
      </div>
      <p className="sr-only">
        Paid in {usd(split.paidIn)}, market {formatSignedUsd(split.market)}, fees -{usd(split.fees)}, final{" "}
        {usd(split.final)}.
      </p>
    </>
  )
}

function Lab({ result, grid, axes, best, metric, setMetric, baselineName, params, setParam }: {
  result: NonNullable<ReturnType<typeof runBench>>
  grid: number[][]
  axes: { xs: number[]; ys: number[]; axName: string; ayName: string; axDisplay: string; ayDisplay: string }
  best: { v: number; x: number; y: number } | null
  metric: "sats" | "equity"
  setMetric: (m: "sats" | "equity") => void
  baselineName: string
  params: ParamValues
  setParam: (name: string, v: number | string | boolean) => void
}) {
  const s = result.stats
  const cell = (xv: number, yv: number) => {
    const v = grid[axes.ys.indexOf(yv)]?.[axes.xs.indexOf(xv)]
    return typeof v === "number" && Number.isFinite(v) ? v : NaN
  }
  // The grid seen as distributions: one box per row, over the six runs that
  // share its y value. The table quotes each cell; this says whether the row
  // survives a change of x or whether the whole row is one lucky combination.
  const spread = React.useMemo<SpreadRow[]>(() => {
    const samples = axes.ys.flatMap<SpreadSample>((yv, y) => {
      const values = (grid[y] ?? []).filter((v) => Number.isFinite(v))
      return values.length >= 2 ? [{ label: String(yv), at: yv, values }] : []
    })
    if (samples.length < 2) return []
    return boxPlotData(samples).map((row) => ({
      ...row,
      boxColor: row.boxMedian >= 0 ? "var(--positive-tint)" : "var(--danger-tint)",
    }))
  }, [grid, axes.ys])
  return (
    <div className="mt-3 rounded-3xl bg-surface-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="typo-label-02-semibold text-fg-loud">Try neighbouring settings</h2>
          <p className="typo-label-01-regular mt-1 text-fg-soft">
            Each cell re-runs the whole backtest on the same window. Click or tap a cell to load its settings.
          </p>
        </div>
        <Choice
          label="Measured in"
          value={metric}
          options={[
            { value: "sats", label: "Sats alpha" },
            { value: "equity", label: "Equity alpha" },
          ]}
          onChange={(v) => setMetric(v as "sats" | "equity")}
        />
      </div>

      {best && best.v > 0.05 ? (
        <p className="typo-label-02-medium mt-3 text-fg-normal">
          Best here: {axes.axDisplay} {axes.xs[best.x]} · {axes.ayDisplay} {axes.ys[best.y]},{" "}
          <span className="text-positive-strong">{formatSignedPct(best.v, 1)}</span>
        </p>
      ) : best ? (
        <p className="typo-label-02-medium mt-3 text-fg-normal">
          No setting beats the baseline on this window. Try a wider window or other periods.
        </p>
      ) : null}

      <div className="mt-3 overflow-x-auto">
        <table className="border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="typo-label-01-regular w-16 pr-1 text-right align-bottom font-normal text-fg-soft">
                {axes.ayDisplay} (rows) / {axes.axDisplay} (columns)
              </th>
              {axes.xs.map((xv) => (
                <th key={xv} className="typo-label-01-medium px-1 pb-1 text-center font-medium text-fg-soft tabular-nums">
                  {xv}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {axes.ys.map((yv) => (
              <tr key={yv}>
                <th className="typo-label-01-medium pr-1 text-right font-medium text-fg-soft tabular-nums">{yv}</th>
                {axes.xs.map((xv) => {
                  const v = cell(xv, yv)
                  const active = Number(params[axes.axName]) === xv && Number(params[axes.ayName]) === yv
                  const isBest = best && best.x === axes.xs.indexOf(xv) && best.y === axes.ys.indexOf(yv)
                  return (
                    <td key={xv}>
                      <button
                        type="button"
                        onClick={() => {
                          setParam(axes.axName, xv)
                          setParam(axes.ayName, yv)
                        }}
                        aria-label={`${axes.axDisplay} ${xv}, ${axes.ayDisplay} ${yv}: ${
                          Number.isFinite(v) ? `${formatSignedPct(v, 1)} vs baseline` : "not a valid combination"
                        }`}
                        aria-pressed={active}
                        className={`typo-label-01-medium h-11 w-12 rounded-xl px-1 tabular-nums outline-none transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus sm:w-16 sm:px-2 ${
                          active
                            ? "bg-accent text-accent-on"
                            : !Number.isFinite(v)
                              ? "bg-surface-soft text-fg-disable"
                              : v > 0
                                ? "bg-positive-tint text-positive-strong"
                                : v < 0
                                  ? "bg-danger-soft text-danger-strong"
                                  : "bg-surface-soft text-fg-normal"
                        } ${isBest && !active ? "ring-1 ring-focus" : ""}`}
                      >
                        {Number.isFinite(v) ? formatSignedPct(v, 1).replace("%", "") : "—"}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="typo-label-01-regular mt-2 text-fg-soft">
        Green means the strategy beat {baselineName} over {formatCount(s.days)} days, measured in{" "}
        {metric === "sats" ? "Sats alpha" : "Equity alpha"}. In-sample result, not a prediction.
      </p>

      <Spread rows={spread} axDisplay={axes.axDisplay} ayDisplay={axes.ayDisplay} metric={metric} />
    </div>
  )
}

type SpreadSample = { label: string; at: number; values: number[] }
type SpreadRow = BoxPlotRow<SpreadSample> & { boxColor: string }

/** The parameter grid as a distribution per row: the same 36 backtests, read
 *  as "can this setting be trusted?" instead of "which cell is best?". */
function Spread({ rows, axDisplay, ayDisplay, metric }: {
  rows: SpreadRow[]
  axDisplay: string
  ayDisplay: string
  metric: "sats" | "equity"
}) {
  if (rows.length < 2) return null
  // Sats alpha saturates at −100% the moment a strategy exits to fiat, so a
  // whole grid can read one number. A box plot of six identical values is a
  // line on the axis: say what happened instead of drawing nothing.
  const spread = rows.some((row) => Number.isFinite(row.boxMax - row.boxMin) && row.boxMax - row.boxMin >= 0.05)
  const distinct = new Set(rows.map((row) => (Number.isFinite(row.boxMedian) ? row.boxMedian.toFixed(3) : "-")))
  const single = distinct.size === 1 && Number.isFinite(rows[0].boxMedian) ? rows[0].boxMedian : null
  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="typo-label-02-semibold text-fg-loud">Spread across {axDisplay}</h3>
        {spread ? <p className="typo-label-01-regular text-fg-soft">One box per {ayDisplay}</p> : null}
      </div>
      {spread ? (
        <>
          <div className="mt-3 h-44" aria-hidden>
            <BarChart
              className="h-full"
              data={rows}
              xDataKey="label"
              aspectRatio="auto"
              margin={{ top: 10, right: 8, bottom: 34, left: 52 }}
              barGap={0.68}
              animationDuration={600}
            >
              <Grid horizontal highlightRowValues={[0]} />
              <BarWhisker lowKey="boxMin" highKey="boxMax" outliersKey="boxOutliers" stroke="var(--fg-soft)" />
              <Bar baseKey="boxQ1" dataKey="boxQ3" colorKey="boxColor" lineCap={4} />
              <BarTick valueKey="boxMedian" stroke="var(--fg-loud)" />
              <YAxis numTicks={4} formatValue={(v) => formatSignedPct(v, 1)} />
              <BarXAxis />
              <ChartTooltip
                dotColor={(point) => String(point.boxColor)}
                rows={(point) => [
                  {
                    color: "var(--chart-foreground)",
                    label: "Median",
                    value: formatSignedPct(Number(point.boxMedian), 1),
                  },
                  {
                    color: String(point.boxColor),
                    label: "Middle half",
                    value: `${formatSignedPct(Number(point.boxQ1), 1)} – ${formatSignedPct(Number(point.boxQ3), 1)}`,
                  },
                  {
                    color: "var(--fg-soft)",
                    label: `Rest · ${Number(point.boxCount)} runs`,
                    value: `${formatSignedPct(Number(point.boxMin), 1)} – ${formatSignedPct(Number(point.boxMax), 1)}`,
                  },
                ]}
              />
            </BarChart>
          </div>
          <p className="typo-label-01-regular mt-1 text-fg-soft">
            Each box is the middle half of the runs at one {ayDisplay}, across every {axDisplay},{" "}
            {metric === "sats" ? "in sats alpha" : "in equity alpha"}; the line across it is the median, the whiskers
            the rest. A box clear of zero is robust, a box straddling it is a coin toss.
          </p>
          <p className="sr-only">
            {rows
              .map(
                (row) =>
                  `${ayDisplay} ${row.label}: median ${formatSignedPct(row.boxMedian, 1)}, middle half ${formatSignedPct(
                    row.boxQ1,
                    1,
                  )} to ${formatSignedPct(row.boxQ3, 1)}, range ${formatSignedPct(row.boxMin, 1)} to ${formatSignedPct(
                    row.boxMax,
                    1,
                  )}.`,
              )
              .join(" ")}
          </p>
        </>
      ) : (
        <p className="typo-label-02-regular mt-3 text-fg-normal">
          {single === null
            ? `Every row collapses to one value, so there is nothing to spread.`
            : `Every neighbouring setting lands on ${formatSignedPct(single, 1)} ${
                metric === "sats" ? "in sats alpha" : "in equity alpha"
              }: the boxes would be one line.`}{" "}
          {metric === "sats"
            ? "Sats alpha can only read −100% once a strategy exits to fiat. Switch to Equity alpha to compare the dollars."
            : "Switch to Sats alpha to compare the BTC stacked."}
        </p>
      )}
    </section>
  )
}
