# 0008: The benchmark reads as three steps, not one screen

> Superseded by the **Workbench** layout: the stepper and `useStepFlow` are gone,
> profiles stay visible on the left and the right pane moves through empty →
> Money → Results. See `lat.md/bench.md` and ADR 0011.
>
> Amended by [0010](0010-cards-and-money.md): the Trades step no longer exists —
> its parameters moved onto the back of each strategy card — so the wizard is
> Strategy → Money → Results. The motion and reachability rules below are
> unchanged.

## Context

The bench was a configuration screen: the verdict and the race at the top, the
two cards of parameters side by side under them, then the tabs. Every control on
the page had the same weight, and the result sat *above* the inputs — so the page
opened by showing an answer to a question nobody had been asked yet, and the
thing a first-time visitor must decide (which strategy?) was a small row of pills
between the title and the chart.

It also asked everything at once. "How it trades", "money & window", the fee, the
window and the baseline were four unrelated questions competing for one glance,
and on a phone they became a long scroll with the result at neither end.
## Decision

**Steps, one card at a time.** Strategy → Money → Results, with a stepper that
never moves while the card below it leaves and arrives.

- **The stepper answers the click, the card follows.** `step` (where the stepper
  points) and `shown` (what is painted) differ for the 110 ms of the exit, and
  the content swaps while the card is at `opacity: 0`. That single tree is what
  keeps one set of DOM ids inside the panel: rendering a second copy of the
  Results step to fade it out would duplicate `main#bench-content`, every chart
  id and every tab, and screen readers would read both.
- **The slide carries the direction**: forward enters from the right and leaves
  to the left, back is mirrored. 28 px, `cubic-bezier(0.2, 0, 0, 1)`; 110 ms out,
  210 ms in.
- **The height is measured, not `auto`**: the wrapper animates from the old card's
  height to the new one's over 200 ms, so the page below settles instead of
  jumping under a card that is not there yet.
- **The strategy step hands over on its own**, 200 ms after `Choose` — a choice
  is the whole answer to that step. Every other step has one explicit forward
  button, never disabled: a slider cannot be "wrong" to type, and a dead button
  is a dead end.
- **Every step stays reachable at all times.** The old page carried the rule
  in a comment ("strategy is always reachable, so an invalid parameter can never
  trap the user"); the stepper makes it structural. When the parameters do not
  build, the Results step says what is wrong and offers the step that fixes it.
- **Focus goes to the new step's heading** (`tabIndex={-1}`), which is the APG
  wizard behaviour: the step change is announced by the new content, not by the
  motion.

## Consequences

- The bench is now a linear read on first visit and a two-click loop afterwards:
  tweak a parameter, press the step that shows the result. A backtester is an
  iteration, not a form, and the wizard trades some of that immediacy for a page
  that can be understood in one pass. A compact result line under the stepper, or
  a live result column on wide screens, would restore it later without touching
  the step model.
- One React tree means one set of ids, but it also means the leaving step cannot
  stay interactive: it is only painted while it fades.
- `overflow: clip` on the panel wrapper is what makes the card leave the frame;
  it also means nothing inside the panel may overflow it, so a future popover in
  a step has to render outside that wrapper.
- The Strategy and Money cards are the step shape; Results is a flat section
  because it is already made of cards. Both come from the same `StepCard`, so a
  future fourth step costs one entry in `STEPS`.
