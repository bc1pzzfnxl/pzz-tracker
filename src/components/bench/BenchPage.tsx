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
import { LineSparkline } from "@/components/charts/sparkline"
import { ChartTooltip } from "@/components/charts/tooltip"
import { waterfallData } from "@/components/charts/waterfall"
import { XAxis } from "@/components/charts/x-axis"
import { YAxis } from "@/components/charts/y-axis"
import { cachedBenchCandles, loadBenchCandles } from "@/lib/bench/cache"
import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import { splitOutcome } from "@/lib/bench/decompose"
import { runBench, type BaselineType, type BenchPoint, type BenchResult, type Ohlc } from "@/lib/bench/engine"
import {
  buildStrategy,
  defaultParams,
  describeStrategy,
  STRATEGIES,
  type ParamSpec,
  type ParamValues,
  type Strategy,
} from "@/lib/bench/strategies"
import { formatCompactSats, formatMdd, formatSats, formatSignedPct, formatSignedUsd, formatUsd } from "@/lib/bench/format"
import type { BenchStep } from "@/lib/bench/steps"
import { Slider } from "./Slider"
import { StepCard, Stepper, useStepFlow } from "./Wizard"

type Status = "loading" | "ready" | "error"

/** One strategy's equity over the window, keyed by its id. */
type FieldRun = { id: string; points: BenchPoint[] }

const shortDay = (t: number) =>
  new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })

const usd = formatUsd
const sats = formatSats

function unitFor(name: string): string {
  if (name === "baseBuy" || name === "dipBuy" || name === "takeProfit") return "%"
  if (name === "maxMult") return "x"
  if (name === "ratio") return "x"
  return ""
}

function fmtParam(spec: ParamSpec, v: number | string | boolean): string {
  if (typeof v === "boolean") return v ? "On" : "Off"
  if (typeof v === "string") return v
  const rounded = spec.kind === "int" ? Math.round(v) : Math.round(v * 100) / 100
  return `${rounded}${unitFor(spec.name)}`
}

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

/** The bench as a four-step setup — strategy, how it trades, money, results —
 *  with the card sliding between steps. The stepper decides where you are, the
 *  step decides what the pane shows. Header and page chrome live in AppShell;
 *  this stays mounted (hidden) across tab switches so its state survives. Data
 *  loads lazily on first activation. */
export function BenchBody() {
  const [status, setStatus] = React.useState<Status>("loading")
  const [source, setSource] = React.useState<"binance" | "mempool" | null>(null)
  const [candles, setCandles] = React.useState<Ohlc[]>([])
  const [strategyId, setStrategyId] = React.useState("MA_CROSS")
  const [params, setParams] = React.useState<ParamValues>(() => defaultParams(describeStrategy("MA_CROSS")))
  const [feeBps, setFeeBps] = React.useState(10)
  const [dca, setDca] = React.useState(50)
  const [capital, setCapital] = React.useState(1000)
  const [periodYears, setPeriodYears] = React.useState(4)
  const [baseline, setBaseline] = React.useState<BaselineType>("PURE_DCA")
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

  // Choosing a strategy is the whole answer to step 1, so that step hands over on
  // its own — after a 200 ms beat, so the pressed pill is seen before the card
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

  const pickStrategy = (id: string) => {
    setStrategyId(id)
    setParams(defaultParams(describeStrategy(id)))
    setPlaying(false)
    if (step === "strategy") {
      clearAuto()
      autoRef.current = window.setTimeout(() => {
        autoRef.current = null
        go("trades")
      }, 200)
    }
  }

  const setParam = (name: string, v: number | string | boolean) => {
    setParams((p) => ({ ...p, [name]: v }))
    setPlaying(false)
  }

  const resetParams = () => {
    setParams(defaultParams(describeStrategy(strategyId)))
    setPlaying(false)
  }

  const resetMoney = () => {
    setFeeBps(10)
    setDca(50)
    setCapital(1000)
    setPeriodYears(4)
    setBaseline("PURE_DCA")
    setPlaying(false)
  }

  const built = React.useMemo<Strategy | undefined>(() => {
    try {
      return buildStrategy(strategyId, params)
    } catch {
      return undefined
    }
  }, [strategyId, params])

  // One shared window for the hero AND every grid cell: full candle array in,
  // explicit start out. Slicing by years before warmup carved the warmup out
  // of the chosen window, and a per-cell warmup start made each grid row a
  // different simulation (different days, built-in price, invested capital).
  const windowDays = periodYears >= 4 ? candles.length : Math.round(periodYears * 365)
  const windowStart = Math.max(0, candles.length - windowDays)
  const runCfg = React.useMemo(
    () => ({
      initialCapital: capital,
      weeklyDCA: dca,
      feeRate: feeBps / 10_000,
      slippageRate: 0.0005,
      baseline,
      startIndex: built ? Math.max(windowStart, built.warmup) : windowStart,
    }),
    [capital, dca, feeBps, baseline, built, windowStart],
  )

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

  const curves = React.useMemo<Record<string, number[]> | null>(() => {
    if (!field) return null
    const out: Record<string, number[]> = {}
    for (const run of field) out[run.id] = run.points.map((point) => point.stratEquity)
    return out
  }, [field])

  const results =
    status === "loading" ? (
      <Notice title="Loading market data…" muted />
    ) : !built ? (
      <Notice
        title="Fix the parameters"
        body="The fast period has to stay below the slow one. Pull Fast MA back under Slow MA."
        action={<BackStep onClick={() => goStep("trades")}>Back to parameters</BackStep>}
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
        title="Strategy"
        description="Each sparkline is that strategy's own equity over the window, so picking is a comparison rather than a name."
      >
        <StrategyGroup strategyId={strategyId} onPick={pickStrategy} curves={curves} />
      </StepCard>
    ) : shown === "trades" ? (
      <StepCard
        headingRef={headingRef}
        title="How it trades"
        description={desc.name}
        action={<ResetLink onClick={resetParams}>Reset to defaults</ResetLink>}
      >
        <TradesFields
          specs={desc.specs}
          params={params}
          setParam={setParam}
          paramError={built === undefined ? "Fast MA must stay below Slow MA." : null}
        />
        <StepNext onClick={() => goStep("money")}>Continue to money</StepNext>
      </StepCard>
    ) : shown === "money" ? (
      <StepCard
        headingRef={headingRef}
        title="Money & window"
        description="Same money into both sides, so the only difference is timing."
        action={<ResetLink onClick={resetMoney}>Reset</ResetLink>}
      >
        <MoneyFields
          capital={capital}
          setCapital={setCapital}
          dca={dca}
          setDca={setDca}
          feeBps={feeBps}
          setFeeBps={setFeeBps}
          baseline={baseline}
          setBaseline={setBaseline}
          periodYears={periodYears}
          setPeriodYears={setPeriodYears}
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
        <h1 className="typo-heading-01-semibold text-fg-loud">Benchmark</h1>
        <p className="typo-label-01-medium mt-1 text-fg-soft">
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

          <p className="typo-label-01-regular mt-4 text-center text-fg-soft">
            Backtest, not advice · zero look-ahead (signals fill at next open) · fees + slippage included · optimizer is in-sample
          </p>
        </>
      )}
    </div>
  )
}

function StrategyGroup({ strategyId, onPick, curves }: {
  strategyId: string
  onPick: (id: string) => void
  /** Each strategy's equity over the window, for the pill sparklines. */
  curves: Record<string, number[]> | null
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Strategy">
      {STRATEGIES.map((s) => (
        <StrategyPill
          key={s.id}
          name={s.name}
          active={strategyId === s.id}
          values={curves?.[s.id]}
          onPick={() => onPick(s.id)}
        />
      ))}
    </div>
  )
}

/** A pill is the choice; the sparkline is the shape of that choice's equity, so
 *  picking between four is a comparison rather than four names. */
function StrategyPill({ name, active, values, onPick }: {
  name: string
  active: boolean
  values?: number[]
  onPick: () => void
}) {
  const data = React.useMemo(() => (values ?? []).map((value) => ({ value })), [values])
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      title={name}
      className={`typo-label-02-medium flex h-9 items-center gap-2 rounded-full pl-4 outline-none transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus ${
        data.length > 1 ? "pr-2" : "pr-4"
      } ${active ? "bg-surface-loud text-fg-white" : "bg-surface-white text-fg-normal pointer-fine:hover:text-fg-loud"}`}
    >
      <span className="whitespace-nowrap">{name}</span>
      {data.length > 1 ? (
        <span aria-hidden className="block w-11 shrink-0">
          <LineSparkline
            data={data}
            dataKey="value"
            width={44}
            height={16}
            animate={false}
            interactive={false}
            padding={2}
            color={active ? "color-mix(in oklab, white 72%, transparent)" : "var(--fg-soft)"}
          />
        </span>
      ) : null}
    </button>
  )
}

function DuelHero({
  result,
  frame,
  setFrame,
  playing,
  setPlaying,
  reduce,
}: {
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
            Timing and DCA stacked the same BTC here. Equity alpha compares dollars left ({pct(s.equityAlpha)}).
          </p>
        </>
      ) : (
        <>
          <p className="typo-heading-02-semibold text-fg-loud">
            {won ? "Timing beat DCA" : "DCA beat timing"} by {formatSignedPct(Math.abs(s.satsAlpha), 1).replace("+", "")} in sats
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
          <p className="typo-label-02-medium text-fg-soft">DCA sats</p>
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
            trade, so only {s.days} are left to compare. Shorten the periods, or widen the window (4Y is the longest
            loaded).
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

function TradesFields({ specs, params, setParam, paramError }: {
  specs: ParamSpec[]
  params: ParamValues
  setParam: (name: string, v: number | string | boolean) => void
  paramError: string | null
}) {
  return (
    <>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {specs.map((spec) => (
          <div key={spec.name}>
            {spec.kind === "int" || spec.kind === "float" ? (
              <Slider
                label={spec.display}
                display={fmtParam(spec, params[spec.name] ?? spec.default)}
                min={spec.min ?? 0}
                max={spec.max ?? 100}
                step={spec.step ?? 1}
                value={Number(params[spec.name] ?? spec.default)}
                onChange={(v) => setParam(spec.name, v)}
              />
            ) : spec.kind === "bool" ? (
              <Choice
                label={spec.display}
                value={(params[spec.name] ?? spec.default) === true ? "on" : "off"}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
                onChange={(v) => setParam(spec.name, v === "on")}
              />
            ) : (
              <Choice
                label={spec.display}
                value={String(params[spec.name] ?? spec.default)}
                options={(spec.options ?? []).map((o) => ({ value: o, label: o }))}
                onChange={(v) => setParam(spec.name, v)}
              />
            )}
          </div>
        ))}
      </div>
      {paramError && <p className="typo-label-02-medium mt-4 text-danger-strong">{paramError}</p>}
    </>
  )
}

function MoneyFields({
  capital,
  setCapital,
  dca,
  setDca,
  feeBps,
  setFeeBps,
  baseline,
  setBaseline,
  periodYears,
  setPeriodYears,
}: {
  capital: number
  setCapital: (v: number) => void
  dca: number
  setDca: (v: number) => void
  feeBps: number
  setFeeBps: (v: number) => void
  baseline: BaselineType
  setBaseline: (v: BaselineType) => void
  periodYears: number
  setPeriodYears: (v: number) => void
}) {
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <Slider
        label="Start capital"
        display={usd(capital)}
        min={250}
        max={10000}
        step={250}
        value={capital}
        onChange={setCapital}
      />
      <Slider
        label="Weekly DCA"
        display={baseline === "LUMP_SUM" ? "— (lump sum)" : `${usd(dca)}/wk`}
        min={0}
        max={200}
        step={5}
        value={dca}
        onChange={setDca}
        disabled={baseline === "LUMP_SUM"}
      />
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
        label="DCA style"
        value={baseline}
        options={[
          { value: "PURE_DCA", label: "Weekly buy" },
          { value: "LUMP_SUM", label: "Lump sum" },
        ]}
        onChange={(v) => setBaseline(v as BaselineType)}
      />
      <Choice
        label="Window"
        value={String(periodYears)}
        options={[
          { value: "1", label: "1Y" },
          { value: "2", label: "2Y" },
          { value: "4", label: "4Y" },
        ]}
        onChange={(v) => setPeriodYears(Number(v))}
      />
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

function Ledger({ result, peloton, unit, onUnitChange }: {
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
          <p className="typo-label-02-medium text-fg-soft">Gap to DCA · dollars</p>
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
