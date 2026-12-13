# Benchmark

The Second pane backtests four strategies against DCA over the same window, and
asks its questions one at a time.

## The three steps

Strategy → Money → Results, defined once in
[[src/lib/bench/steps.ts#STEPS]] and shown by the stepper in
[[src/components/bench/Wizard.tsx#Stepper]].

`BenchBody` ([[src/components/bench/BenchPage.tsx#BenchBody]]) renders only the
step currently painted: the strategy deck, the money card, or the results. The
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

## The strategy deck

Step 1 is a 2×2 grid (one column under 640 px) of flip cards from
[[src/components/bench/StrategyCard.tsx#StrategyCard]]. The front is the profile;
the back is how it trades, its parameters, and `Choose`.

The front carries the tag, name, the rule in one sentence, its own equity
sparkline, sats alpha against DCA, the trade count and the two axis settings.

- Cards are independent: several can be open at once, and flipping one never
  flips another. Opening is inspecting; `Choose` commits the strategy *and* the
  parameters tuned on that face, then closes only that card.
- Each open card owns its draft ([[src/components/bench/BenchPage.tsx#BenchBody]]):
  tuning one profile never edits another, and closing discards only its draft.
- Only the card being dragged reruns its backtest (results are cached by
  parameter signature), so a pointer move costs one backtest rather than four.
- A card whose parameters cannot build, or whose warmup cannot fit the window,
  says why and disables its `Choose`. `windowOptions` and
  [[src/lib/bench/windows.ts#minWindowYears]] decide what the window can serve.
- The hidden face is `inert` and `aria-hidden`. Focus moves into the revealed face
  on open and back to the card on close, and `Esc` closes it.

### The flip component

The flip itself is ReactBits FlipCard, vendored in
[[src/components/bench/flip-card.tsx]]; the faces are plain kit surfaces.

Patches against the upstream component: width and height accept CSS lengths so
the card fills its grid cell, pointer handling ignores presses that start on an
interactive element (the back face hosts sliders, segmented controls and a
scroll region), a click flips front → back only — the back closes through its
✕ button or `Esc` — and the decorative pointer motion is springed, gated to
fine pointers, and front-only, so the card never tilts under the controls being
tuned on its back. The flip runs on a 180/26 spring, and turning a card over
plays a glimm sweep scoped to that card alone (`GlimmScope` inside
[[src/components/bench/StrategyCard.tsx#StrategyCard]], band only — nothing
outside the card is captured or distorted). The front carries a
cobalt → cream gradient on its border (never behind the text) and both faces
use the stronger `--border-sub` edge.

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
