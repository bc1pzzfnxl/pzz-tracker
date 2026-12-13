# Benchmark

The Second pane backtests four strategies against DCA over the same window, and
asks its questions one at a time.

## The four steps

Strategy → Trades → Money → Results, defined once in
[[src/lib/bench/steps.ts#STEPS]] and shown by the stepper in
[[src/components/bench/Wizard.tsx#Stepper]].

`BenchBody` ([[src/components/bench/BenchPage.tsx#BenchBody]]) renders only the
step currently painted: the strategy pills, the strategy's parameter card, the
money card, or the results. The stepper is always reachable, including while the
parameters do not build — a dead end would strand the one step that fixes them.

### Choosing hands over

Picking a strategy is the whole answer to step 1, so that step advances on its
own 200 ms later; every other step has one forward button, never disabled. The
pending hand-over is cancelled by any manual step change.

### A dead end names its exit

When the parameters cannot build, or the window has too little history, the
Results step says so and offers the step that fixes it (Trades, or Money) rather
than leaving the user on an explanation.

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
