# Benchmark

The Second pane backtests four strategies against DCA over the same window, and
asks its questions one at a time.

## The three steps

Strategy → Money → Results, defined once in
[[src/lib/bench/steps.ts#STEPS]] and shown by the stepper in
[[src/components/bench/Wizard.tsx#Stepper]].

`BenchBody` ([[src/components/bench/BenchPage.tsx#BenchBody]]) renders only the
step currently painted: the strategy rows, the money card, or the results. The
stepper is always reachable, including while the parameters do not build — a dead
end would strand the one step that fixes them.

### Choosing hands over

Choosing a profile is the whole answer to step 1, so that step advances on its
own 200 ms later; every other step has one forward button, never disabled. The
pending hand-over is cancelled by any manual step change.

### A dead end names its exit

When the parameters cannot build, or the window has too little history, the
Results step says so and offers the step that fixes it (Strategy, or Money) rather
than leaving the user on an explanation.

## The strategy rows

Step 1 is a database table of expandable rows from
[[src/components/bench/StrategyRow.tsx#StrategyRow]], with a column header at
`xl`: Profile, Equity, Alpha vs baseline, Trades, Settings. A closed row is the
profile at a glance; the expanded panel is how it trades, its parameters, and
`Choose`.

The row carries the tag, a `Current` chip on the chosen profile, the name, the
rule in one sentence, a compact equity sparkline, headline alpha (equity when
the run ends in cash), the trade count and the axis settings as labelled pairs
(`Fast 21`, `Slow 55`). The shared column template
([[src/components/bench/StrategyRow.tsx#STRATEGY_ROW_GRID]]) keeps the header
labels over their values. The panel adds the full equity curve and the real
parameter controls. Below `xl` the row falls back to a compact summary (tag,
name, alpha, chevron) and the panel carries the rest; below `md` the panel also
restates the rule the row drops.

- Rows are independent: several can be open at once, and expanding one never
  disturbs another. Expanding is inspecting; `Choose` commits the strategy
  *and* the parameters tuned in that panel, then collapses only that row.
- Each open row owns its draft ([[src/components/bench/BenchPage.tsx#BenchBody]]):
  tuning one profile never edits another, and collapsing keeps the draft.
- Only the row being dragged reruns its backtest (results are cached by
  parameter signature), so a pointer move costs one backtest rather than four.
- A row whose parameters cannot build, or whose warmup cannot fit the window,
  says why and disables its `Choose`. `windowOptions` and
  [[src/lib/bench/windows.ts#minWindowYears]] decide what the window can serve.
- `Esc` collapses the open row and returns focus to its trigger.

### The collapsible component

Expansion is Panelo's Collapsible over the UI SDK primitive; the panel
animates its measured height over 200 ms.

Rows size to their content — no fixed height, so nothing clips at 320 px —
the panel is hidden until expanded, and edges use the stronger
`--border-sub` token. Vendored in [[src/components/ui/collapsible.tsx]].

## The money model

Money asks one question — how does it get in — and the baseline follows from the
answer ([[src/lib/bench/money.ts#moneyPlan]]):

| Mode | Fields | Engine |
| --- | --- | --- |
| Invest now | start capital | `initialCapital > 0`, no weekly, baseline `LUMP_SUM` |
| Invest weekly | weekly amount | `initialCapital = 0`, weekly, baseline `PURE_DCA` |
| Both | both | both, baseline `PURE_DCA` |

The step prints what the plan really puts in over the simulated window, counted on
the same Monday boundaries the engine injects on
([[src/lib/bench/engine.ts#weeklyDeposits]]), and warns when the weekly stream is
under a tenth of the lump sum (`isNoisyPlan`).

The window is derived from the series actually loaded
([[src/lib/bench/windows.ts#windowOptions]]): the candle route serves 2,920 days,
so only the 1Y/2Y/4Y options those candles can cover are offered, the step opens on
two years, and a stale choice is reset when a shorter feed lands. At 1,500 candles
the 200-week profile had only ~100 simulated days even in 4Y; 2,920 gives it a
real window everywhere, and the mempool fallback is resampled to one close per day.

## The step transition

`useStepFlow` ([[src/components/bench/Wizard.tsx#useStepFlow]]) keeps two values:
`step`, which the stepper draws, and `shown`, which the card renders.

They differ for the 110 ms of the exit, and the content swaps while the card is at
`opacity: 0` — one React tree, therefore one set of DOM ids inside the panel.

[[src/lib/bench/steps.ts#stepDirection]] decides the side: forward enters from
the right and leaves to the left, back is mirrored. The wrapper animates its
measured height on every swap, so the page below settles instead of jumping.

Focus moves to the new step's heading, which is also the step's accessible name.
Under `prefers-reduced-motion` the slide is dropped, the height changes at once,
and only a 120 ms crossfade remains.

## Results

The last step is flat, not a card, because it is already made of cards: the duel
verdict, the two sat counters, the replay, then two tabs — Curves & metrics and
Parameter grid — as a real tablist with arrow, Home and End keys.
