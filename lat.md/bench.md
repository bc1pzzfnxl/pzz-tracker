# Benchmark

The second pane backtests four strategies against DCA over the same selected
date range on a one-column workbench: the strategy switcher sits at the top,
then the full-width `Set up` section, then the full-width `Curves & data`
section.

## The workbench

`BenchBody` ([[src/components/bench/BenchPage.tsx#BenchBody]]) is one vertical
column of full-width sections inside the shared shell frame
([[src/styles/global.css|global.css]] `.shell-frame`), capped at 1920px on large
screens while prose keeps its `max-w-prose` measure.

The static boot skeleton in [[src/pages/index.astro]] uses the same frame so
hydration does not shift it:

1. `Profiles` — four strategy cards in a responsive grid (`sm:grid-cols-2
   xl:grid-cols-4`, one column on phones) at the top.
2. `Set up` — the chosen profile's rule guide, `MoneyFields`, `Profile
   parameters`, then `Reset money` and `Run the backtest`.
3. `Curves & data` — the live `Rule lab` full width (price and indicator lanes
   side by side at `xl`, stacked below; each with its X axis), then the Results
   block below it.

`Dual MA Crossover` is selected on arrival (`pane = "money"`), so the page is full
from the first paint; choosing a strategy card reopens `Set up` and resets that
profile's parameters to defaults. There is no sidebar, stepper or `empty` pane.
`Run the backtest` sets `pane = "results"`, mounts the duel and results below
`Rule lab`, and moves focus and scroll to the Results heading (smooth, or instant
under reduced motion). `Adjust the money` scrolls back to `Set up` while keeping
the results visible; `Start over` resets to `Dual MA Crossover`, money defaults
and the pre-run placeholder while focusing the `Profiles` heading.

The section titles (`Set up`, `Curves & data`, `Results`) share the
`typo-heading-01-semibold` step under the page `h1`, beneath
`typo-label-01-semibold` uppercase overlines. The date range pill and calendar
popup in [[src/components/bench/DateRangeField.tsx#DateRangeField]] keep 16px
text and 44px touch targets on coarse pointers so iOS Safari never zooms the
page.

### A dead end names its exit

When the parameters cannot build, or the selected date range has too little
history, the Results block names the reason and its `BackStep` scrolls back to
`Set up` where the controls live instead of hiding the setup.

## The strategy switcher

The top `Profiles` section is a full-width card with the four profiles as
strategy cards (responsive grid): the `Profiles` heading sits above its intro
paragraph, both left-aligned, then the cards carry tag, name, meta line and
signed alpha pill.

A `Caveat` under the intro states that the card figures are historical
in-sample results and that the best setting is selected on the same period and
can be overfit.

The grid is `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`; each card shows tag,
name, a meta line (`Ends in cash · N trades`) and a signed alpha pill with icon
and unit (`USD` or `sats`). When a profile's indicator warmup pushes its first
simulated day past the selected start, the meta line prefixes
`Starts <date>` and carries a hover title explaining why; profile runs expose
that first timestamp as `ProfileRun.startTime`. Cards without a value show the
reason (`Check parameters`, `Unavailable in this date range`) and a neutral
dash pill.

One shared accent tint (`bg-accent-tint` with `border-accent-border`) glides
behind the cards: the box sits at the measured `left/top/width/height` while
the slide runs on `transform` only over 260 ms `--ease-out` (width and height
snap, so layout never animates); below `xl` it slides in two dimensions as the
grid wraps. Reduced motion snaps it immediately. The selected card carries the accent check
and accent tag; cards keep `aria-pressed`, a `focus-visible` ring and the short
press scale. The switcher reads the same runs as the results through the
run-policy module ([[src/lib/bench/run.ts#sidebarProfiles]]): the chosen profile
reflects live parameters and result, the other three keep default runs so
dragging a slider reruns one profile, not four.

## Parameters

The chosen profile's real parameter controls live in the full-width `Set up`
section under `Profile parameters`.

They are sliders for numeric specs and segmented controls for boolean or
enumerated specs. A spec marked `hidden` is owned by a strategy phase instead:
Dual MA's `exitToFiat` choice lives in its Exit phase and is omitted from the
generic `Profile parameters` grid (and from its loading skeleton). Tuning updates the strategy card alpha and the result on
the spot; changing the profile resets the parameters to that profile's defaults,
and `Start over` resets the profile, money and results.

Slider moves stay immediate inside the control: [[src/components/bench/Slider.tsx#Slider]]
owns a draft value for the thumb (with a sent-value queue so a later external
reset or profile switch adopts the prop) and hands the numeric value to
[[src/components/bench/BenchPage.tsx#BenchBody]] on a React transition, guarded
by an epoch so a reset drops stale steps. The selected run, default runs,
strategy card alphas, envelope band, contribution copy and the Rule lab's
`buildCurveData` input read deferred snapshots, so React renders only the moved
control urgently and yields the rest to the next key or pointer event; the
deferred render settles on the exact engine run. `Run the backtest` recomputes
from the latest control values, and resets/profile switches remount the slider
drafts so the thumb and ARIA value never disagree with the workbench.

Every editable control carries a small info button beside its label: the four
profiles' parameters come from [[src/lib/bench/strategies.ts#ParamSpec]] `hint`,
and the money fields (`Weekly buy`, `Fee`, `Date range`) carry their own hint in
[[src/components/bench/BenchPage.tsx#MoneyFields]]. `Date range` uses
[[src/components/bench/DateRangeField.tsx#DateRangeField]]: a single pill
trigger on `@ui-sdk/react/date-picker` range mode opening a styled calendar
popup ([[src/components/ui/date-picker.tsx]]) with month/year selects, weekday
grid, accent-tinted selected range and `Last year` / `Last 2 years` / `All
dates` presets; UTC days are bounded by the loaded candles and the range always
holds two ordered dates. The hint button and popup are
[[src/components/ui/info-tip.tsx#InfoTip]], built on `@ui-sdk/react/tooltip`:
hover, keyboard focus, click and tap open the tooltip (`toggleable`, 300 ms
hover delay, 80 ms close delay), Escape and outside presses close it, and the
trigger is named `Explain <label>` for assistive tech. The popup uses the chart
tooltip surface and text tokens, opens above the label aligned to its start with
12 px collision padding, and wraps at 16rem. Its entrance is a 125 ms opacity +
scale (0.97) transition from `var(--transform-origin)` with `--ease-out`; a
consecutive tooltip skips the transition (`data-instant`), and reduced motion
keeps only the opacity fade.

An invalid combination is flagged on the controls it names, not in the list:
building the strategy throws a
[[src/lib/bench/strategies.ts#StrategyBuildError]] carrying the offending
parameter names, and [[src/components/bench/BenchPage.tsx#StrategyParams]] marks
each of those sliders in the danger ramp (label and value `text-danger-strong`,
fill `bg-danger`, thumb ring `ring-danger/50`, colour transitions 150 ms) and
shows one inline alert line below the grid (`role="status"`, `TriangleAlert`,
danger tint, 160 ms rise-and-fade entrance keyed on the parameter set so
dragging does not replay it; reduced motion shows it in place). The strategy card
stays neutral (`Check parameters`, grey dash pill) and `Run the backtest` goes
muted (`aria-disabled`); clicking it keeps the reader in Set up and focuses
the first offending control instead of opening Results. A valid combination
clears the alert and restores the accent fill.

## Strategy descriptions

The `Set up` section opens with the chosen profile's real trading rule under
`How this profile works`: [[src/lib/bench/strategies.ts#StrategyProfile]] carries a `rule`
sentence and its `Enter` / `Exit` / `Cash` phases, shown above the money controls.

It sits in a neutral surface under the Set up intro. Each phase states what the
strategy actually does with its parameters. Dual MA has only `Enter` and `Exit`
phases: its `Exit` phase embeds the choice between **Sell all to cash** and
**Keep BTC** ([[src/lib/bench/strategies.ts#StrategyPhaseControl]]), shows the
selected option's consequence right below it (sold cash waits for the next
bullish cross; in Keep BTC mode the BTC stays held and new deposits wait for
that cross), and the boolean parameter stays out of the generic parameter grid.
RSI, MACD and 200W keep their own `Cash` phase describing how their dry powder
waits.
[[src/components/bench/StrategyGuide.tsx#StrategyGuide]] renders the rule and
phases as one tab at a time, using the UI
SDK `Tabs` from `@ui-sdk/react/tabs` (real tablist and panel roles,
arrow/Home/End keys, `data-selected` state). The selected marker is the SDK's
`TabsIndicator`: a white pill with the hairline shadow whose position comes from
the SDK's CSS variables and whose horizontal glide runs on `transform` only
(`translateX`, 200 ms `var(--ease-out)`; no transition on first placement, under
reduced motion, or when `data-activation-direction` is `none`), matching the
segmented controls below in `Set up`. The panel is a white bordered card whose
text wraps inside `max-w-prose` (60-75 characters), not the full card width; its
copy fades in with a 120 ms opacity-only keyframe when a phase becomes selected.
The guide is keyed by profile id so switching profiles opens again on `Enter`.

| Profile | Enter | Exit | Cash |
| --- | --- | --- | --- |
| Dual MA Crossover | fast MA (SMA or EMA) crosses above slow, or window opens bullish on the first decidable day | fast crosses below slow: inline choice **Sell all to cash** (sells all; cash and new deposits wait for the next bullish cross) or **Keep BTC** (holds through; new deposits wait for the next bullish cross) | no separate Cash phase; the Exit choice states what cash does |
| RSI Dip Accumulator | RSI under oversold buys `Dip Buy %` of cash each day; weekly deposits with RSI at or above Oversold and at or under 70 buy `Base Buy %`; deposits above RSI 70 wait | RSI above `Take Profit RSI` sells `TP Sell %` of BTC; 0 never sells | dry powder waits for a dip below Oversold or a deposit landing at RSI 70 or below |
| MACD Momentum Trend | MACD crosses above signal, or window opens bullish and the filter allows it | MACD crosses below signal, all BTC to cash | holds cash between signals; zero-line filter skips bullish crosses at or above zero |
| 200W SMA Valuation | close / trend SMA at or under `Overvalued x` spends all cash at next open | never sells; only stops buying | hoards deposits while the ratio is above `Overvalued x`, deploys once under |

## Strategy rule chart

Every profile also gets a live two-lane `Rule lab` in `Curves & data`, full
width below `Set up` ([[src/components/bench/StrategyLab.tsx#StrategyLab]]). The
price and indicator lanes sit side by side at `xl` and stack below.

The chart is built from the same engine run as the Results block:
[[src/lib/bench/curve.ts#buildCurveData]] takes the `BenchResult` and the candles,
slices the run from `result.startIndex` for `result.points.length` days (so it
stops on the selected end date), computes the indicator columns
with the production indicator helpers, and exposes actual fills plus rule
signals in `events` (buy, sell, seed, cross-up, cross-down, filtered). The
upper lane is daily candles with real buy/sell execution dots
([[src/components/bench/StrategyRuleChart.tsx#TracePriceChart]]); the lower lane
is the profile's rule indicator
([[src/components/bench/StrategyRuleChart.tsx#TraceIndicatorChart]]):

- MACD: `MACD`/`Signal` lines, histogram bars around zero (`histUp`/`histDown`),
  zero line, bull/bear cross markers, grey filtered bull crosses when the
  zero-line filter rejects a cross at or above zero, and a filtered seed marker.
- RSI: fixed `0..100` domain, oversold/danger bands, Oversold / Base buy max 70 /
  Take Profit RSI dashed lines, and actual buy/sell dots.
- Dual MA: fast and slow averages with cross-up/cross-down markers; a
  cross-down is grey filtered when the Exit choice is `Keep BTC`.
- 200W: price / trend SMA ratio with the `Overvalued x` threshold and deploy
  dots.

Tooltips show the date, OHLC and the day's rule events on each lane. Executed
buys and sells carry the engine's exact fill ([[src/lib/bench/engine.ts#TradeFill]]
on `RuleEvent.fill` and `CurveMark`): bought or sold BTC, sats equivalent, unit
fill price, gross USD value, fee and net USD cash flow (net spent for a buy, net
received for a sell). Signal-only events and days without an execution show no
quantity. The
threshold handles below the chart map editable thresholds (`oversold`,
`overbought`, `ratio`) to `setParam` with valid-step `-`/`+` buttons; fixed
thresholds (`baseMax`, `zero`) are read-only badges. The chart is `aria-label`led
on each lane; parameter controls live above in Set up's auto-fit `180px`
grid. No new dependency: all charts are the vendored Bklit components and
project tokens. Rule lab updates snap statically on each tuning change
(`animationDuration={0}`, `yDomainTween={false}`, `yDomainTweenDuration={0}`)
instead of re-morphing paths and y-domains while a slider drags.

[[src/lib/bench/curve.property.test.ts]] is a Tear property test over seeded
daily series and every strategy: chart rows, stats, marks, executed rule events
and executed-event fills must mirror the engine result, while signal-only
events carry no fill.

## The money model

Every profile receives a weekly contribution only and is compared with the DCA
baseline on the same deposit schedule ([[src/lib/bench/money.ts#moneyPlan]]).
The verdict, gap chart and metrics table all read the `DCA` baseline label.

There is no money-mode selector, `Start capital` field, `Both` mode or
noisy-plan warning; the `Set up` controls expose only `Weekly buy`, `Fee` and
`Date range`.

| Field | Engine |
| --- | --- |
| Weekly buy | `initialCapital = 0`, weekly, baseline `PURE_DCA` |

The `Set up` section prints what the plan really puts in over the simulated window, counted on
the same Monday boundaries the engine injects on
([[src/lib/bench/engine.ts#weeklyDeposits]]), in an accent-tinted band with a
wallet icon.

The date range is explicit UTC calendar days over the series actually loaded
([[src/lib/bench/windows.ts#defaultDateRange]]): the page opens on the last two
years of candles (or all available), the range picker and its calendar are
bounded by the loaded calendar, and an out-of-range selection falls back to that
default. The
candle route serves up to 2,920 days, so any range inside the loaded history can
be simulated; the mempool fallback is resampled to one close per day. Only
closed UTC days are served: today's forming candle is dropped, so the latest
selectable date is the latest closed day.
`windowBounds` maps inclusive dates to candle indices, and `resolveWindow` slices
the series at the selected end date while keeping earlier candles for indicator
warmup, so results, charts and weekly deposits all stop on the chosen day.

The `Fee` slider sets the fee rate applied to both sides; slippage is a fixed
`5 bps` per execution ([[src/lib/bench/assumptions.ts#SLIPPAGE_RATE]]) shown
under the money fields and repeated in the results footer with the active fee
rate.

### Data provenance and freshness

The workbench shows which candles produced each result and how fresh they are; the mempool fallback is called out as a warning.

The candle route returns `source` (`binance` or `mempool`), `fetchedAt` (server
build time, preserved while the edge cache serves the payload) and the
`x-pzz-cache` header (`hit`, `miss` or `bypass`); the browser keeps them in a
[[src/lib/bench/cache.ts#BenchCacheEntry]] with its own load time.
`?refresh=1` skips the edge-cache read and overwrites the canonical entry
([[src/lib/net/edge-cache.ts#withEdgeCache]]).
[[src/lib/bench/provenance.ts#describeProvenance]] turns that into the `Set up`
line and the results footer: source, candle quality, coverage, UTC fetch time
and cache state. The mempool fallback is named as flat OHLC candles with no real
wicks in Set up and in the Rule lab.

`Refresh data` bypasses both caches. Besides that, the page revalidates event
driven — at UTC midnight, when returning to the foreground after the 30-minute
memory cache expired or when the payload crossed a UTC day — never on a short
timer. Revalidation keeps controls and results in place; an identical candle
series keeps the previous array so derived runs do not recompute. When a
revalidation actually changes the series, a polite live region announces
`Price data updated · …`; a failed automatic revalidation retries after 1
minute, doubling up to 5 minutes, never faster, and stops while the tab is
hidden.

At the UTC midnight rollover, the route's payload carries an
`x-pzz-fetched-at` header and [[src/lib/net/edge-cache.ts#withEdgeCache]] runs
the route's `isFresh` predicate on every cache hit: a payload built on an
earlier UTC day is stale, so the request runs upstream again and overwrites the
canonical edge entry instead of serving yesterday's series for another hour.
Only the first request after midnight pays for the rebuild; later requests hit
the fresh entry.

An accessible `Auto-refresh` switch sits beside `Refresh data`, on by default
and persisted through [[src/lib/bench/preferences.ts#loadAutoRefresh]] /
[[src/lib/bench/preferences.ts#saveAutoRefresh]] in `localStorage`. Paused, it
disables the midnight timer, the visibility revalidation and the retry timer,
shows `Auto-refresh paused — use Refresh data to update.`, and leaves the manual
refresh available.

### Candle quality

Only closed, coherent daily series may reach a backtest; corrupt or gapped feeds fail loudly and a stale tail warns.

[[src/lib/bench/validate.ts#assertValidSeries]] is the single series-invariant
check shared by the upstream parsers and [[src/lib/bench/engine.ts#runBench]]:
finite positive OHLC, coherent wicks (`low <= min(open, close)` and
`max(open, close) <= high`), strictly increasing unique timestamps and
contiguous one-day steps with no missing day.
[[src/lib/upstream/market.ts#binanceDailyCandles]] and
[[src/lib/upstream/market.ts#mempoolDailyCandles]] drop the forming UTC day and
validate the series before returning it; a corrupt or gapped Binance response
throws instead of being silently filtered and the route falls back to mempool,
which also throws if its daily series has holes. The engine refuses an invalid
series too, so a missing day can never shift the weekly DCA calendar or turn
unknown data into plausible metrics. [[src/lib/bench/provenance.ts#isStaleSeries]]
flags a latest closed candle older than one day plus two hours of grace;
`describeProvenance` turns that into a warning beside the mempool note.

### Run policy

[[src/lib/bench/run.ts]] owns the bench's run policy so the page cannot restate it.

[[src/lib/bench/run.ts#startIndexFor]] derives the effective start index
`max(range start, strategy warmup)`, so no run begins before its own indicators
are valid. [[src/lib/bench/run.ts#classifyProfile]] classifies a profile as ok,
invalid params, needs-history (with `Needs more history` or an invalid range
reason) or run error, keeping the same error strings and flags the strategy
cards show. Both strategies and the baseline are simulated over at least 30
days after that start; an earlier end date or insufficient post-warmup history
fails explicitly instead of silently shrinking the comparison.
[[src/lib/bench/run.ts#resultEndsInCash]] is the single ends-in-cash rule (final
point `stratSats === 0`, never the scrubbed frame) shared by the strategy cards
and the duel verdict.

The strategy switcher, the envelope band and the parameter grid share the same
default runs and date-range policy instead of repeating backtests. [[src/lib/bench/run.ts#runSelection]]
runs the selected profile once; [[src/lib/bench/run.ts#defaultProfileRuns]]
computes the other profiles at their defaults once and retains their raw points;
[[src/lib/bench/run.ts#sidebarProfiles]] builds the cards from those runs; and
[[src/lib/bench/run.ts#buildField]] feeds the band from the same default
outcomes with no second `runBench` call. Each default row keeps its own honest
start (`max(range start, strategy warmup)`), so on short ranges a profile can
start later than the selected run. [[src/lib/bench/run.ts#buildField]] aligns
each other run's points to the selected run's dates by timestamp (`t`) through
[[src/lib/bench/run.ts#alignPoints]], leaving a day before that run's start
absent rather than shifting the series or substituting zero. On the normal
2,920-candle feed every run shares the date range and the plot is unchanged.

### Rolling windows

The third Results tab summarises overlapping weekly-start 1- and 2-year windows of the selected strategy against DCA; it is exploratory, not out-of-sample.

[[src/components/bench/RollingLab.tsx#RollingLab]] re-runs the selected
strategy and DCA over overlapping weekly-start windows at fixed horizons (365
and 730 daily candles) across the loaded history up to the selected end date,
through [[src/lib/bench/rolling.ts#rollingWindows]]. Each
window uses the same money plan, fees, slippage and baseline and runs through
`runBench` on the prefix ending at its window end; starts before the strategy
warmup are listed as excluded so every included window keeps the full horizon.
The per-horizon summary reports median, low, high and positive share for sats
alpha vs DCA, equity alpha vs DCA, absolute strategy/DCA return on paid-in
capital and strategy/DCA fees, alongside full coverage counts, candidate and
included start dates and window ends. A `Collapsible` reveals every candidate
window with its status and metrics. Computation is debounced on the tab, shows
a spinner while running and is explicitly exploratory, not out-of-sample.

The grid runs 36 backtests on the selected date range through
[[src/lib/bench/run.ts#evaluateGrid]], each cell floored at its own strategy
warmup so no cell starts before its indicators are valid; invalid combinations
become `NaN`, never a plausible zero. [[src/lib/bench/run.ts#gridAxes]] and
[[src/lib/bench/run.ts#axisValues]] own the axis values and display labels. The
contribution promise uses the same effective start and end date through
[[src/lib/bench/run.ts#contributionFor]]. The Parameter grid qualifies its
ranking: the intro says the same range both runs and ranks the cells, the best
line reads `Best here, in-sample`, and a `Caveat` above the table states that
the 36 cells are ranked in-sample and can be overfit, to be tested
out-of-sample rather than read as a prediction.

## Results

The Results block below `Rule lab` in `Curves & data`, revealed once
`Run the backtest` is pressed, holds the kept duel hero and the two result tabs
(`Curves & metrics`, `Parameter grid`).

The duel itself is the results hero: the equity race in dollars, its header
legend and verdict pill, the tug-of-war bar, the chart and its footer
(`Final · date`, `Replay`) stay on screen; there is no separate verdict card,
sat counter pair or timeline scrubber. A `Caveat` right under the duel states
that the results are in-sample for the selected period, that editing parameters
or picking a neighbour re-runs those same days, and that the best result can be
overfit.

All of it stacks in one full-width column: the duel, the curves, the metrics
table, the gap chart and the money split share the same left and right edges,
so every plot and its stats line up vertically. The metrics table starts with a
`Paid in` row (`result.stats.invested`, the weekly contributions shown for both
sides) before `Final equity`, `Sats stacked`,
`Max drawdown`, `Trades` (strategy trades vs baseline buys) and `Fees paid`
(strategy vs baseline, from `strategyFees` and `baselineFees`). `Max drawdown`
carries an `InfoTip` and a footer note explaining it is the largest
peak-to-trough decline of the deposit-adjusted NAV (returns chained after
removing each deposit), not raw equity. The footer also states the active fee
rate and fixed `5 bps` slippage on both sides, the total fees already deducted
from both final equities, and the candle provenance line. The engine counts
baseline buys in `baselineBuys` and fees on every baseline buy; the money-split waterfall still shows strategy
fees only.

Above the duel, `WindowSummary` shows the requested period (`Selected`), the
actually simulated dates and days (`Simulated`) and the calendar days consumed
by indicator warmup (`Warmup skipped`, from
[[src/lib/bench/windows.ts#skippedWarmupDays]]), each label with its own
`InfoTip`. The same effective window is repeated under the Rule lab card as
`Rule curve window: …` with a tooltip explaining the selected start when warmup
skipped days.

The metrics table uses the shared
[[src/components/ui/table.tsx#Table]] primitives with `Metric` / `Strategy` /
`DCA` columns: column headers carry `scope="col"`, each metric is a
`scope="row"` header, and narrow widths wrap values inside the card without a
hidden horizontal scroll. The 36-cell parameter grid is
[[src/components/bench/HeatmapGrid.tsx#HeatmapGrid]] (Table cells holding the
kit `Button`), and the Rule lab and equity legends both render through
[[src/components/ui/chart-legend.tsx#ChartLegend]]. The same shared legend and
neutral Table primitives are what the loading sample mirrors.

The bottom action row also offers `Copy manifest` and `Download JSON`. The
receipt comes from [[src/lib/bench/manifest.ts#buildRunManifest]]: manifest and
engine versions (`ENGINE_VERSION`), strategy id/name/params, fee and slippage
assumptions, contribution plan and baseline, selected and effective window with
days and warmup skipped, run metrics, candle provenance, the last candle and a
SHA-256 `snapshotHash` of the candle series computed in the browser. It is a
per-run receipt with no wallet or vault data; copy writes formatted JSON to the
clipboard with a polite status message, and download saves a `.json` file.

The page labels its overline roles (`Profiles`, `Set up`, `Curves & data`, `Results`) in accent blue; the metrics table colours its Strategy header accent blue and its DCA header and values data amber, and supporting copy reads `fg-normal` (the chart axis label token too) instead of `fg-soft`.

The duel header carries the live leader pill while racing and swaps to the
outcome pill at the finish (`Beat DCA`, `Lagged DCA`, `Dead heat`,
`Never bought`, or a neutral `In cash · beat DCA by 74.6% in dollars` when the
run ends in cash; icon plus colour). The Strategy curve and legend use the
accent tint and the baseline uses the data amber, then two tabs, Curves &
metrics and Parameter grid, act as a real tablist with arrow, Home and End
keys. Keeping Strategy in the accent means a strategy is never mistaken for a
positive outcome.
The bottom row's `Adjust the money` scrolls to `Set up` without hiding the results, and `Start over` resets profile, money and results (focusing `Profiles`).

Ending in cash is a state, not a defeat: the pill is neutral and states the
dollar comparison, since a run holding no BTC reads −100% in sats by construction.
The metrics table still reports the sats rows beside the dollar result, so both
readings stay visible without a separate KPI card.

Choosing a profile that ends in cash opens the Parameter grid measured in equity
alpha (and the curves in dollars); other profiles open it in sats alpha. A manual
pick in either control sticks until another profile is chosen, and the Sats alpha
and Equity alpha readings both stay one click away.

One vocabulary names the two readings across the whole page: **sats alpha** and
**equity alpha** for the percentages ("Sats alpha" / "Equity alpha" on labels and
in the Lab's `Measured in`, lowercase in running prose), never an `α` glyph or
`Eq α`; **dollars** / **sats** for units in prose, with **USD** only as the
compact suffix inside the strategy card pill. The curves panel title echoes the unit
control (`Curves in dollars` / `Curves in sats`), and the Lab footnote says which
alpha the grid is measured in.

### The run scene

Pressing `Run the backtest` reveals the Results block below `Rule lab`, plays a duel on the equity chart first, and keeps that duel as the Results hero: the ledger tabs and stats reveal beneath it while `Set up` stays above.

[[src/components/bench/DuelStage.tsx#DuelStage]] is that duel: the two equity
curves in dollars (Strategy against the DCA baseline) race
across the chart for `DUEL_RACE_MS` (3.6 s) on
[[src/lib/bench/reveal.ts#easeInOutCubic]], then settle for `DUEL_SETTLE_MS`
(520 ms) and hold on the settled verdict pill for `DUEL_HOLD_MS` (280 ms)
before the ledger reveals at `DUEL_MS` (4.4 s,
[[src/lib/bench/reveal.ts#DUEL_MS]]). The legend carries the live dollar values
of both curves; the leader pill (Strategy leads, DCA leads or Level, with the
signed gap) pops on every change (`bench-pop`); the tug-of-war bar under the
legend swings its boundary and knob with `tanh(gap / 600)`; crossing rings flare
where the lead changes outside the ±$20 dead band; buy/sell dots bloom as the
front reaches them; the leading head sends a slow ping (`bench-ping`). The duel
header swaps to the verdict pill ([[src/components/bench/BenchPage.tsx#duelOutcome]])
at the finish and stays on screen in its final frame: the final values, the
ring settle, `Final · date` in the footer and a `Replay` button beside
`Curves in dollars · strategy`. There is no separate verdict card, sat counter
pair or timeline scrubber; the metrics table below carries the detailed numbers.

One requestAnimationFrame loop drives the race, settle and hold without
per-frame React state: the clip width, curve heads, crossing rings, trade dots,
tug bar, legend dollar values, footer day/date and settle ring are painted
directly onto DOM/SVG refs. React renders only when the lead bucket changes
(the pill pop) or the scene swaps to its finished verdict.

At `DUEL_MS` the two result tabs and the ledger mount under the still-mounted
duel without one blanket fade. The curves card lands on
[[src/lib/bench/reveal.ts#RUN_LAND]] through `bench-land` (opacity plus a short
translateY, delay / duration / travel passed as CSS custom properties; 0 ms,
240 ms, 10 px). The metrics table, gap chart and money waterfall follow at the
slots in [[src/lib/bench/reveal.ts#RUN_STEP_AT_MS]] (400 / 480 / 560 ms after
the hand-off, rising 10 px over 240 ms via `bench-reveal-rise`; the two
cascade charts mount on their slot with a 600 ms reveal). The scene settles
1,200 ms after the hand-off. The durable `EquityCurves` chart mounts static
(`animationDuration={0}`) because the duel already drew the race; `GapCurves`
and `GapSplit` freeze their reveal duration at mount so later steps never
retrigger the chart library's reveal state machine.

The scene never blocks: a click anywhere in the Results block, `Escape`, or the
`Skip` button in the duel footer while racing cuts the hand-off flat at once
(settled duel, every stat, no reveal classes or chart reveals). With
`prefers-reduced-motion` (live `useReducedMotion`) the duel is skipped and the
whole result lands flat in one 150 ms fade, with the duel shown at its finish
frame and `Replay` disabled; a mid-scene change does the same. `Replay`
remounts the duel through `duelKey` and reruns the race in place, then the
ledger cascade follows again; it is disabled during the hand-off and under
reduced motion. Reveal classes are dropped once settled (`flat`), so leaving
the ledger hidden behind the Parameter grid tab and coming back never replays
the cascade from `display: none`; the ledger stays mounted (hidden) behind that
tab and the grid's box plots reveal only on their first visit.

### Trade points

`EquityCurves` in [[src/components/bench/BenchPage.tsx#EquityCurves]] marks every
trade from `BenchResult.trades` on the strategy curve on its fill day.

The trade's `time` matches the `t` of the candle it filled on, so the marker
sits on that day's strategy point; one pending signal per candle means a point
holds at most one trade. Two `Scatter` series (`buy`, `sell`) draw the dots:
green `--positive` for buys, red `--danger` for sells. The legend adds `Buy` or
`Sell` only when that side traded. Each [[src/lib/bench/engine.ts#BenchTrade]]
extends [[src/lib/bench/engine.ts#TradeFill]] with the engine's unrounded fill
economics: exact `btc` bought or sold, fill `price`, `grossUsd`, `feeUsd` and
explicit `netUsd` (a BUY debits gross + fee; a SELL credits gross − fee).
`EquityCurves` copies those values onto the trade day's point, and the tooltip
renders the fill block under `Buy · tag` or `Sell · tag`: bought/sold BTC and
sats, fill price, gross value, fee and net spent or net received. Days without
an execution keep only the Strategy and DCA rows and show no quantity.
Above 40 trades (weekly-deposit profiles) the dots shrink from radius 4 to 2.25
so a hundred buys read as a dotted trace instead of burying the line.

## Caveats

The palette is global: the wallet and the benchmark share the same vivid ramps
([[docs/adr/0011-vivid-bench-palette.md]]).

Amber is reserved for the baseline (the DCA series, its card and its controls).
Caveats about trust — the in-sample notices under the Profiles intro, under the
settled duel and in the Parameter grid, the short-range notice under the
settled duel and the mempool fallback warning in Set up — use a neutral
`Caveat` box with a warning icon, so a warning can never read as a data series.
See [[src/components/bench/BenchPage.tsx#Caveat]]. The page footer repeats that
results are in-sample and ranking settings on the same period can overfit.

The retired prototype surface (`StrategyRow`, `Wizard`, the step flow and the
vendored collapsible) has been removed; the Workbench in
[[src/components/bench/BenchPage.tsx#BenchBody]] is the only bench UI.
`ProfileRun` and the run policy live in [[src/lib/bench/run.ts]].
