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
top of the question. The swap plays a 200 ms fade-and-lift; reduced motion skips
it.

### A dead end names its exit

When the parameters cannot build, or the window has too little history, the
Results pane says so and offers the pane that fixes it (the profile, or Money)
rather than leaving the user on an explanation.

## The profile list

Each sidebar row is one strategy: tag, name, a meta line, a signed alpha pill and
an arrow.

The meta line carries the trade count, plus `ends in cash` when it does. The chosen
row uses `bg-accent-tint` with an accent check; its alpha reads equity alpha when
the run ends in cash and sats alpha otherwise, with a trending icon in addition
to the colour. Unavailable profiles show why (`Needs 4 years`, a build error) in
the meta line and a neutral dash pill.

The sidebar reads the same runs as the results: the chosen profile reflects the
live parameters and the result, while the other three keep their defaults so
dragging a slider reruns one profile rather than four.

## Parameters

The chosen profile's real parameter controls live in the Money pane under
`Profile parameters`.

They are sliders for numeric specs and segmented controls for boolean or
enumerated specs. Tuning updates the sidebar alpha and the result on
the spot; changing the profile resets the parameters to that profile's defaults,
and `Start over` resets the profile, money and pane.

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

## Results

The Results pane holds the duel verdict, the two tinted sat counters, the replay
timeline and the two result tabs.

The verdict opens with an outcome pill (`Beat DCA`, `Lagged DCA`, `Ended in
cash`, `Dead heat`, `Never bought`; icon plus colour), the Strategy cards and
series use the accent tint and the baseline uses the data amber, then two tabs,
Curves & metrics and Parameter grid, act as a real tablist with arrow, Home and
End keys. Keeping Strategy in the accent means a strategy is never mistaken for a
positive outcome. The bottom row returns to
Money, the profile list, or `Start over`.

## Caveats

The palette is global: the wallet and the benchmark share the same vivid ramps
([[docs/adr/0011-vivid-bench-palette.md]]).

The prototype-only `StrategyRow` and `Wizard` components are no longer imported
by the bench page; the untracked prototype surface under
`src/components/prototypes/` still uses them.
