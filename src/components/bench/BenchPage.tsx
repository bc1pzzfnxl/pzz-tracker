"use client"

import * as React from "react"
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
import { ChartTooltip } from "@/components/charts/tooltip"
import { waterfallData } from "@/components/charts/waterfall"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import { cachedBenchCandles, loadBenchCandles } from "@/lib/bench/cache"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { splitOutcome } from "@/lib/bench/decompose"
import { runBench, weeklyDeposits, type BenchPoint, type BenchResult, type Ohlc } from "@/lib/bench/engine"
import {
  buildStrategy,
  defaultParams,
  describeStrategy,
  STRATEGIES,
  type ParamSpec,
  type ParamValues,
  type Strategy,
  type StrategyDesc,
} from "@/lib/bench/strategies"
import { isNoisyPlan, moneyPlan, type ContributionMode } from "@/lib/bench/money"
import { defaultWindow, fitsWindow, minWindowYears, windowOptions, windowStartIndex } from "@/lib/bench/windows"
import { formatCompactSats, formatMdd, formatSats, formatSignedPct, formatSignedUsd, formatUsd } from "@/lib/bench/format"
import type { BenchStep } from "@/lib/bench/steps"
import { Slider } from "./Slider"
import { StrategyRow, STRATEGY_ROW_GRID, type ProfileRun } from "./StrategyRow"
import { StepCard, Stepper, useStepFlow } from "./Wizard"

type Status = "loading" | "ready" | "error"

/** One strategy's equity over the window, keyed by its id. */
type FieldRun = { id: string; points: BenchPoint[] }

const shortDay = (t: number) =>
  new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })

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

/** The bench as a three-step setup — strategy (one flip card per profile, its
 *  back holds the parameters), money, results — with the card sliding between
 *  steps. The stepper decides where you are, the step decides what the pane
 *  shows. Header and page chrome live in AppShell; this stays mounted (hidden)
 *  across tab switches so its state survives. Data loads lazily on first
 *  activation. */
export function BenchBody() {
  const [status, setStatus] = React.useState<Status>("loading")
  const [source, setSource] = React.useState<"binance" | "mempool" | null>(null)
  const [candles, setCandles] = React.useState<Ohlc[]>([])
  const [strategyId, setStrategyId] = React.useState("MA_CROSS")
  const [params, setParams] = React.useState<ParamValues>(() => defaultParams(describeStrategy("MA_CROSS")))
  // Cards are independent: each turned-over card owns its open state and its
  // parameter draft, so flipping one never flips another. Committing (`Choose`)
  // copies that card's draft into the run and closes only that card.
  const [openIds, setOpenIds] = React.useState<ReadonlySet<string>>(() => new Set())
  const [drafts, setDrafts] = React.useState<Record<string, ParamValues>>({})
  const [mode, setMode] = React.useState<ContributionMode>("weekly")
  const [feeBps, setFeeBps] = React.useState(10)
  const [dca, setDca] = React.useState(50)
  const [capital, setCapital] = React.useState(1000)
  const [periodYears, setPeriodYears] = React.useState(2)
  const [tab, setTab] = React.useState<"ledger" | "lab">("ledger")
  const [metric, setMetric] = React.useState<"sats" | "equity">("sats")
  // The curves start in dollars, the unit the equity is actually held in; sats
  // is the second reading, for the KPI the bench is built around.
  const [curveUnit, setCurveUnit] = React.useState<"usd" | "sats">("usd")
  const [frame, setFrame] = React.useState(0)
  const [playing, setPlaying] = React.useState(false)
  const reduce = React.useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  )

  const { step, shown, go, wrapRef, cardRef, headingRef } = useStepFlow()

  // Choosing a profile is the whole answer to step 1, so that step hands over on
  // its own — after a 200 ms beat, so the card is seen closing before the panel
  // leaves. Any manual step change cancels the pending hand-over.
  const autoRef = React.useRef<number | null>(null)
  const clearAuto = React.useCallback(() => {
    if (autoRef.current != null) {
      window.clearTimeout(autoRef.current)
      autoRef.current = null
    }
  }, [])
  React.useEffect(() => clearAuto, [clearAuto])

  const goStep = React.useCallback(
    (next: BenchStep) => {
      clearAuto()
      go(next)
    },
    [clearAuto, go],
  )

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

  const openCard = (id: string) => {
    setOpenIds((prev) => {
      if (prev.has(id)) return prev
      const next = new Set(prev)
      next.add(id)
      return next
    })
    // Open on what this profile is actually running with, not on a factory reset:
    // reopening the chosen card must not silently undo the settings in force.
    setDrafts((prev) =>
      prev[id] ? prev : { ...prev, [id]: id === strategyId ? { ...params } : defaultParams(describeStrategy(id)) },
    )
    setPlaying(false)
  }

  // Collapsing a row keeps its draft — reopening shows the tuning as left.
  // Only choosing discards it (below), once the run has been committed.
  const collapseCard = (id: string) => {
    setOpenIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  const setDraftParam = (id: string, name: string, value: number | string | boolean) => {
    setDrafts((prev) => {
      const current = prev[id]
      if (!current) return prev
      return { ...prev, [id]: { ...current, [name]: value } }
    })
    setPlaying(false)
  }

  /** The expanded row is where the choice happens: choosing commits the
   *  strategy AND the parameters tuned in that panel, then hands over to money
   *  after a 200 ms beat so the press is seen before the panel leaves. */
  const chooseStrategy = (id: string) => {
    const draft = drafts[id]
    if (!draft) return
    setStrategyId(id)
    setParams(draft)
    collapseCard(id)
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    setPlaying(false)
    clearAuto()
    autoRef.current = window.setTimeout(() => {
      autoRef.current = null
      go("money")
    }, 200)
  }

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

  const plan = React.useMemo(() => moneyPlan(mode, capital, dca), [mode, capital, dca])

  const built = React.useMemo<Strategy | undefined>(() => {
    try {
      return buildStrategy(strategyId, params)
    } catch {
      return undefined
    }
  }, [strategyId, params])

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
    (desc: StrategyDesc, values: ParamValues): ProfileRun => {
      let strategy: Strategy
      try {
        strategy = desc.build(values)
      } catch (error) {
        return {
          desc,
          values,
          curve: null,
          satsAlpha: null,
          equityAlpha: null,
          endsInCash: false,
          trades: null,
          available: false,
          error: error instanceof Error ? error.message : "These parameters cannot build a strategy.",
          reason: null,
        }
      }
      if (!fitsWindow(candles.length, periodYears, strategy.warmup)) {
        const need = minWindowYears(candles.length, strategy.warmup)
        return {
          desc,
          values,
          curve: null,
          satsAlpha: null,
          equityAlpha: null,
          endsInCash: false,
          trades: null,
          available: false,
          error: null,
          reason: need === null ? "Needs more history" : `Needs ${need} ${need === 1 ? "year" : "years"}`,
        }
      }
      try {
        const ran = runBench(candles, { ...moneyCfg, startIndex: Math.max(windowStart, strategy.warmup) }, strategy)
        return {
          desc,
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
          desc,
          values,
          curve: null,
          satsAlpha: null,
          equityAlpha: null,
          endsInCash: false,
          trades: null,
          available: false,
          error: error instanceof Error ? error.message : "Could not run this profile.",
          reason: null,
        }
      }
    },
    [candles, moneyCfg, periodYears, windowStart],
  )

  // Every card on the shared window: the selected profile with the parameters in
  // use, the others at their defaults. Only built while the deck is on screen, so
  // moving the money sliders does not rerun four backtests nobody is looking at.
  const deck = React.useMemo<ProfileRun[]>(() => {
    if (shown !== "strategy" || candles.length === 0) return []
    return STRATEGIES.map((s) => profileFor(s, s.id === strategyId ? params : defaultParams(s)))
  }, [shown, candles.length, profileFor, strategyId, params])

  // Turning a card over tunes its own draft, and only that card reruns: cached by
  // parameter signature, so dragging one card's slider never re-runs another
  // open card's backtest on the same pointer move.
  const profileCacheRef = React.useRef(new Map<string, ProfileRun>())
  const cachedProfile = React.useCallback(
    (desc: StrategyDesc, values: ParamValues) => {
      const key = [
        desc.id,
        candles.length,
        candles[0]?.time ?? 0,
        candles[candles.length - 1]?.time ?? 0,
        moneyCfg.initialCapital,
        moneyCfg.weeklyDCA,
        moneyCfg.feeRate,
        periodYears,
        windowStart,
        JSON.stringify(values),
      ].join("|")
      const hit = profileCacheRef.current.get(key)
      if (hit) return hit
      const run = profileFor(desc, values)
      if (profileCacheRef.current.size > 64) profileCacheRef.current.clear()
      profileCacheRef.current.set(key, run)
      return run
    },
    [candles, moneyCfg, periodYears, windowStart, profileFor],
  )

  const profiles = React.useMemo(
    () =>
      deck.map((run) => {
        const draft = openIds.has(run.desc.id) ? drafts[run.desc.id] : undefined
        return draft ? cachedProfile(run.desc, draft) : run
      }),
    [deck, drafts, openIds, cachedProfile],
  )

  /** What the plan really puts in over the simulated window, from the same weekly
   *  boundaries the engine injects on — so the promise and the run agree. */
  const contributed = React.useMemo(() => {
    if (candles.length === 0) return null
    const start = built ? Math.max(windowStart, built.warmup) : windowStart
    const weekly = weeklyDeposits(candles, start, plan.weeklyDCA)
    return { ...weekly, initial: plan.initialCapital, total: plan.initialCapital + weekly.total }
  }, [candles, built, windowStart, plan])

  const noisy =
    contributed !== null && isNoisyPlan(plan.initialCapital, contributed.total - plan.initialCapital)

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
      return { ok: false as const, error: e instanceof Error ? e.message : "engine error" }
    }
  }, [candles, runCfg, built])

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

  const results =
    status === "loading" ? (
      <Notice title="Loading market data…" muted />
    ) : !built ? (
      <Notice
        title="Fix the parameters"
        body="The selected profile's parameters cannot build a strategy. Go back to strategy and tune the card."
        action={<BackStep onClick={() => goStep("strategy")}>Back to strategy</BackStep>}
      />
    ) : !result ? (
      <Notice title="Loading market data…" muted />
    ) : !result.ok ? (
      <Notice
        title="Not enough history"
        body={result.error}
        hint="Lower the warmup or widen the window, then run it again."
        action={<BackStep onClick={() => goStep("money")}>Change the window</BackStep>}
      />
    ) : (
      <>
        <DuelHero
          baselineName={plan.baseline === "LUMP_SUM" ? "buy-and-hold" : "DCA"}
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
              baselineName={plan.baseline === "LUMP_SUM" ? "buy-and-hold" : "DCA"}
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
              params={params}
              setParam={setParam}
            />
          )}
        </div>
      </>
    )

  const panel =
    shown === "strategy" ? (
      <StepCard
        headingRef={headingRef}
        title="Pick a profile"
        description="Each row is one way to trade this window. Open one to see its equity curve and tune the parameters."
      >
        {status === "loading" || profiles.length === 0 ? (
          <Notice title="Loading market data…" muted />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border-sub">
            <div
              aria-hidden
              className={`hidden border-b border-border-sub bg-surface-soft/40 px-5 py-3 ${STRATEGY_ROW_GRID}`}
            >
              <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Profile</span>
              <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Equity</span>
              <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Alpha vs baseline</span>
              <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Trades</span>
              <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-soft">Settings</span>
              <span />
            </div>
            {profiles.map((profile) => (
              <StrategyRow
                key={profile.desc.id}
                profile={profile}
                open={openIds.has(profile.desc.id)}
                selected={strategyId === profile.desc.id}
                onParam={(name, value) => setDraftParam(profile.desc.id, name, value)}
                onOpen={() => openCard(profile.desc.id)}
                onClose={() => collapseCard(profile.desc.id)}
                onChoose={() => chooseStrategy(profile.desc.id)}
              />
            ))}
          </div>
        )}
      </StepCard>
    ) : shown === "money" ? (
      <StepCard
        headingRef={headingRef}
        title="Money & window"
        description="Same money into both sides, so the only difference is timing."
        action={<ResetLink onClick={resetMoney}>Reset</ResetLink>}
      >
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
        <StepNext onClick={() => goStep("results")}>See the results</StepNext>
      </StepCard>
    ) : (
      <StepCard headingRef={headingRef} title="Results" bordered={false}>
        {results}
      </StepCard>
    )

  return (
    <div ref={rootRef} className="mt-8">
      <div className="mb-4">
        <h1 className="typo-heading-02-semibold leading-tight text-fg-loud">Benchmark</h1>
        <p className="typo-label-02-regular mt-1.5 leading-5 text-fg-soft">
          {status === "ready" && source ? (
            <>live · {source} daily · {candles.length} candles · USD</>
          ) : status === "error" ? (
            "feeds unavailable"
          ) : (
            "loading market data…"
          )}
        </p>
      </div>

      {status === "error" ? (
        <div className="mt-3 flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-3xl bg-surface-white">
          <p className="typo-label-02-medium text-fg-soft">Bench feeds unavailable.</p>
          <button
            type="button"
            onClick={() => load()}
            className="typo-label-02-medium h-9 select-none rounded-full border border-border-soft px-4 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out pointer-fine:hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* The stepper is the only thing that never moves. The card below it
              slides, and where it lands is the answer to the step above. */}
          <main id="bench-content" className="mt-3">
            <Stepper step={step} onStep={goStep} />
            <div ref={wrapRef} className="overflow-clip">
              <div ref={cardRef} data-slot="bench-step">
                {panel}
              </div>
            </div>
          </main>

          <p className="typo-label-01-regular mt-6 text-center leading-5 text-fg-soft">
            Backtest, not advice · zero look-ahead (signals fill at next open) · fees + slippage included · optimizer is in-sample
          </p>
        </>
      )}
    </div>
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
  const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
  const shortWindow = s.days < 180

  return (
    <div>
      {neverBought ? (
        <>
          <p className="typo-heading-02-semibold text-fg-loud">
            The strategy never bought: {pct(s.equityAlpha)} in dollars, 0 sats
          </p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            Its entry rule never fired on this window, so it held cash the whole time. Loosen the periods, or check the
            entry thresholds.
          </p>
        </>
      ) : endsInCash ? (
        <>
          <p className="typo-heading-02-semibold text-fg-loud">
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
          <p className="typo-heading-02-semibold text-fg-loud">Dead heat in sats (within 0.1%)</p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            Timing and {baselineName} stacked the same BTC here. Equity alpha compares dollars left ({pct(s.equityAlpha)}).
          </p>
        </>
      ) : (
        <>
          <p className="typo-heading-02-semibold text-fg-loud">
            {won ? `Timing beat ${baselineName}` : `${baselineName} beat timing`} by {formatSignedPct(Math.abs(s.satsAlpha), 1).replace("+", "")} in sats
          </p>
          <p className="typo-description-02-medium mt-1 max-w-2xl text-fg-soft">
            Sats alpha compares BTC stacked, equity alpha the dollars left ({pct(s.equityAlpha)}). They disagree when the
            strategy sells before a drop.
          </p>
        </>
      )}

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-3xl bg-surface-white p-5">
          <p className="typo-label-02-medium text-fg-soft">{cur.stratSats === 0 ? "Strategy · no BTC yet" : "Strategy sats"}</p>
          <p className="typo-heading-03-semibold mt-1 text-fg-loud tabular-nums">{sats(cur.stratSats)}</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-soft">
            <div
              className="h-full origin-left bg-positive-soft0"
              style={{ transform: `scaleX(${Math.min(1, cur.stratSats / Math.max(1, s.satsStrat))})` }}
            />
          </div>
          <p className="typo-label-02-medium mt-2 text-fg-normal">{usd(cur.stratEquity)}</p>
        </div>
        <div className="rounded-3xl bg-surface-white p-5">
          <p className="typo-label-02-medium text-fg-soft">{baselineName[0].toUpperCase() + baselineName.slice(1)} sats</p>
          <p className="typo-heading-03-semibold mt-1 text-fg-loud tabular-nums">{sats(cur.baseSats)}</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-soft">
            <div
              className="h-full origin-left bg-data-soft0"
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
          Simulated {s.days.toLocaleString("en-US")} days from {day(result.points[0].t)} · {s.warmup.toLocaleString("en-US")}{" "}
          candles skipped before the window ({s.indicatorWarmup.toLocaleString("en-US")} of them indicator warmup) ·{" "}
          {usd(s.invested)} contributed · {s.trades} trades
        </p>
        {shortWindow && (
          <p className="typo-label-02-medium mt-1 text-data-strong">
            Short window: this strategy needs {s.indicatorWarmup.toLocaleString("en-US")} days of history before it can
            trade, so only {s.days} are left to compare. Shorten the periods, or widen the window.
          </p>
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

      <p className="typo-label-01-regular mt-3 text-fg-soft">
        {contributed === null
          ? "Counting the deposits the simulation will actually make…"
          : mode === "now"
            ? `${usd(contributed)} in on day one, nothing after.`
            : mode === "weekly"
              ? `${usd(dca)} a week for ${weeklyCount} weeks: ${usd(contributed)} in total.`
              : `${usd(capital)} in on day one plus ${usd(dca)} a week for ${weeklyCount} weeks: ${usd(contributed)} in total.`}
      </p>
      {noisy ? (
        <p className="typo-label-02-medium mt-2 text-data-strong">
          {usd(dca)} a week is under a tenth of the {usd(capital)} you start with: the weekly stream barely moves the
          result. Raise it, or compare that lump as a single buy instead.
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

/** The step's one forward action. Never disabled: the sliders cannot be "wrong"
 *  to type, and a dead button would be a dead end. */
function StepNext({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="mt-5 flex justify-end">
      <button
        type="button"
        onClick={onClick}
        className="typo-label-02-medium h-9 select-none rounded-full bg-fg-loud px-4 text-fg-white outline-none transition-[transform,opacity] duration-150 ease-out hover:opacity-85 active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
      >
        {children}
      </button>
    </div>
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
              ? "border-fg-loud font-semibold text-fg-loud"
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
      pts.map((point) => new Date(point.t).toLocaleDateString("en-US", { month: "short", year: "2-digit" })),
    [pts],
  )
  const rows: Array<[string, string, string]> = [
    ["Final equity", usd(s.finalStrat), usd(s.finalBase)],
    ["Sats stacked", sats(s.satsStrat), sats(s.satsBase)],
    ["Max drawdown", formatMdd(s.mddStrat), formatMdd(s.mddBase)],
    ["Trades / fees", `${s.trades} · ${usd(s.fees)}`, "buy & hold"],
  ]
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-5">
      <div className="rounded-3xl bg-surface-white p-5 lg:col-span-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="typo-label-02-medium text-fg-soft">
            {unit === "sats" ? "Sats stacked" : "Equity curves"} · {result.strategyName}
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
            Sats α {formatSignedPct(s.satsAlpha, 2)}{" "}
            <span className="text-fg-soft">· Eq α {formatSignedPct(s.equityAlpha, 2)}</span>
          </p>
        </div>
        <EquityCurves points={pts} labels={labels} peloton={peloton} unit={unit} />
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-2 rounded-full bg-positive-soft0" />Strategy</span>
          <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-2 rounded-full bg-data-soft0" />Baseline</span>
          {peloton ? (
            <span className="typo-label-01-medium text-fg-normal"><i className="mr-1 inline-block h-2 w-3 rounded-[3px] bg-fg-soft/25" />Other strategies</span>
          ) : null}
          <div className="ml-auto">
            <ChartSegmentedControl
              size="text"
              variant="rounded"
              duration={200}
              aria-label="Curves in"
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
            The band is the other three strategies, each at its defaults: what the same money did without this pick.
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
          <p className="typo-label-02-medium text-fg-soft">Gap to {baselineName} · dollars</p>
          <p className="typo-label-02-semibold tabular-nums text-fg-loud">{formatSignedUsd(gap)}</p>
        </div>
        <GapCurves points={pts} labels={labels} />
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
 *  `unit` switches the whole plot — dollars of equity, or sats stacked. */
function EquityCurves({ points, labels, peloton, unit }: {
  points: BenchPoint[]
  labels: string[]
  peloton: BenchPoint[][] | null
  unit: "usd" | "sats"
}) {
  const rows = React.useMemo(
    () =>
      points.map((point, index) => {
        const row: Record<string, unknown> = {
          date: new Date(point.t),
          strategy: unit === "sats" ? point.stratSats : point.stratEquity,
          baseline: unit === "sats" ? point.baseSats : point.baseEquity,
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
      }),
    [points, peloton, unit],
  )
  const value = React.useMemo(() => (unit === "sats" ? sats : usd), [unit])
  const axisValue = React.useMemo(() => (unit === "sats" ? formatCompactSats : usd), [unit])
  const tooltipRows = React.useCallback(
    (point: Record<string, unknown>) => [
      { color: "var(--positive)", label: "Strategy", value: value(Number(point.strategy)) },
      { color: "var(--data)", label: "Baseline", value: value(Number(point.baseline)) },
    ],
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
        <Line dataKey="strategy" stroke="var(--positive)" strokeWidth={2.5} fadeEdges={false} />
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
function GapCurves({ points, labels }: { points: BenchPoint[]; labels: string[] }) {
  const data = React.useMemo(
    () => points.map((point) => ({ date: new Date(point.t), gap: point.stratEquity - point.baseEquity })),
    [points],
  )
  const rows = React.useCallback(
    (point: Record<string, unknown>) => {
      const value = Number(point.gap)
      return [{ color: profitLossColor(value), label: "Gap to DCA", value: formatSignedUsd(value) }]
    },
    [],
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
    return <p className="typo-label-02-regular mt-3 text-fg-soft">No result to split on this window.</p>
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

function Lab({ result, grid, axes, best, metric, setMetric, params, setParam }: {
  result: NonNullable<ReturnType<typeof runBench>>
  grid: number[][]
  axes: { xs: number[]; ys: number[]; axName: string; ayName: string; axDisplay: string; ayDisplay: string }
  best: { v: number; x: number; y: number } | null
  metric: "sats" | "equity"
  setMetric: (m: "sats" | "equity") => void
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
            Each cell re-runs the whole backtest on the same window. Tap one to load it.
          </p>
        </div>
        <Choice
          label="Measured in"
          value={metric}
          options={[
            { value: "sats", label: "Sats α" },
            { value: "equity", label: "Equity α" },
          ]}
          onChange={(v) => setMetric(v as "sats" | "equity")}
        />
      </div>

      {best && best.v > 0.05 ? (
        <p className="typo-label-02-medium mt-3 text-fg-normal">
          Best here: {axes.axDisplay} {axes.xs[best.x]} · {axes.ayDisplay} {axes.ys[best.y]} →{" "}
          <span className="text-positive-strong">{formatSignedPct(best.v, 1)}</span>
        </p>
      ) : best ? (
        <p className="typo-label-02-medium mt-3 text-fg-normal">No setting beats the baseline on this window.</p>
      ) : null}

      <div className="mt-3 overflow-x-auto">
        <table className="border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="typo-label-01-regular w-16 pr-1 text-right align-bottom font-normal text-fg-soft">
                {axes.ayDisplay} ↓ / {axes.axDisplay} →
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
                            ? "bg-surface-loud text-fg-white"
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
        Green = the strategy beats {s.days.toLocaleString("en-US")}-day DCA{metric === "sats" ? " in sats" : " in dollars"}.
        In-sample, not a prediction.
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
            Each box is the middle half of the six {axDisplay} runs for one {ayDisplay},{" "}
            {metric === "sats" ? "in sats α" : "in equity α"}; the line across it is the median, the whiskers the rest. A
            box clear of zero is robust, a box straddling it is a coin toss.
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
                metric === "sats" ? "in sats" : "in dollars"
              }: the boxes would be one line.`}{" "}
          {metric === "sats"
            ? "Sats α can only read −100% once a strategy exits to fiat. Switch to Equity α to compare the dollars."
            : "Switch to Sats α to compare the BTC stacked."}
        </p>
      )}
    </section>
  )
}
