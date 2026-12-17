# Benchmark

The Second pane backtests four strategies against DCA over the same window on a
workbench: profiles stay on the left, the question being answered fills the
right pane.

## The workbench

`BenchBody` ([[src/components/bench/BenchPage.tsx#BenchBody]]) keeps the
profiles on the left and one question pane on the right.

The panes are `empty` → `money` → `results`. There is no stepper. Choosing a
profile opens `money`, `Run the
backtest` opens `results`, and changing your mind returns to either pane without
losing the run. Results are unreachable until a profile and a plan both exist.

The left list stays visible and sticky on wide screens; below `lg` it stacks
above the pane and the page scrolls the pane into view when it changes. A pane
swap focuses the new heading, so keyboard and screen-reader users land at the
top of the question. The swap plays a 200 ms fade-and-lift; reduced motion
softens it to a single 150 ms opacity fade.

### A dead end names its exit

When the parameters cannot build, or the window has too little history, the
Results pane says so and offers the pane that fixes it (the profile, or Money)
rather than leaving the user on an explanation.

## The profile list

Each sidebar row is one strategy: tag, name, a meta line, a signed alpha pill and
an arrow.

The meta line carries the trade count, plus `Ends in cash` when it does. The
chosen row is marked by one shared accent tint (`bg-accent-tint` with an accent
border) that sits behind the rows and slides between them over 260 ms with the
repo's `--ease-out` token; the accent check pops in place. With no profile chosen
(`empty`), the tint is hidden. Reduced motion snaps the tint to its row instead
of sliding it. Its alpha reads equity alpha when the run ends in cash and sats
alpha otherwise, with a trending icon in addition to the colour and a unit suffix
(`USD` or `sats`) inside the pill so the two readings are never confused.
Unavailable profiles show why (`Needs 4 years`, a build error) in the meta line
and a neutral dash pill. The intro copy under the sidebar heading states the same
rule: each pill is the profile's sats alpha against the baseline, or its equity
alpha in dollars for a run that ends in cash.

The sidebar reads the same runs as the results through the run-policy module
([[src/lib/bench/run.ts#sidebarProfiles]]): the chosen profile reflects the
live parameters and the result, while the other three keep their default runs
so dragging a slider reruns one profile rather than four.

## Parameters

The chosen profile's real parameter controls live in the Money pane under
`Profile parameters`.

They are sliders for numeric specs and segmented controls for boolean or
enumerated specs. Tuning updates the sidebar alpha and the result on
the spot; changing the profile resets the parameters to that profile's defaults,
and `Start over` resets the profile, money and pane.

An invalid combination is flagged on the controls it names, not in the list:
building the strategy throws a
[[src/lib/bench/strategies.ts#StrategyBuildError]] carrying the offending
parameter names, and [[src/components/bench/BenchPage.tsx#StrategyParams]] marks
each of those sliders in the danger ramp (label and value `text-danger-strong`,
fill `bg-danger`, thumb ring `ring-danger/50`, colour transitions 150 ms) and
shows one inline alert line below the grid (`role="status"`, `TriangleAlert`,
danger tint, 160 ms rise-and-fade entrance keyed on the parameter set so
dragging does not replay it; reduced motion shows it in place). The profile row
stays neutral (`Check parameters`, grey dash pill) and `Run the backtest` goes
muted (`aria-disabled`); clicking it keeps the reader in the panel and focuses
the first offending control instead of opening Results. A valid combination
clears the alert and restores the accent fill.

## Strategy descriptions

The Money pane opens with the chosen profile's real trading rule under `How this
profile works`: [[src/lib/bench/strategies.ts#StrategyProfile]] carries a `rule`
sentence and `Enter`, `Exit`, `Cash` rows, shown above the money controls.

It sits in a neutral surface under the pane intro. Each row states what the
strategy actually does with its parameters:

| Profile | Enter | Exit | Cash |
| --- | --- | --- | --- |
| Dual MA Crossover | fast MA (SMA or EMA) crosses above slow, or window opens bullish on the first decidable day | slow crosses above fast, selling all to cash; `Exit to fiat` off holds through | waits while fast is below slow; deposits wait for the next bullish cross |
| RSI Dip Accumulator | RSI under oversold buys `Dip Buy %` of cash each day; new money with RSI at or under 70 buys `Base Buy %` (initial capital included) | RSI above `Take Profit RSI` sells `TP Sell %` of BTC; 0 never sells | dry powder waits for a dip or a later deposit landing at RSI 70 or below |
| MACD Momentum Trend | MACD crosses above signal, or window opens bullish and the filter allows it | MACD crosses below signal, all BTC to cash | holds cash between signals; zero-line filter skips bullish crosses at or above zero |
| 200W SMA Valuation | close / trend SMA at or under `Overvalued x` spends all cash at next open | never sells; only stops buying | hoards deposits while the ratio is above `Overvalued x`, deploys once under |

## The money model

Money asks one question — how does it get in — and the baseline follows from the
answer ([[src/lib/bench/money.ts#moneyPlan]]):

The baseline's name in the copy follows the plan: `DCA` for weekly plans and
`Buy and hold` when everything goes in on day one. The verdict, the gap chart and
the metrics table all read that one label.

| Mode | Fields | Engine |
| --- | --- | --- |
| Invest now | start capital | `initialCapital > 0`, no weekly, baseline `LUMP_SUM` |
| Invest weekly | weekly amount | `initialCapital = 0`, weekly, baseline `PURE_DCA` |
| Both | both | both, baseline `PURE_DCA` |

The pane prints what the plan really puts in over the simulated window, counted on
the same Monday boundaries the engine injects on
([[src/lib/bench/engine.ts#weeklyDeposits]]), in an accent-tinted band with a
wallet icon, and warns when the weekly stream is under a tenth of the lump sum
(`isNoisyPlan`).

The window is derived from the series actually loaded
([[src/lib/bench/windows.ts#windowOptions]]): the candle route serves 2,920 days,
so only the 1Y/2Y/4Y options those candles can cover are offered, the pane opens
on two years, and a stale choice is reset when a shorter feed lands. At 1,500
candles the 200-week profile had only ~100 simulated days even in 4Y; 2,920 gives
it a real window everywhere, and the mempool fallback is resampled to one close
per day.

### Run policy

[[src/lib/bench/run.ts]] owns the bench's run policy so the page cannot restate it.

[[src/lib/bench/run.ts#startIndexFor]] derives the effective start index
`max(window start, strategy warmup)`, so no run begins before its own indicators
are valid. [[src/lib/bench/run.ts#classifyProfile]] classifies a profile as ok,
invalid params, needs-window (with the `Needs N years` or `Needs more history`
reason) or run error, keeping the same error strings and flags the sidebar shows.
[[src/lib/bench/run.ts#resultEndsInCash]] is the single ends-in-cash rule (final
point `stratSats === 0`, never the scrubbed frame) shared by the sidebar rows
and the duel verdict.

The sidebar, the envelope band and the parameter grid share the same default runs
and window policy instead of repeating backtests. [[src/lib/bench/run.ts#runSelection]]
runs the selected profile once; [[src/lib/bench/run.ts#defaultProfileRuns]]
computes the other profiles at their defaults once and retains their raw points;
[[src/lib/bench/run.ts#sidebarProfiles]] builds the rows from those runs; and
[[src/lib/bench/run.ts#buildField]] feeds the band from the same default
outcomes with no second `runBench` call. Each default row keeps its own honest
start (`max(window start, strategy warmup)`), so on short feeds a profile can
start later than the selected run. [[src/lib/bench/run.ts#buildField]] aligns
each other run's points to the selected run's dates by timestamp (`t`) through
[[src/lib/bench/run.ts#alignPoints]], leaving a day before that run's start
absent rather than shifting the series or substituting zero. On the normal
2,920-candle feed every run shares the window and the plot is unchanged.

The grid runs 36 backtests on the selected window through
[[src/lib/bench/run.ts#evaluateGrid]], each cell floored at its own strategy
warmup so no cell starts before its indicators are valid; invalid combinations
become `NaN`, never a plausible zero. [[src/lib/bench/run.ts#gridAxes]] and
[[src/lib/bench/run.ts#axisValues]] own the axis values and display labels. The
contribution promise uses the same effective start through
[[src/lib/bench/run.ts#contributionFor]].

## Results

The Results pane holds the duel verdict, the two tinted sat counters, the replay
timeline and the two result tabs.

All of it stacks in one full-width column: the verdict, both counters, the
timeline, the curves, the metrics table, the gap chart and the money split share
the same left and right edges, so every plot and its stats line up vertically.

The Results pane labels its three overline roles (Profiles, Money & window, Results) in accent blue; the metrics table colours its Strategy header accent blue and its Baseline header and values data amber, and supporting copy reads `fg-normal` (the chart axis label token too) instead of `fg-soft`.

The verdict opens with an outcome pill (`Beat DCA`, `Lagged DCA`, `Dead heat`,
`Never bought`, or a neutral `In cash · beat DCA by 74.6% in dollars` when the
run ends in cash; icon plus colour), the Strategy cards and series use the accent
tint and the baseline uses the data amber, then two tabs, Curves & metrics and
Parameter grid, act as a real tablist with arrow, Home and End keys. Keeping
Strategy in the accent means a strategy is never mistaken for a positive outcome.
The bottom row returns to Money, the profile list, or `Start over`.

Ending in cash is a state, not a defeat: the pill is neutral and states the
dollar comparison, since a run holding no BTC reads −100% in sats by construction.
The Strategy card label follows the scrubbed day rather than the final state:
`Strategy sats` while it holds BTC, `Strategy · no BTC yet` at the start before
its first buy, `Strategy · sold out · in cash` when it sold out and never bought
back, `Strategy · in cash` for any other flat day, and `Strategy · never bought`
when the rule never fired. A flat day also appends `· all in cash` to the dollar
figure under the card.

Choosing a profile that ends in cash opens the Parameter grid measured in equity
alpha (and the curves in dollars); other profiles open it in sats alpha. A manual
pick in either control sticks until another profile is chosen, and the Sats alpha
and Equity alpha readings both stay one click away.

One vocabulary names the two readings across the whole pane: **sats alpha** and
**equity alpha** for the percentages ("Sats alpha" / "Equity alpha" on labels and
in the Lab's `Measured in`, lowercase in running prose), never an `α` glyph or
`Eq α`; **dollars** / **sats** for units in prose, with **USD** only as the
compact suffix inside the sidebar pill. The curves panel title echoes the unit
control (`Curves in dollars` / `Curves in sats`), and the Lab footnote says which
alpha the grid is measured in.

### The run scene

Pressing `Run the backtest` plays a duel on the equity chart first, then hands the pane over to the verdict and the detailed stats.

[[src/components/bench/DuelStage.tsx#DuelStage]] is that duel: the two equity
curves in dollars (Strategy against the baseline, DCA or buy and hold) race
across the chart for `DUEL_RACE_MS` (3.6 s) on
[[src/lib/bench/reveal.ts#easeInOutCubic]], then settle for `DUEL_SETTLE_MS`
(520 ms) and hold on the settled verdict pill for `DUEL_HOLD_MS` (280 ms)
before the results take over at `DUEL_MS` (4.4 s,
[[src/lib/bench/reveal.ts#DUEL_MS]]). The legend carries the live dollar values
of both curves; the leader pill (Strategy leads, DCA leads or Level, with the
signed gap) pops on every change (`bench-pop`); the tug-of-war bar under the
legend swings its boundary and knob with `tanh(gap / 600)`; crossing rings flare
where the lead changes outside the ±$20 dead band; buy/sell dots bloom as the
front reaches them; the leading head sends a slow ping (`bench-ping`). The duel
shows no sats counters: [[src/components/bench/BenchPage.tsx#BenchBody]] mounts
`DuelStage` instead of the results body while `scene === "duel"`.

At `DUEL_RACE_MS` the finish settles: the winner's ring expands over
`DUEL_SETTLE_MS` and the header pill swaps to the verdict pill
([[src/components/bench/BenchPage.tsx#duelOutcome]], shared with `DuelHero`);
the hold keeps that pill on screen before the hand-off. At `DUEL_MS` the results
body mounts without one blanket fade: its blocks land on the beats in
[[src/lib/bench/reveal.ts#RUN_LAND]] through `bench-land` (opacity plus a short
translateY, delay / duration / travel passed as CSS custom properties). The
verdict pill leads (280 ms, 6 px, at 0 ms), the headline follows (360 ms, 8 px,
at 80 ms) with its explanation (340 ms, 6 px, at 140 ms), then the two KPI
cards (300 ms, 8 px, at 200 / 250 ms), the Timeline card (240 ms, 10 px, at
300 ms) and the curves card (240 ms, 10 px, at 340 ms). The metrics table, gap
chart and money waterfall follow at the slots in
[[src/lib/bench/reveal.ts#RUN_STEP_AT_MS]] (400 / 480 / 560 ms after the
hand-off, rising 10 px over 240 ms via `bench-reveal-rise`; the two cascade
charts mount on their slot with a 600 ms reveal). The scene settles 1,200 ms
after the hand-off. The durable `EquityCurves` chart mounts static
(`animationDuration={0}`) because the duel already drew the race; `GapCurves`
and `GapSplit` freeze their reveal duration at mount so later steps never
retrigger the chart library's reveal state machine.

The scene never blocks: a click anywhere in the Results pane, `Escape`, the
`Skip` button in the duel footer while racing or the Timeline row's `Skip` slot
while the cascade plays cuts to the results flat at once (final frame, every
stat, no reveal classes or chart reveals). With `prefers-reduced-motion` (live
`useReducedMotion`) the duel is skipped entirely and the results land flat in
one 150 ms fade; a mid-scene change does the same. `▶` (`Replay the duel`)
replays the whole run scene, duel then results, and is disabled during the
hand-off and under reduced motion. Reveal classes are dropped once settled
(`flat`), so leaving the ledger hidden behind the Parameter grid tab and coming
back never replays the cascade from `display: none`; the ledger stays mounted
(hidden) behind that tab and the grid's box plots reveal only on their first
visit. The timeline row keeps a fixed `Skip` slot so the slider never shifts
while the hand-off's Skip button comes and goes; its label row wraps instead of
squeezing the date.

### Trade points

`EquityCurves` in [[src/components/bench/BenchPage.tsx#EquityCurves]] marks every
trade from `BenchResult.trades` on the strategy curve on its fill day.

The trade's `time` matches the `t` of the candle it filled on, so the marker
sits on that day's strategy point; one pending signal per candle means a point
holds at most one trade. Two `Scatter` series (`buy`, `sell`) draw the dots:
green `--positive` for buys, red `--danger` for sells. The legend adds `Buy` or
`Sell` only when that side traded, and the tooltip appends `Buy · tag` or
`Sell · tag` with the fill price. Above 40 trades (weekly-deposit profiles) the
dots shrink from radius 4 to 2.25 so a hundred buys read as a dotted trace
instead of burying the line.

## Caveats

The palette is global: the wallet and the benchmark share the same vivid ramps
([[docs/adr/0011-vivid-bench-palette.md]]).

Amber is reserved for the baseline (the DCA or buy-and-hold series, its card and
its controls). Caveats about trust — the short-window notice under the replay and
the noisy-plan note in Money — use a neutral `Caveat` box with a warning icon, so
a warning can never read as a data series. See
[[src/components/bench/BenchPage.tsx#Caveat]].

The retired prototype surface (`StrategyRow`, `Wizard`, the step flow and the
vendored collapsible) has been removed; the Workbench in
[[src/components/bench/BenchPage.tsx#BenchBody]] is the only bench UI.
`ProfileRun` and the run policy live in [[src/lib/bench/run.ts]].
