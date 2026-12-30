"use client"

import * as React from "react"
import { Check, Database, RefreshCw, TriangleAlert, TrendingDown, TrendingUp, Wallet } from "lucide-react"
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
import { cachedBenchCandles, loadBenchCandles, type BenchCacheEntry } from "@/lib/bench/cache"
import { SLIPPAGE_BPS, SLIPPAGE_RATE } from "@/lib/bench/assumptions"
import { describeProvenance, needsDayRevalidate } from "@/lib/bench/provenance"
import { loadAutoRefresh, saveAutoRefresh } from "@/lib/bench/preferences"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { InfoTip } from "@/components/ui/info-tip"
import { Loading } from "@/components/ui/loading"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StrategyGuide } from "./StrategyGuide"
import { StrategyLab } from "./StrategyLab"
import { DateRangeField } from "./DateRangeField"
import { buildCurveData } from "@/lib/bench/curve"
import { useIsomorphicLayoutEffect, useReducedMotion } from "@/hooks/use-chart-motion"
import { BenchSample } from "./BenchSample"
import { splitOutcome } from "@/lib/bench/decompose"
import {
  runBench,
  type BenchPoint,
  type BenchResult,
  type BenchTrade,
  type Ohlc,
} from "@/lib/bench/engine"
import {
  buildStrategy,
  defaultParams,
  describeStrategy,
  StrategyBuildError,
  type ParamSpec,
  type ParamValues,
  type Strategy,
  type StrategyDesc,
} from "@/lib/bench/strategies"
import { isNoisyPlan, moneyPlan, type ContributionMode } from "@/lib/bench/money"
import {
  candleDayRange,
  dayKey,
  defaultDateRange,
  skippedWarmupDays,
  windowBounds,
  windowStartIndex,
  type DateRange,
} from "@/lib/bench/windows"
import { RUN_CHART_MS, RUN_LAND, RUN_STEP, runStepDelay, type LandingBeat } from "@/lib/bench/reveal"
import { DuelStage } from "./DuelStage"
import {
  buildField,
  contributionFor,
  defaultProfileRuns,
  evaluateGrid,
  gridAxes as computeGridAxes,
  resultEndsInCash,
  runSelection,
  resolveWindow,
  sidebarProfiles,
  type AlignedRun,
  type ProfileRun,
  type RunInputs,
} from "@/lib/bench/run"
import { formatCompactSats, formatMdd, formatSats, formatSignedPct, formatSignedUsd, formatUsd } from "@/lib/bench/format"
import { formatDate, formatDay } from "@/lib/chart-format"
import { formatCount, plural } from "@/lib/locale"
import { Slider } from "./Slider"
import { cn } from "@/lib/utils"

type Status = "loading" | "ready" | "error"
type Pane = "money" | "results"
type LoadMode = "initial" | "revalidate" | "refresh"

/** Same series, field for field: an automatic revalidation that returned the
 *  same candles keeps the previous array so derived runs do not recompute. */
function sameCandles(a: readonly Ohlc[], b: readonly Ohlc[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!
    const y = b[i]!
    if (x.time !== y.time || x.open !== y.open || x.high !== y.high || x.low !== y.low || x.close !== y.close) {
      return false
    }
  }
  return true
}

const EMPTY_RANGE: DateRange = { start: "", end: "" }
const NO_CANDLES: Ohlc[] = []

const shortDay = (t: number) => formatDate(t, { month: "short", day: "numeric", year: "numeric" })
const DAY_OPTIONS: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }
const selectedDay = (day: string) => formatDay(day, DAY_OPTIONS)

/** Requested vs actually simulated window, shown above the results. The
 *  strategy's indicator warmup can push the first simulated day later. */
function WindowSummary({ result, selectedRange }: { result: BenchResult; selectedRange: DateRange }) {
  const first = result.points[0]?.t
  const last = result.points.at(-1)?.t
  if (first === undefined || last === undefined) return null
  const skipped = skippedWarmupDays(selectedRange.start, first)
  return (
    <div className="mt-3 flex flex-wrap items-start gap-x-8 gap-y-2 rounded-2xl border border-border-soft bg-surface-soft px-4 py-3">
      <div>
        <p className="flex items-center gap-1 typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
          Selected
          <InfoTip label="Selected period">The UTC date range chosen in Set up.</InfoTip>
        </p>
        <p className="mt-1 typo-label-02-medium tabular-nums text-fg-loud">
          {selectedDay(selectedRange.start)} → {selectedDay(selectedRange.end)}
        </p>
      </div>
      <div>
        <p className="flex items-center gap-1 typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
          Simulated
          <InfoTip label="Simulated period">
            The days actually evaluated: the run starts after the strategy's indicator warmup and ends on the selected
            end date.
          </InfoTip>
        </p>
        <p className="mt-1 typo-label-02-medium tabular-nums text-fg-loud">
          {shortDay(first)} → {shortDay(last)} <span className="text-fg-normal">· {formatCount(result.stats.days)} days</span>
        </p>
      </div>
      <div>
        <p className="flex items-center gap-1 typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
          Warmup skipped
          <InfoTip label="Warmup skipped">
            Calendar days between the selected start and the first simulated day, used only to warm up the indicators.
          </InfoTip>
        </p>
        <p className="mt-1 typo-label-02-medium tabular-nums text-fg-loud">
          {formatCount(skipped)} {plural(skipped, "day")}
        </p>
      </div>
    </div>
  )
}

const usd = formatUsd
const sats = formatSats

/** Hidden until its run-scene step; then animated, or plain visible when the
 *  scene was cut short (skip or reduced motion). */
function revealClass(shown: boolean, instant: boolean, animation: string): string {
  if (!shown) return "opacity-0"
  return instant ? "" : animation
}

/** One beat of the results landing ([[src/lib/bench/reveal.ts#RUN_LAND]]) as
 *  custom properties for the `bench-land` keyframe; nothing when the scene was
 *  cut short (skip or reduced motion), which shows the block flat. */
function landStyle(instant: boolean, beat: LandingBeat): React.CSSProperties | undefined {
  if (instant) return undefined
  return {
    "--bench-land-delay": `${beat.at}ms`,
    "--bench-land-ms": `${beat.ms}ms`,
    "--bench-land-y": `${beat.y}px`,
  } as React.CSSProperties
}

type DuelTone = "positive" | "danger" | "neutral"

/** The verdict pill the duel settles on when the race reaches the finish. */
function duelOutcome(result: BenchResult, baselineName: string): { label: string; tone: DuelTone } {
  const s = result.stats
  const endsInCash = resultEndsInCash(result)
  const neverBought = result.trades.length === 0
  const tied = !Number.isFinite(s.satsAlpha) || Math.abs(s.satsAlpha) < 0.05
  const won = s.satsAlpha > 0
  if (neverBought) return { label: "Never bought", tone: "danger" }
  if (endsInCash) {
    // Ending in cash is a state, not a defeat: the dollar result is the verdict.
    const a = s.equityAlpha
    return {
      tone: "neutral",
      label:
        Number.isFinite(a) && Math.abs(a) >= 0.05
          ? `In cash · ${a > 0 ? "beat" : "lagged"} ${baselineName} by ${formatSignedPct(Math.abs(a), 1).replace("+", "")} in dollars`
          : "In cash · level with the baseline in dollars",
    }
  }
  if (tied) return { label: "Dead heat", tone: "neutral" }
  return won
    ? { label: `Beat ${baselineName}`, tone: "positive" }
    : { label: `Lagged ${baselineName}`, tone: "danger" }
}

const MemoStrategyGuide = React.memo(StrategyGuide)
const MemoMoneyFields = React.memo(MoneyFields)
const MemoStrategyParams = React.memo(StrategyParams)
const MemoStrategyLab = React.memo(StrategyLab)

/** The bench as a one-column Workbench: the strategy switcher sits at the top,
 *  then the full-width Set up section, then Curves & data (the live Rule lab and
 *  the results revealed below it by Run the backtest). No sidebar, stepper or
 *  empty pane. Header and page chrome live in AppShell; this stays mounted
 *  (hidden) across tab switches so its state survives. Data loads lazily on
 *  first activation. */
export function BenchBody() {
  const [status, setStatus] = React.useState<Status>("loading")
  const [dataInfo, setDataInfo] = React.useState<BenchCacheEntry | null>(null)
  const [refreshing, setRefreshing] = React.useState(false)
  const [refreshError, setRefreshError] = React.useState<string | null>(null)
  const [autoRefresh, setAutoRefreshState] = React.useState(true)
  const [retry, setRetry] = React.useState<{ delay: number } | null>(null)
  const [dataNotice, setDataNotice] = React.useState("")
  const dataInfoRef = React.useRef<BenchCacheEntry | null>(null)
  const candles = dataInfo?.candles ?? NO_CANDLES
  const source = dataInfo?.source ?? null
  const [strategyId, setStrategyId] = React.useState("MA_CROSS")
  const [params, setParams] = React.useState<ParamValues>(() => defaultParams(describeStrategy("MA_CROSS")))
  const [mode, setMode] = React.useState<ContributionMode>("weekly")
  const [feeBps, setFeeBpsState] = React.useState(10)
  const [dca, setDcaState] = React.useState(50)
  const [capital, setCapitalState] = React.useState(1000)
  const [dateRange, setDateRange] = React.useState<DateRange | null>(null)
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
  // Run scene: pressing Run plays the duel on the equity chart (`scene ===
  // "duel"`), which then stays as the results hero while the ledger cascade
  // reveals under it (`scene === "handoff"`, steps RUN_STEP) until settled.
  // `instant` marks results already in their final form (skip or reduced
  // motion) so blocks mount without reveal classes; `duelKey` remounts the
  // duel for each play.
  const [pane, setPane] = React.useState<Pane>("money")
  const [scene, setScene] = React.useState<"duel" | "handoff" | "done">("done")
  const [runStep, setRunStep] = React.useState<number>(RUN_STEP.done)
  const [instant, setInstant] = React.useState(true)
  const [duelKey, setDuelKey] = React.useState(0)
  const [labSeen, setLabSeen] = React.useState(false)
  const [labReveal, setLabReveal] = React.useState(false)
  const profilesTitleRef = React.useRef<HTMLHeadingElement | null>(null)
  const setupRef = React.useRef<HTMLElement | null>(null)
  const resultsRef = React.useRef<HTMLDivElement | null>(null)
  const resultsHeadingRef = React.useRef<HTMLHeadingElement | null>(null)
  const prevPane = React.useRef<Pane>(pane)
  // Live: flipping the OS setting mid-scene cuts the scene to its end.
  const reduce = useReducedMotion()

  // Glide: one shared accent tint slides between the cards of the horizontal
  // strategy switcher. Cards are measured against the relative grid; a hidden
  // bench (`hidden` in AppShell) measures 0, so nothing paints until visible.
  const activeProfileId = strategyId
  const profileListRef = React.useRef<HTMLDivElement | null>(null)
  const profileRowRefs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const [pill, setPill] = React.useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [pillReady, setPillReady] = React.useState(false)

  const measurePill = React.useCallback(() => {
    const row = activeProfileId ? profileRowRefs.current[activeProfileId] : null
    if (!row || row.offsetWidth === 0) {
      setPill(null)
      return
    }
    setPill((prev) => {
      const next = { left: row.offsetLeft, top: row.offsetTop, width: row.offsetWidth, height: row.offsetHeight }
      return prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
        ? prev
        : next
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

  // Running the backtest reveals the results under the live Rule lab; move
  // focus and scroll to that new section once it has painted.
  React.useEffect(() => {
    if (prevPane.current === pane) return
    prevPane.current = pane
    if (pane !== "results") return
    const frame = requestAnimationFrame(() => {
      resultsHeadingRef.current?.focus({ preventScroll: true })
      resultsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
    })
    return () => cancelAnimationFrame(frame)
  }, [pane, reduce])

  const desc = describeStrategy(strategyId)

  // Restore the persisted auto-refresh preference after mount so SSR and the
  // first client paint agree; storage is optional and falls back to on.
  React.useEffect(() => {
    setAutoRefreshState(loadAutoRefresh())
  }, [])

  const setAutoRefresh = React.useCallback((next: boolean) => {
    setAutoRefreshState(next)
    saveAutoRefresh(next)
    setRetry(null)
  }, [])

  const refreshingRef = React.useRef(false)
  const applyEntry = React.useCallback((next: BenchCacheEntry, announce = false) => {
    const prev = dataInfoRef.current
    const same = prev !== null && prev.source === next.source && sameCandles(prev.candles, next.candles)
    const applied = same && prev ? { ...next, candles: prev.candles } : next
    dataInfoRef.current = applied
    setDataInfo(applied)
    if (announce && !same) {
      setDataNotice(`Price data updated · ${describeProvenance(applied).detail}`)
    }
  }, [])

  const load = React.useCallback(async (signal?: AbortSignal, mode: LoadMode = "initial") => {
    if (mode === "initial") {
      const hit = cachedBenchCandles()
      if (hit) {
        applyEntry(hit)
        setStatus("ready")
        return
      }
      setStatus("loading")
    } else {
      if (refreshingRef.current) return
      refreshingRef.current = true
      setRefreshing(true)
      if (mode === "refresh") setRefreshError(null)
    }
    const retryAfterFailure = () => {
      setRetry((current) => ({ delay: Math.min(300_000, current ? current.delay * 2 : 60_000) }))
    }
    try {
      const res = await loadBenchCandles(
        signal,
        mode === "refresh" ? { refresh: true } : mode === "revalidate" ? { revalidate: true } : undefined,
      )
      if (signal?.aborted) return
      if (!res) {
        if (mode === "initial") setStatus("error")
        else if (mode === "refresh") {
          setRefreshError("Couldn't refresh the price history. Showing the last loaded data.")
        } else {
          retryAfterFailure()
        }
        return
      }
      applyEntry(res, mode !== "initial")
      if (mode === "initial") setStatus("ready")
      else setRetry(null)
    } catch {
      if (signal?.aborted) return
      if (mode === "initial") setStatus("error")
      else if (mode === "refresh") {
        setRefreshError("Couldn't refresh the price history. Showing the last loaded data.")
      } else {
        retryAfterFailure()
      }
    } finally {
      if (mode !== "initial") {
        refreshingRef.current = false
        setRefreshing(false)
      }
    }
  }, [applyEntry])

  const refreshData = React.useCallback(() => {
    void load(undefined, "refresh")
  }, [load])

  const started = React.useRef(false)
  React.useEffect(() => {
    if (started.current) return
    started.current = true
    const ctrl = new AbortController()
    void load(ctrl.signal)
    return () => ctrl.abort()
  }, [load])

  // Event-driven revalidation: never on a short timer. Once the workbench is
  // showing data, re-check when it returns to the foreground after the memory
  // cache (30 min) expired or after the payload crossed a UTC day, and at the
  // UTC midnight that closes the next daily candle. Results and controls stay
  // in place; only the data and its provenance line swap. Pausing auto-refresh
  // disables both triggers; the manual Refresh data button always works.
  React.useEffect(() => {
    if (!autoRefresh || status !== "ready" || !dataInfo) return
    const check = () => {
      if (document.visibilityState !== "visible") return
      if (!cachedBenchCandles() || needsDayRevalidate(dataInfo)) void load(undefined, "revalidate")
    }
    check()
    document.addEventListener("visibilitychange", check)
    return () => document.removeEventListener("visibilitychange", check)
  }, [autoRefresh, status, dataInfo, load])

  React.useEffect(() => {
    if (!autoRefresh || status !== "ready" || !dataInfo) return
    let timer = 0
    const schedule = () => {
      const now = new Date()
      const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") void load(undefined, "revalidate")
        schedule()
      }, Math.max(1000, nextMidnight - Date.now()))
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [autoRefresh, status, dataInfo, load])

  // Bounded retry after a failed automatic revalidation: 1 min, then doubling
  // up to 5 min. Never loops faster, stops while auto-refresh is paused, and
  // clears as soon as a revalidation succeeds.
  React.useEffect(() => {
    if (!autoRefresh || status !== "ready" || !retry) return
    const id = window.setTimeout(() => {
      if (document.visibilityState === "visible") void load(undefined, "revalidate")
      else setRetry(null)
    }, retry.delay)
    return () => window.clearTimeout(id)
  }, [autoRefresh, status, retry, load])

  // The shell hides this pane with `hidden` instead of unmounting it.
  const rootRef = React.useRef<HTMLDivElement | null>(null)

  const moneyEpoch = React.useRef(0)
  const paramEpoch = React.useRef(0)
  const [moneyReset, setMoneyReset] = React.useState(0)
  const [paramReset, setParamReset] = React.useState(0)
  const latestMoney = React.useRef({ feeBps: 10, dca: 50, capital: 1000 })
  const latestParams = React.useRef(params)

  const transitionNumber = React.useCallback(
    (setter: React.Dispatch<React.SetStateAction<number>>, epoch: React.MutableRefObject<number>, value: number) => {
      const token = epoch.current
      React.startTransition(() => setter((prev) => (token === epoch.current ? value : prev)))
    },
    [],
  )

  // Slider moves are urgent in the control's own draft state (Slider.tsx) and
  // reach the workbench on a transition, so a drag never blocks the thumb.
  const setDca = React.useCallback(
    (v: number) => {
      latestMoney.current.dca = v
      transitionNumber(setDcaState, moneyEpoch, v)
    },
    [transitionNumber],
  )
  const setCapital = React.useCallback(
    (v: number) => {
      latestMoney.current.capital = v
      transitionNumber(setCapitalState, moneyEpoch, v)
    },
    [transitionNumber],
  )
  const setFeeBps = React.useCallback(
    (v: number) => {
      latestMoney.current.feeBps = v
      transitionNumber(setFeeBpsState, moneyEpoch, v)
    },
    [transitionNumber],
  )

  const setParam = React.useCallback((name: string, v: number | string | boolean) => {
    latestParams.current = { ...latestParams.current, [name]: v }
    const token = paramEpoch.current
    React.startTransition(() => setParams((p) => (token === paramEpoch.current ? { ...p, [name]: v } : p)))
  }, [])

  const resetMoney = () => {
    moneyEpoch.current++
    latestMoney.current = { feeBps: 10, dca: 50, capital: 1000 }
    setMoneyReset((n) => n + 1)
    setMode("weekly")
    setFeeBpsState(10)
    setDcaState(50)
    setCapitalState(1000)
    setDateRange(null)
  }

  const selectProfile = (id: string) => {
    if (id !== strategyId) {
      paramEpoch.current++
      const defaults = defaultParams(describeStrategy(id))
      latestParams.current = defaults
      setParamReset((n) => n + 1)
      setStrategyId(id)
      setParams(defaults)
      // A new profile re-picks the unit; a run ending in cash opens on dollars.
      metricChoice.current = "auto"
      const next = profiles.find((p) => p.desc.id === id)
      if (next?.endsInCash) setCurveUnit("usd")
    }
    setPane("money")
  }

  const restart = () => {
    paramEpoch.current++
    const defaults = defaultParams(describeStrategy("MA_CROSS"))
    latestParams.current = defaults
    setParamReset((n) => n + 1)
    setStrategyId("MA_CROSS")
    setParams(defaults)
    resetMoney()
    setPane("money")
    requestAnimationFrame(() => profilesTitleRef.current?.focus({ preventScroll: true }))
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

  // One shared date range for the hero AND every card: full candle array in,
  // explicit UTC start/end days out. The calendar bounds come from the loaded
  // series, and pre-range candles only warm indicators.
  const calendar = React.useMemo(() => candleDayRange(candles), [candles])
  const fallbackRange = React.useMemo(() => defaultDateRange(candles), [candles])
  const activeRange = dateRange ?? fallbackRange ?? EMPTY_RANGE

  /** The money half of a run, shared by the hero and every card. */
  const moneyCfg = React.useMemo(
    () => ({
      initialCapital: plan.initialCapital,
      weeklyDCA: plan.weeklyDCA,
      feeRate: feeBps / 10_000,
      slippageRate: SLIPPAGE_RATE,
      baseline: plan.baseline,
    }),
    [plan, feeBps],
  )

  const inputs = React.useMemo<RunInputs>(
    () => ({ candles, range: activeRange, money: moneyCfg }),
    [candles, activeRange, moneyCfg],
  )
  const deferredInputs = React.useDeferredValue(inputs)
  const deferredParams = React.useDeferredValue(params)

  /** The other profiles at their defaults, computed once per money/window
   *  change and reused by the strategy switcher and the envelope band. */
  const defaultsFor = deferredInputs.candles.length === 0 ? inputs : deferredInputs
  const defaultProfiles = React.useMemo(() => defaultProfileRuns(defaultsFor), [defaultsFor])

  /** The selected profile runs once with its own parameters; the results pane
   *  and its strategy card both read the same outcome. */
  const scrollToSetup = React.useCallback(() => {
    setupRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
  }, [reduce])

  const selection = React.useMemo(
    () => runSelection(defaultsFor, desc, deferredParams, undefined),
    [defaultsFor, desc, deferredParams],
  )
  const result = selection.result

  // The rule chart annotates the exact engine run the results pane reads, so
  // its fills, window and stats cannot drift from the production backtest. Its
  // input is a deferred snapshot: the chart is an annotation, so the `fill`
  // path may catch up a frame later while the controls stay synchronous.
  const chartInput = React.useMemo(
    () => ({ built, result, params }),
    [built, result, params],
  )
  const deferredChartInput = React.useDeferredValue(chartInput)
  const curveData = React.useMemo(() => {
    // The deferred snapshot keeps slider drags smooth, but on the first load it
    // still carries the empty pre-data result; use the fresh input then so the
    // Rule lab mounts with the content instead of a shorter fallback that grows
    // a beat later and shifts the page.
    const chart = deferredChartInput.result ? deferredChartInput : chartInput
    if (!chart.built || !chart.result || !chart.result.ok || candles.length === 0 || source === null) return null
    try {
      return buildCurveData({
        candles,
        source,
        desc,
        params: chart.params,
        result: chart.result.value,
      })
    } catch {
      return null
    }
  }, [deferredChartInput, chartInput, candles, source, desc])

  /** What the plan really puts in over the simulated date range, from the same
   *  weekly boundaries the engine injects on - so the promise and the run agree. */
  const contributed = React.useMemo(() => {
    const resolved = resolveWindow(candles, activeRange)
    if (!resolved) return null
    const start = windowStartIndex(resolved.bounds, built?.warmup ?? 0)
    return contributionFor(resolved.candles, start, plan)
  }, [candles, activeRange, built, plan])

  const noisy = contributed !== null && isNoisyPlan(plan.initialCapital, contributed.total - plan.initialCapital)

  // A range outside the loaded candles must not stay selected after the data
  // lands or changes; fall back to the default last-two-years range.
  React.useEffect(() => {
    if (!dateRange || candles.length === 0) return
    if (!windowBounds(candles, dateRange)) setDateRange(defaultDateRange(candles))
  }, [candles, dateRange])

  React.useEffect(() => {
    if (metricChoice.current !== "auto" || !result) return
    setMetricState(result.ok && resultEndsInCash(result.value) ? "equity" : "sats")
  }, [result])

  // The strategy cards read the same run as the results: the chosen profile uses
  // the live parameters, the others keep their default runs.
  const profiles = React.useMemo<ProfileRun[]>(
    () => sidebarProfiles(selection, strategyId, defaultProfiles),
    [selection, strategyId, defaultProfiles],
  )

  // The run scene ([[src/lib/bench/reveal.ts]]): pressing Run plays the duel on
  // the equity curves, which then stays while the ledger cascade reveals under
  // it. `busy` is true while any of it is still playing.
  const busy = scene !== "done"

  const stopScene = React.useCallback(() => {
    setScene("done")
    setRunStep(RUN_STEP.done)
    setInstant(true)
  }, [])

  /** Cut the run scene to its final state: every stat visible, settled duel. */
  const skipRun = React.useCallback(() => {
    if (!result?.ok || scene === "done") return
    stopScene()
  }, [result, scene, stopScene])

  /** Run the backtest: the duel plays first; reduced motion lands flat. */
  const startRun = () => {
    const money = latestMoney.current
    const currentPlan = moneyPlan(mode, money.capital, money.dca)
    const currentInputs: RunInputs = {
      candles,
      range: activeRange,
      money: {
        initialCapital: currentPlan.initialCapital,
        weeklyDCA: currentPlan.weeklyDCA,
        feeRate: money.feeBps / 10_000,
        slippageRate: SLIPPAGE_RATE,
        baseline: currentPlan.baseline,
      },
    }
    const current = runSelection(currentInputs, desc, latestParams.current, undefined)
    const value = current.result?.ok ? current.result.value : null
    const canDuel = value !== null && value.points.length > 1 && !reduce
    setTab("ledger")
    setInstant(!canDuel)
    setRunStep(canDuel ? 0 : RUN_STEP.done)
    setDuelKey((k) => k + 1)
    setScene(canDuel ? "duel" : "done")
    setPane("results")
  }

  /** The duel settled: reveal the ledger cascade under the kept duel. */
  const onDuelSettled = React.useCallback(() => {
    if (scene !== "duel") return
    setRunStep(RUN_STEP.verdict)
    setInstant(false)
    setScene("handoff")
  }, [scene])

  /** ▸ replays the duel in place; the ledger cascade follows again. */
  const replayRun = React.useCallback(() => {
    if (!result?.ok || reduce || busy || result.value.points.length < 2) return
    setInstant(false)
    setRunStep(0)
    setDuelKey((k) => k + 1)
    setScene("duel")
  }, [reduce, result, busy])

  const selectTab = (next: "ledger" | "lab") => {
    if (busy) skipRun()
    if (next === "lab") {
      // The box plots reveal once; coming back to the tab mounts them settled.
      setLabReveal(!labSeen)
      setLabSeen(true)
    }
    setTab(next)
  }

  // The results cascade: after the hand-off, each step schedules the next one.
  React.useEffect(() => {
    if (scene !== "handoff" || runStep >= RUN_STEP.done) return
    const id = window.setTimeout(() => {
      const next = Math.min(runStep + 1, RUN_STEP.done)
      setRunStep(next)
      if (next >= RUN_STEP.done) setScene("done")
    }, runStepDelay(runStep))
    return () => window.clearTimeout(id)
  }, [scene, runStep])

  // Reduced motion turning on mid-scene cuts it to the final state.
  React.useEffect(() => {
    if (reduce && busy) skipRun()
  }, [reduce, busy, skipRun])

  // Leaving Results ends any scene in flight.
  React.useEffect(() => {
    if (pane === "results" || !busy) return
    stopScene()
  }, [pane, busy, stopScene])

  // Click anywhere in the result, Escape or the Skip button cuts the scene.
  React.useEffect(() => {
    if (!busy) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      skipRun()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [busy, skipRun])

  // The shell hides this pane with `hidden` instead of unmounting it; a scene
  // in flight when the bench leaves the screen lands on its final state.
  React.useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) skipRun()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [skipRun])

  const grid = React.useMemo(() => {
    // 36 full backtests on the selected window, each floored at its own warmup.
    if (tab !== "lab" || !built) return []
    return evaluateGrid(inputs, desc, params, metric)
  }, [inputs, built, desc, metric, params, tab])

  const gridAxes = React.useMemo(() => computeGridAxes(desc, params), [desc, params])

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
  // parameters, the others from the same default runs the strategy cards read. The
  // band aligns those runs by date to the selected curve, so a later start
  // leaves a gap instead of shifting the series.
  const field = React.useMemo(() => {
    if (!result?.ok) return null
    return buildField(strategyId, result.value, defaultProfiles)
  }, [result, strategyId, defaultProfiles])

  const peloton = field?.peloton ?? null

  const baseline = "DCA"

  // Reveal classes are dropped once the scene has settled: an element that
  // keeps a CSS animation inside the hidden ledger panel would otherwise replay
  // it every time the reader comes back from the Parameter grid tab. The
  // cascade charts freeze their own duration at mount, so this flip is free.
  const flat = instant || scene === "done"

  const results = !built ? (
    <Notice
      title="Fix the parameters"
      body="These parameters do not build a strategy. Go back to the profile and adjust them."
      action={<BackStep onClick={scrollToSetup}>Adjust profile settings</BackStep>}
    />
  ) : !result ? null : !result.ok ? (
      <Notice
        title="Not enough history"
        body={result.error}
        hint="Shorten the periods or pick a longer date range, then run the backtest again."
        action={<BackStep onClick={scrollToSetup}>Change the date range</BackStep>}
      />
    ) : (
      <Tabs
        value={tab}
        onValueChange={(next) => {
          if (next === "ledger" || next === "lab") selectTab(next)
        }}
        className="mt-4 gap-0"
      >
        <TabsList
          aria-label="Benchmark view"
          className="flex h-auto w-full justify-start gap-6 rounded-none border-b border-border-sub bg-transparent p-0"
        >
          <TabsTrigger
            value="ledger"
            className="h-auto flex-none rounded-sm border-0 border-b-2 border-transparent bg-transparent px-0 py-0 pb-2 typo-label-02-medium text-fg-normal hover:bg-transparent hover:text-fg-loud data-selected:border-accent data-selected:bg-transparent data-selected:font-semibold data-selected:text-accent-strong data-selected:shadow-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Curves &amp; metrics
          </TabsTrigger>
          <TabsTrigger
            value="lab"
            className="h-auto flex-none rounded-sm border-0 border-b-2 border-transparent bg-transparent px-0 py-0 pb-2 typo-label-02-medium text-fg-normal hover:bg-transparent hover:text-fg-loud data-selected:border-accent data-selected:bg-transparent data-selected:font-semibold data-selected:text-accent-strong data-selected:shadow-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Parameter grid
          </TabsTrigger>
        </TabsList>
        {/* The ledger stays mounted behind the grid tab so returning to it
            never remounts (and so never replays) the run scene's charts. */}
        <TabsContent value="ledger" keepMounted className="flex-none">
          <Ledger
            baselineName={baseline}
            result={result.value}
            peloton={peloton}
            unit={curveUnit}
            onUnitChange={setCurveUnit}
            step={runStep}
            instant={flat}
            feeBps={feeBps}
            provenance={dataInfo ? describeProvenance(dataInfo).text : null}
          />
        </TabsContent>
        <TabsContent value="lab" keepMounted className="flex-none">
          {tab === "lab" && gridAxes ? (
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
              revealMs={labReveal ? RUN_CHART_MS : 0}
            />
          ) : null}
        </TabsContent>
      </Tabs>
    )

  return (
    <div ref={rootRef} className="mt-8 pb-8">
      <p role="status" aria-live="polite" className="sr-only">
        {dataNotice}
      </p>
      <div className="mb-4">
        <h1 className="typo-heading-02-semibold leading-tight text-fg-loud">Benchmark</h1>
      </div>

      {status === "error" ? (
        <div className="mt-3 flex min-h-[420px] flex-col items-center justify-center gap-2 rounded-3xl bg-surface-white px-6 text-center">
          <p className="typo-label-02-medium leading-snug text-balance text-fg-loud">Couldn't load the benchmark price history.</p>
          <p className="typo-body-02-regular max-w-sm text-fg-normal text-pretty">Check your connection, then retry.</p>
          <Button variant="outline" onClick={() => load()} className="mt-1">
            Retry loading
          </Button>
        </div>
      ) : (
        <Loading loading={status === "loading"} label="Loading benchmark profiles" sample={<BenchSample />}>
        <>
          <section aria-labelledby="profiles-title" className="mt-4 rounded-3xl bg-surface-white p-4 sm:p-5">
            <header>
              <h2
                ref={profilesTitleRef}
                id="profiles-title"
                tabIndex={-1}
                className="typo-label-01-semibold rounded-sm uppercase tracking-[0.08em] text-accent-strong outline-none"
              >
                Profiles
              </h2>
              <p className="mt-1 max-w-prose typo-body-02-regular text-fg-normal text-pretty">
                Select a profile to compare against the baseline. Every figure below reflects this choice. The pill is
                each profile's sats alpha against the baseline, or its equity alpha in dollars when the run ends in
                cash.
              </p>
            </header>
            <Caveat>
              Historical in-sample results. The best setting is selected on this same period, so it can be overfit and is
              not a prediction.
            </Caveat>
            <div ref={profileListRef} className="relative mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {pill && (
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute top-0 left-0 z-0 rounded-2xl border border-accent-border bg-accent-tint",
                    pillReady &&
                      !reduce &&
                      // Profile cards share the row box dimensions, so a transform-only slide keeps the pill in sync.
                      "transition-[transform] duration-[260ms] ease-out motion-reduce:transition-none",
                  )}
                  style={{
                    width: pill.width,
                    height: pill.height,
                    transform: `translate(${pill.left}px, ${pill.top}px)`,
                  }}
                />
              )}
              {profiles.map((profile) => {
                const active = activeProfileId === profile.desc.id
                const alpha = profile.endsInCash ? profile.equityAlpha : profile.satsAlpha
                const hasAlpha = profile.available && alpha !== null && Number.isFinite(alpha)
                const negative = hasAlpha && (alpha as number) < 0
                const startTime = profile.available ? profile.startTime : null
                const delayedStart =
                  startTime !== null && dayKey(startTime) !== activeRange.start ? startTime : null
                const meta = profile.available
                  ? `${delayedStart !== null ? `Starts ${shortDay(delayedStart)} · ` : ""}${
                      profile.endsInCash ? "Ends in cash · " : ""
                    }${
                      profile.trades !== null
                        ? `${formatCount(profile.trades)} ${plural(profile.trades, "trade")}`
                        : "-"
                    }`
                  : (profile.reason ?? (profile.invalidParams ? "Check parameters" : "Unavailable in this date range"))
                return (
                  <Button
                    key={profile.desc.id}
                    ref={(el) => {
                      profileRowRefs.current[profile.desc.id] = el
                    }}
                    type="button"
                    variant="none"
                    size="inline"
                    aria-pressed={active}
                    onClick={() => selectProfile(profile.desc.id)}
                    className={cn(
                      "group relative z-10 flex min-w-0 flex-col items-stretch justify-start gap-2 whitespace-normal rounded-2xl border border-transparent bg-transparent p-3 text-left text-fg-normal transition-[transform] duration-150 active:scale-[0.99] motion-reduce:active:scale-100",
                      !active && "pointer-fine:hover:bg-accent-soft",
                      "focus-visible:ring-2 focus-visible:ring-focus",
                    )}
                  >
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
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
                        <span
                          className={cn(
                            "min-w-0 truncate typo-label-01-semibold uppercase tracking-[0.08em] transition-colors duration-150",
                            active ? "text-accent-strong" : "text-fg-normal",
                          )}
                        >
                          {profile.desc.profile.tag}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "typo-label-01-semibold inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 tabular-nums",
                          !hasAlpha
                            ? "bg-surface-soft text-fg-normal"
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
                        {hasAlpha ? formatSignedPct(alpha as number, 1) : "-"}
                        {hasAlpha ? (
                          <span className="opacity-80">{profile.endsInCash ? "USD" : "sats"}</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="typo-label-02-semibold block text-balance leading-snug text-fg-loud">
                        {profile.desc.name}
                      </span>
                      <span
                        className="typo-label-01-regular mt-0.5 block leading-snug text-pretty text-fg-normal"
                        title={
                          delayedStart !== null
                            ? `Simulated from ${shortDay(delayedStart)} because the indicator warmup starts after ${selectedDay(activeRange.start)}.`
                            : undefined
                        }
                      >
                        {meta}
                      </span>
                    </span>
                  </Button>
                )
              })}
            </div>
          </section>

          <section
            ref={setupRef}
            aria-labelledby="setup-title"
            className="mt-4 min-w-0 scroll-mt-4 rounded-3xl bg-surface-white p-5 sm:p-6 lg:p-8"
          >
            <header className="mb-6">
              <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Set up</p>
              <h2
                id="setup-title"
                className="typo-heading-01-semibold mt-1 rounded-sm text-balance leading-tight text-fg-loud outline-none"
              >
                {desc.name}
              </h2>
              <p className="typo-body-02-regular mt-2 max-w-prose text-fg-normal text-pretty">
                Set what this profile trades with. Both sides receive the same money; only the timing differs.
              </p>
              <MemoStrategyGuide key={desc.id} rule={desc.profile.rule} how={desc.profile.how} />
            </header>
            <MemoMoneyFields
              key={moneyReset}
              mode={mode}
              setMode={setMode}
              capital={capital}
              setCapital={setCapital}
              dca={dca}
              setDca={setDca}
              feeBps={feeBps}
              setFeeBps={setFeeBps}
              range={activeRange}
              minDate={calendar?.min ?? ""}
              maxDate={calendar?.max ?? ""}
              onRangeChange={setDateRange}
              contributed={contributed?.total ?? null}
              weeklyCount={contributed?.deposits ?? 0}
              noisy={noisy}
            />
            {dataInfo ? (
              <ProvenanceNote
                info={dataInfo}
                refreshing={refreshing}
                error={refreshError}
                onRefresh={refreshData}
                autoRefresh={autoRefresh}
                onAutoRefreshChange={setAutoRefresh}
              />
            ) : null}
            <div className="mt-6 border-t border-border-sub pt-5">
              <p className="typo-label-02-semibold text-accent-strong">Profile parameters</p>
              <div className="mt-4">
                <MemoStrategyParams
                  key={`${desc.id}-${paramReset}`}
                  desc={desc}
                  values={params}
                  onParam={setParam}
                  error={buildError}
                />
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <ResetLink onClick={resetMoney}>Reset money</ResetLink>
              </div>
              <PrimaryButton
                disabled={!built}
                onClick={() => {
                  if (buildError) {
                    focusParam(buildError.params[0])
                    return
                  }
                  startRun()
                }}
              >
                Run the backtest
              </PrimaryButton>
            </div>
          </section>

          <section
            aria-labelledby="curves-title"
            className="mt-4 min-w-0 rounded-3xl bg-surface-white p-5 sm:p-6 lg:p-8"
          >
            <header className="mb-4">
              <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Curves &amp; data</p>
              <h2
                id="curves-title"
                className="typo-heading-01-semibold mt-1 text-balance leading-tight text-fg-loud"
              >
                Rule lab &amp; results
              </h2>
              <p className="mt-1 max-w-prose typo-body-02-regular text-fg-normal text-pretty">
                Watch the selected strategy's rule curve respond live, then run the backtest for the full equity
                curves, metrics and parameter grid.
              </p>
            </header>
            <MemoStrategyLab data={curveData} setParam={setParam} />
            {result?.ok ? (
              (() => {
                const first = result.value.points[0]?.t
                const last = result.value.points.at(-1)?.t
                if (first === undefined || last === undefined) return null
                const skipped = skippedWarmupDays(activeRange.start, first)
                const selectedStart = selectedDay(activeRange.start)
                return (
                  <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 typo-label-02-regular text-fg-normal">
                    <span>
                      Rule curve window: {shortDay(first)} → {shortDay(last)} ·{" "}
                      {formatCount(result.value.stats.days)} days
                    </span>
                    {skipped > 0 ? (
                      <>
                        <span aria-hidden>·</span>
                        <span>
                          {formatCount(skipped)} {plural(skipped, "day")} skipped for indicator warmup
                        </span>
                      </>
                    ) : null}
                    <InfoTip label="Rule curve window">
                      {skipped > 0
                        ? `Simulated from ${shortDay(first)} after indicator warmup; the selected range starts ${selectedStart}.`
                        : `Simulated over the full selected range; the strategy's warmup fits before ${selectedStart}.`}
                    </InfoTip>
                  </div>
                )
              })()
            ) : null}
            <div className="mt-6 border-t border-border-sub pt-5">
              {pane === "results" ? (
                <div ref={resultsRef} className="scroll-mt-4" onClick={busy ? skipRun : undefined}>
                  <header className="mb-2">
                    <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Results</p>
                    <h3
                      ref={resultsHeadingRef}
                      tabIndex={-1}
                      className="typo-heading-01-semibold mt-1 rounded-sm text-balance leading-tight text-fg-loud outline-none"
                    >
                      {desc.name} vs {baseline}
                    </h3>
                  </header>
                  {result?.ok ? <WindowSummary result={result.value} selectedRange={activeRange} /> : null}
                  {result?.ok ? (
                    <div className="mt-5">
                      <DuelStage
                        key={duelKey}
                        result={result.value}
                        strategyName={desc.name}
                        baselineName={baseline}
                        outcome={duelOutcome(result.value, baseline)}
                        onSettled={onDuelSettled}
                        onSkip={skipRun}
                        onReplay={replayRun}
                        busy={busy}
                        replayDisabled={reduce}
                        instant={instant}
                      />
                      <Caveat>
                        Historical in-sample results for the selected period. Editing parameters or picking a
                        neighbouring setting re-runs these same days, so the best result can be overfit and is not a
                        prediction.
                      </Caveat>
                      {result.value.stats.days < 180 && (
                        <Caveat>
                          Short date range: this strategy needs {formatCount(result.value.stats.indicatorWarmup)} days of
                          history before it can trade, leaving only {formatCount(result.value.stats.days)} to compare.
                          Shorten the periods or pick a longer date range, then run the backtest again.
                        </Caveat>
                      )}
                    </div>
                  ) : null}
                  {result?.ok && scene === "duel" ? null : <div className="mt-5">{results}</div>}
                  <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                    <TextLink onClick={scrollToSetup}>Adjust the money</TextLink>
                    <TextLink onClick={restart}>Start over</TextLink>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-1 rounded-2xl border border-dashed border-border-sub bg-surface-soft px-4 py-4">
                  <p className="typo-label-02-semibold text-fg-loud">Backtest results</p>
                  <p className="max-w-prose typo-body-02-regular text-fg-normal text-pretty">
                    Run the backtest above to fill the equity curves, metrics table, gap, waterfall and parameter grid
                    here.
                  </p>
                </div>
              )}
            </div>
          </section>

          <p className="typo-body-02-regular mx-auto mt-8 max-w-prose text-center text-fg-normal text-pretty">
            Backtest, not advice. Signals fill at the next open (zero look-ahead), fees and slippage are included.
            Results are in-sample; ranking settings on the same period can overfit.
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
      <div className="grid gap-x-6 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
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
                hint={spec.hint}
              />
            ) : spec.kind === "bool" ? (
              <Choice
                label={spec.display}
                hint={spec.hint}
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
                hint={spec.hint}
                value={String(values[spec.name] ?? spec.default)}
                options={(spec.options ?? []).map((option) => ({ value: option, label: option }))}
                onChange={(value) => onParam(spec.name, value)}
              />
            )}
          </div>
        ))}
      </div>
      {error ? (
        <Alert
          key={error.params.join("|") || error.message}
          role="status"
          variant="destructive"
          className="bench-alert-in mt-4 leading-normal text-pretty"
        >
          <TriangleAlert aria-hidden size={16} strokeWidth={2} />
          <AlertDescription className="leading-normal">{error.message}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}

function TextLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="link" size="inline" onClick={onClick} className="typo-label-02-medium">
      {children}
    </Button>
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
    <Button
      type="button"
      aria-disabled={disabled || undefined}
      onClick={onClick}
      size="lg"
      className={cn(
        "shadow-sm active:scale-[0.98] focus-visible:ring-offset-2 focus-visible:ring-offset-surface-white",
        disabled &&
          "bg-surface-subdued text-fg-disable shadow-none hover:bg-surface-subdued active:scale-100 motion-reduce:active:scale-100",
      )}
    >
      {children}
    </Button>
  )
}

/** One visual language per level: strategy = black pill, options inside a
 *  group = soft track with a white thumb, page sections = underlines. */
function Choice({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string
  value: string
  options: Array<{ value: string; label: React.ReactNode }>
  onChange: (v: string) => void
  hint?: string
}) {
  return (
    <div>
      <div className="flex items-center gap-1">
        <span className="typo-label-02-medium text-fg-normal">{label}</span>
        {hint ? <InfoTip label={label}>{hint}</InfoTip> : null}
      </div>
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
  range,
  minDate,
  maxDate,
  onRangeChange,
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
  range: DateRange
  minDate: string
  maxDate: string
  onRangeChange: (v: DateRange) => void
  /** Everything this plan puts in over the simulated date range, or null before the
   *  candles land. Comes from the engine's own weekly boundaries. */
  contributed: number | null
  weeklyCount: number
  noisy: boolean
}) {
  return (
    <div>
      <div className="grid gap-x-6 gap-y-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {mode !== "weekly" ? (
          <div className="bench-field-in">
            <Slider
              label="Start capital"
              hint="Cash you put in on day one. A larger amount makes the same percentage gain worth more dollars."
              display={usd(capital)}
              min={250}
              max={10000}
              step={250}
              value={capital}
              onChange={setCapital}
            />
          </div>
        ) : null}
        <Slider
          label="Weekly buy"
          hint="Cash added every Monday over the test window. The baseline invests each deposit straight away; the strategy spends it only when its rules say so."
          display={`${usd(dca)}/wk`}
          min={5}
          max={500}
          step={5}
          value={dca}
          onChange={setDca}
        />
        <Slider
          label="Fee"
          hint="Trading fee charged on every buy and sell, in basis points (10 bps = 0.10%). Higher fees hurt strategies that trade often."
          display={`${feeBps} bps`}
          min={0}
          max={50}
          step={1}
          value={feeBps}
          onChange={setFeeBps}
        />
        <DateRangeField
          label="Date range"
          hint="Start and end dates for the backtest over closed UTC days; today's forming candle is excluded. Every profile is compared over this same range; candles before the start only warm up indicators."
          value={range}
          min={minDate}
          max={maxDate}
          onChange={onRangeChange}
        />
      </div>

      <p className="typo-label-02-regular mt-3 text-fg-normal text-pretty">
        Slippage simulated: fixed {SLIPPAGE_BPS} bps per buy and sell execution (not editable).
      </p>

      <div className="mt-4">
        <Choice
          label="How the money goes in"
          hint="Invest weekly adds a fixed amount each week. Both combines a day-one lump sum with weekly buys."
          value={mode}
          options={[
            {
              value: "weekly",
              label: (
                <>
                  <span className="sm:hidden">Weekly</span>
                  <span className="hidden sm:inline">Invest weekly</span>
                </>
              ),
            },
            { value: "both", label: "Both" },
          ]}
          onChange={(v) => setMode(v as ContributionMode)}
        />
      </div>

      <p className="typo-label-02-medium mt-4 flex items-start gap-2 rounded-2xl bg-accent-soft px-4 py-3 leading-relaxed text-accent-strong text-pretty">
        <Wallet aria-hidden size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
        <span>
          {contributed === null
            ? "Counting the deposits the simulation will actually make…"
            : mode === "weekly"
              ? `${usd(dca)} a week for ${formatCount(weeklyCount)} ${plural(weeklyCount, "week")}: ${usd(contributed)} in total.`
              : `${usd(capital)} in on day one plus ${usd(dca)} a week for ${formatCount(weeklyCount)} ${plural(weeklyCount, "week")}: ${usd(contributed)} in total.`}
        </span>
      </p>
      {noisy ? (
        <Caveat>
          {usd(dca)} a week is under a tenth of the {usd(capital)} you start with, so the weekly buys barely move the
          result. Raise the weekly buy, or choose Invest weekly to test the recurring plan on its own.
        </Caveat>
      ) : null}
    </div>
  )
}

/** A caveat about how far to trust a run, not a data series: neutral surface
 *  and a warning icon, so the amber stays the baseline's colour. */
function Caveat({ children }: { children: React.ReactNode }) {
  return (
    <Alert role="note" className="mt-2 max-w-prose">
      <TriangleAlert aria-hidden size={16} strokeWidth={2} />
      <AlertDescription className="text-fg-normal">
        <p>{children}</p>
      </AlertDescription>
    </Alert>
  )
}

/** The candle feed's source, coverage, fetch time and cache state, with a
 *  manual refresh. The mempool fallback is called out as a warning because its
 *  flat OHLC candles carry no real wicks. */
function ProvenanceNote({
  info,
  refreshing,
  error,
  onRefresh,
  autoRefresh,
  onAutoRefreshChange,
}: {
  info: BenchCacheEntry
  refreshing: boolean
  error: string | null
  onRefresh: () => void
  autoRefresh: boolean
  onAutoRefreshChange: (enabled: boolean) => void
}) {
  const copy = describeProvenance(info)
  return (
    <div className="mt-4">
      {copy.notes ? <Caveat>{copy.notes}</Caveat> : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="typo-label-02-regular flex min-w-0 items-start gap-1.5 text-fg-normal text-pretty">
          <Database aria-hidden size={14} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>
            {copy.source} · {copy.detail}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="xs" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw
              aria-hidden
              size={12}
              strokeWidth={2}
              className={cn(refreshing && "animate-spin motion-reduce:animate-none")}
            />
            {refreshing ? "Refreshing…" : "Refresh data"}
          </Button>
          <label className="inline-flex items-center gap-2 typo-label-02-regular text-fg-normal">
            <Switch
              checked={autoRefresh}
              onCheckedChange={(checked) => onAutoRefreshChange(checked)}
              aria-label="Auto-refresh"
            />
            Auto-refresh
          </label>
        </div>
      </div>
      {!autoRefresh ? (
        <p className="mt-1 typo-label-02-regular text-fg-normal">
          Auto-refresh paused — use Refresh data to update.
        </p>
      ) : null}
      {error ? (
        <p role="status" className="mt-1 typo-label-02-regular text-danger-strong">
          {error}
        </p>
      ) : null}
    </div>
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
    <Empty className="min-h-[220px] gap-2 p-6">
      <EmptyHeader className="gap-2">
        <EmptyTitle className={muted ? "animate-pulse text-fg-normal motion-reduce:animate-none" : undefined}>
          {title}
        </EmptyTitle>
        {body ? <EmptyDescription>{body}</EmptyDescription> : null}
        {hint ? <EmptyDescription>{hint}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent className="max-w-none">{action}</EmptyContent> : null}
    </Empty>
  )
}

function BackStep({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="outline" onClick={onClick} className="mt-1">
      {children}
    </Button>
  )
}

function ResetLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      type="button"
      variant="link"
      size="inline"
      onClick={onClick}
      className="typo-label-01-medium text-fg-normal underline underline-offset-2 hover:text-fg-loud"
    >
      {children}
    </Button>
  )
}

function Ledger({ baselineName, result, peloton, unit, onUnitChange, step, instant, feeBps, provenance }: {
  baselineName: string
  result: BenchResult
  peloton: AlignedRun[] | null
  unit: "usd" | "sats"
  onUnitChange: (unit: "usd" | "sats") => void
  /** Run-scene step: which stats blocks are allowed to show (RUN_STEP). */
  step: number
  /** The scene was cut short: show revealed blocks plain, charts without reveal. */
  instant: boolean
  feeBps: number
  /** Candle source/freshness line shared with Set up. */
  provenance: string | null
}) {
  const pts = result.points
  const s = result.stats
  const gap = s.finalStrat - s.finalBase
  const tableShown = step >= RUN_STEP.table
  const gapShown = step >= RUN_STEP.gap
  const waterfallShown = step >= RUN_STEP.waterfall
  const cascadeMs = instant ? 0 : RUN_CHART_MS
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
      pts.map((point) => formatDate(point.t, { month: "short", year: "2-digit" })),
    [pts],
  )
  const rows: Array<[string, string, string]> = [
    ["Paid in", usd(s.invested), usd(s.invested)],
    ["Final equity", usd(s.finalStrat), usd(s.finalBase)],
    ["Sats stacked", sats(s.satsStrat), sats(s.satsBase)],
    ["Max drawdown", formatMdd(s.mddStrat), formatMdd(s.mddBase)],
    ["Trades", `${formatCount(s.trades)} ${plural(s.trades, "trade")}`, `${formatCount(s.baselineBuys)} ${plural(s.baselineBuys, "buy")}`],
    ["Fees paid", usd(s.strategyFees), usd(s.baselineFees)],
  ]
  return (
    <div className="mt-3 grid gap-3">
      <div
        className={cn("rounded-3xl bg-surface-white p-5", !instant && "bench-land")}
        style={landStyle(instant, RUN_LAND.curves)}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="typo-label-02-medium leading-snug text-fg-normal">
            {unit === "sats" ? "Curves in sats" : "Curves in dollars"} · {result.strategyName}
          </p>
          <p
            className={cn(
              "typo-label-02-semibold leading-snug tabular-nums",
              !Number.isFinite(s.satsAlpha)
                ? "text-fg-normal"
                : s.satsAlpha > 0
                  ? "text-positive-strong"
                  : s.satsAlpha < 0
                    ? "text-danger-strong"
                    : "text-fg-normal",
            )}
          >
            Sats alpha {formatSignedPct(s.satsAlpha, 2)}{" "}
            <span className="text-fg-normal">
              · Equity alpha{" "}
              <span
                className={
                  !Number.isFinite(s.equityAlpha)
                    ? undefined
                    : s.equityAlpha > 0
                      ? "text-positive-strong"
                      : s.equityAlpha < 0
                        ? "text-danger-strong"
                        : undefined
                }
              >
                {formatSignedPct(s.equityAlpha, 2)}
              </span>
            </span>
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
          <p className="typo-body-02-regular mt-2 max-w-prose text-fg-normal text-pretty">
            The band shows the other strategies, each at its defaults: what the same money did without this pick.
          </p>
        ) : null}
      </div>
      <div className={cn("overflow-hidden rounded-3xl bg-surface-white", revealClass(tableShown, instant, "bench-reveal-rise"))}>
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr className="typo-label-01-medium text-fg-normal">
              <th className="px-2 py-3 font-medium leading-snug text-fg-normal sm:px-4">Metric</th>
              <th className="px-2 py-3 font-medium leading-snug text-accent-strong sm:px-4">Strategy</th>
              <th className="px-2 py-3 font-medium leading-snug text-data-strong sm:px-4">Baseline</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, a, b]) => (
              <tr key={k} className="border-t border-border-soft">
                <td className="typo-label-02-medium px-2 py-3 leading-snug text-fg-normal text-pretty sm:px-4">
                  {k === "Max drawdown" ? (
                    <span className="inline-flex items-center gap-1">
                      {k}
                      <InfoTip label="Max drawdown">
                        Largest peak-to-trough decline of the deposit-adjusted NAV: each deposit is removed before
                        measuring the return, so it measures performance, not raw equity swings.
                      </InfoTip>
                    </span>
                  ) : (
                    k
                  )}
                </td>
                <td className="typo-label-02-semibold px-2 py-3 leading-snug text-fg-loud sm:px-4">{a}</td>
                <td className="typo-label-02-medium px-2 py-3 leading-snug text-data-strong text-pretty sm:px-4">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="grid gap-1.5 px-2 py-3 sm:px-4">
          <p className="typo-body-02-regular max-w-prose text-fg-normal text-pretty">
            Zero look-ahead: signals at close fill at next open. Both sides pay the same {feeBps} bps fee plus a fixed{" "}
            {SLIPPAGE_BPS} bps slippage per execution.
          </p>
          <p className="typo-body-02-regular max-w-prose text-fg-normal text-pretty">
            Total fees {usd(s.strategyFees + s.baselineFees)} — already deducted from both final equities.
          </p>
          <p className="typo-body-02-regular max-w-prose text-fg-normal text-pretty">
            Max drawdown is measured on the deposit-adjusted NAV: returns are chained after removing each deposit, so
            deposits do not read as gains or losses.
          </p>
          {provenance ? (
            <p className="typo-label-02-regular max-w-prose text-fg-normal text-pretty">{provenance}</p>
          ) : null}
        </div>
      </div>

      <div className={cn("rounded-3xl bg-surface-white p-5", revealClass(gapShown, instant, "bench-reveal-rise"))}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="typo-label-02-semibold text-data-strong">Gap to {baselineName}, dollars</p>
          <p className="typo-label-02-semibold tabular-nums text-fg-loud">{formatSignedUsd(gap)}</p>
        </div>
        {/* The slot holds the chart's height while the cascade waits; the chart
            itself mounts on its step so its clip reveal starts in view. */}
        {gapShown ? (
          <GapCurves points={pts} labels={labels} baselineName={baselineName} revealMs={cascadeMs} />
        ) : (
          <div className="mt-3 h-44 sm:h-52" aria-hidden />
        )}
        <p className="typo-body-02-regular mt-2 max-w-prose text-fg-normal text-pretty">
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
      <div className={cn("rounded-3xl bg-surface-white p-5", revealClass(waterfallShown, instant, "bench-reveal-rise"))}>
        <p className="typo-label-02-medium text-fg-normal">Where the money came from</p>
        {waterfallShown ? (
          <GapSplit result={result} revealMs={cascadeMs} />
        ) : (
          <div className="mt-3 h-48 sm:h-56" aria-hidden />
        )}
        <p className="typo-body-02-regular mt-1.5 max-w-prose text-fg-normal text-pretty">
          Your own dollars, the market's share, and what trading cost the strategy ({usd(s.strategyFees)} here, already
          inside the final bar).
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
  peloton: AlignedRun[] | null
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
      // Each run is pre-aligned to the selected curve's dates by timestamp, so
      // index i is the same day in every series. A day before another run's
      // start has no point and leaves a gap in the band instead of a zero.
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
    <div className="mt-3 h-64 sm:h-72" aria-hidden>
      {/* The duel already drew the race, so the settled equity chart mounts
          static: no second clip reveal when the results take over. */}
      <LineChart data={rows} aspectRatio="auto" style={{ height: "100%" }} margin={{ top: 14, right: 8, bottom: 38, left: 62 }} animationDuration={0}>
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
        <XAxis numTicks={4} labels={labels} />
        <ChartTooltip rows={tooltipRows} dotSize={4} />
      </LineChart>
    </div>
  )
}

/** The gap itself, signed, on its own axis: green while the strategy is ahead.
 *  The hidden `Line` is what registers the series with the y-domain and the
 *  tooltip, since `ProfitLossLine` never drives either. */
function GapCurves({ points, labels, baselineName, revealMs }: { points: BenchPoint[]; labels: string[]; baselineName: string; revealMs: number }) {
  // Freeze the reveal duration at mount: a later step (settling or skip) must
  // not retrigger Bklit's reveal state machine on an already-drawn chart.
  const [duration] = React.useState(revealMs)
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
    <div className="mt-3 h-44 sm:h-52" aria-hidden>
      <LineChart data={data} aspectRatio="auto" style={{ height: "100%" }} margin={{ top: 10, right: 8, bottom: 32, left: 58 }} animationDuration={duration}>
        <Grid horizontal highlightRowValues={[0]} />
        <Line dataKey="gap" stroke="transparent" strokeWidth={0} showHighlight={false} fadeEdges={false} />
        <ProfitLossLine dataKey="gap" strokeWidth={2} />
        <YAxis numTicks={3} formatValue={formatSignedUsd} />
        <XAxis numTicks={4} labels={labels} />
        <ChartTooltip rows={rows} dotSize={4} />
      </LineChart>
    </div>
  )
}

/** The final equity split into money you paid in, money the market added, and
 *  what trading cost. A waterfall, because the point is that three bars land on
 *  the fourth: the number in the table. */
function GapSplit({ result, revealMs }: { result: BenchResult; revealMs: number }) {
  const [duration] = React.useState(revealMs)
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
    return <p className="typo-body-02-regular mt-3 text-fg-normal text-pretty">There is no equity result to split on this window.</p>
  }

  return (
    <>
      <div className="mt-3 h-48 sm:h-56" aria-hidden>
        <BarChart
          className="h-full"
          data={rows}
          xDataKey="label"
          aspectRatio="auto"
          margin={{ top: 12, right: 8, bottom: 42, left: 56 }}
          barGap={0.5}
          animationDuration={duration}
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

function Lab({ result, grid, axes, best, metric, setMetric, baselineName, params, setParam, revealMs }: {
  result: NonNullable<ReturnType<typeof runBench>>
  grid: number[][]
  axes: { xs: number[]; ys: number[]; axName: string; ayName: string; axDisplay: string; ayDisplay: string }
  best: { v: number; x: number; y: number } | null
  metric: "sats" | "equity"
  setMetric: (m: "sats" | "equity") => void
  baselineName: string
  params: ParamValues
  setParam: (name: string, v: number | string | boolean) => void
  /** Box plot reveal duration; 0 on a revisit so the tab never replays. */
  revealMs: number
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
          <h2 className="typo-label-03-semibold leading-snug text-balance text-fg-loud">Try neighbouring settings</h2>
          <p className="typo-body-02-regular mt-1 max-w-prose text-fg-normal text-pretty">
            Each cell re-runs the whole backtest on the same date range, which is also the period that ranks them.
            Click or tap a cell to load its settings.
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
        <p className="typo-label-02-medium mt-3 max-w-prose leading-normal text-fg-normal text-pretty">
          Best here, in-sample: {axes.axDisplay} {axes.xs[best.x]} · {axes.ayDisplay} {axes.ys[best.y]},{" "}
          <span className="text-positive-strong">{formatSignedPct(best.v, 1)}</span>
        </p>
      ) : best ? (
        <p className="typo-label-02-medium mt-3 max-w-prose leading-normal text-fg-normal text-pretty">
          No setting beats the baseline in this date range. Try a longer date range or other periods.
        </p>
      ) : null}

      <Caveat>
        All 36 cells are ranked on the same selected period, so the best cell is selected in-sample and can be overfit.
        Treat it as a hypothesis to test out-of-sample, not a prediction.
      </Caveat>

      <div className="mt-3 overflow-x-auto">
        <table className="border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="typo-label-01-regular w-24 pr-2 text-right align-bottom leading-normal text-fg-normal">
                {axes.ayDisplay} (rows) / {axes.axDisplay} (columns)
              </th>
              {axes.xs.map((xv) => (
                <th key={xv} className="typo-label-01-medium px-1 pb-1 text-center font-medium text-fg-normal tabular-nums">
                  {xv}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {axes.ys.map((yv) => (
              <tr key={yv}>
                <th className="typo-label-01-medium pr-1 text-right font-medium text-fg-normal tabular-nums">{yv}</th>
                {axes.xs.map((xv) => {
                  const v = cell(xv, yv)
                  const active = Number(params[axes.axName]) === xv && Number(params[axes.ayName]) === yv
                  const isBest = best && best.x === axes.xs.indexOf(xv) && best.y === axes.ys.indexOf(yv)
                  return (
                    <td key={xv}>
                      <Button
                        type="button"
                        variant="none"
                        size="inline"
                        onClick={() => {
                          setParam(axes.axName, xv)
                          setParam(axes.ayName, yv)
                        }}
                        aria-label={`${axes.axDisplay} ${xv}, ${axes.ayDisplay} ${yv}: ${
                          Number.isFinite(v) ? `${formatSignedPct(v, 1)} vs baseline` : "not a valid combination"
                        }`}
                        aria-pressed={active}
                        className={`typo-label-01-medium h-11 w-12 rounded-xl border-transparent px-1 tabular-nums transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus sm:w-16 sm:px-2 ${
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
                      </Button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="typo-body-02-regular mt-2 max-w-prose text-fg-normal text-pretty">
        Green means the strategy beat {baselineName} over {formatCount(s.days)} days, measured in{" "}
        {metric === "sats" ? "Sats alpha" : "Equity alpha"}.
      </p>

      <Spread rows={spread} axDisplay={axes.axDisplay} ayDisplay={axes.ayDisplay} metric={metric} revealMs={revealMs} />
    </div>
  )
}

type SpreadSample = { label: string; at: number; values: number[] }
type SpreadRow = BoxPlotRow<SpreadSample> & { boxColor: string }

/** The parameter grid as a distribution per row: the same 36 backtests, read
 *  as "can this setting be trusted?" instead of "which cell is best?". */
function Spread({ rows, axDisplay, ayDisplay, metric, revealMs }: {
  rows: SpreadRow[]
  axDisplay: string
  ayDisplay: string
  metric: "sats" | "equity"
  revealMs: number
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
        <h3 className="typo-label-02-semibold leading-snug text-balance text-fg-loud">Spread across {axDisplay}</h3>
        {spread ? <p className="typo-label-01-regular text-fg-normal">One box per {ayDisplay}</p> : null}
      </div>
      {spread ? (
        <>
          <div className="mt-3 h-48 sm:h-56" aria-hidden>
            <BarChart
              className="h-full"
              data={rows}
              xDataKey="label"
              aspectRatio="auto"
              margin={{ top: 10, right: 8, bottom: 34, left: 52 }}
              barGap={0.68}
              animationDuration={revealMs}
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
          <p className="typo-body-02-regular mt-2 max-w-prose text-fg-normal text-pretty">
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
        <p className="typo-body-02-regular mt-3 max-w-prose text-fg-normal text-pretty">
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
