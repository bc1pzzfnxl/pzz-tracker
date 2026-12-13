# 0010: Strategy profiles are flip cards, and the money model is one question

## Context

The wizard's first two steps were a row of pills and a parameter form. Both were
thin: the pills said four names and nothing about how each profile trades, so the
strategy step was an almost empty card, and the parameters for the choice lived on
the next step, out of sight while choosing.

The money step had a subtler problem. It asked for a start capital (250–10 000)
*and* a weekly DCA *and* a "DCA style", so the baseline was a third, invisible
variable: $10,000 now plus $10/week is a lump sum with noise, but the screen
called it a hybrid and the comparison against "weekly DCA" was meaningless. The
engine also refused `initialCapital = 0`, which made "invest only weekly" — the
default the step recommended — literally unrepresentable.

## Decision

**One flip card per profile, and the parameters on its back.** The Strategy step
is a 2×2 grid (one column under 640 px). The front is the profile: tag, name, the
rule in one sentence, its own equity sparkline, sats alpha against DCA, trade
count, and the two axis settings. The back is "how it trades" in three rows, the
real parameter controls, and `Choose`. Cards are independent: several can be
open at once, and turning one over never flips another back. Opening is
inspecting, `Choose` is deciding, and choosing commits the strategy
*and* the parameters tuned on that face, then hands over to Money after 200 ms.

- **The draft is per card.** Turning a card over copies that profile's defaults
  into a draft, so tuning one profile never edits another. Committing copies the
  draft into the run; closing throws it away.
- **Only the dragged card reruns while dragging a slider.** Open-card runs are
  cached by parameter signature, so a pointer move costs one backtest, not four.
- **A card that cannot run says so** and its `Choose` is disabled: either the
  parameters contradict each other (`fast >= slow`, red) or the indicator warmup
  cannot fit the selected window ("Needs 4 years", amber).
- **FlipCard is vendored from ReactBits** (MIT, header kept), patched only
  where the back face is interactive: width/height accept CSS lengths so the
  card fills its grid cell, pointer handling ignores presses that start on a
  control (slider, segmented control, scroll region), and a click flips
  front → back only — the back closes through its ✕ or `Esc`, never by accident
  while tuning. The holographic life is restrained and front-only: a cobalt →
  cream gradient on the front's border, a ≤6° tilt and a faint glare driven by
  the same springs, a 180/26 flip spring with no overshoot (90% of the turn in
  ~280 ms), a glimm band scoped to the turning card alone, and a
  soft shadow for separation. There is no generated art and nothing behind the
  text: the faces are plain kit surfaces (the `ChartCard` front, a bordered
  surface back) whose edges use the stronger `--border-sub` token, because
  `--border-soft` on `surface-white` measured 1.24:1 — the cards dissolved into
  the panel. An earlier iteration put a generated WebGL plate under the text; on
  screen it read as noise behind the numbers and was removed the same day.

**Money asks one question: how does it get in?**

| Mode | Fields | Engine |
| --- | --- | --- |
| Invest now | start capital | `initialCapital > 0`, `weeklyDCA = 0`, baseline `LUMP_SUM` |
| Invest weekly | weekly amount | `initialCapital = 0`, `weeklyDCA > 0`, baseline `PURE_DCA` |
| Both | both fields | both, baseline `PURE_DCA` |

The baseline follows from the mode, so "DCA style" is gone. The step prints what
the plan actually puts in over the simulated window — deposits counted on the
same Monday boundaries the engine injects on (`weeklyDeposits`) — and warns when
the weekly stream is under a tenth of the lump sum, which is where it stops
moving the needle.

`validateConfig` now accepts `initialCapital = 0` and refuses a plan that
contributes nothing at all. The day-one baseline buy is skipped when there is no
lump to buy with.

**The window is derived from the series actually loaded.** The candle route asks
for 2,920 days (~8 years); the UI offers only the 1Y/2Y/4Y options that many
candles can serve (`windowOptions`), opens on 2 years, and resets a stale choice
when a shorter feed lands. The 200-week average needs 1,399 days of warmup, so
at 1,500 candles it only ever had ~100 simulated days even in 4Y — near-zero
stats on a card that looked broken. 2,920 candles give it a full simulated
window at every option, and any window it still cannot serve says why.

## Consequences

- Choosing is a comparison of shapes, not of names, and the parameters are
  visible at the moment of choosing — at the cost of a taller Strategy step
  (440 px per card) and a back that scrolls internally for the six-parameter RSI
  profile.
- A 3D flip cannot animate with `display: none`, so both faces stay in the DOM;
  the hidden one is `inert` and `aria-hidden`, and focus moves into the revealed
  face on open and back to the card on close.
- `initialCapital = 0` makes "invest weekly" honest, and the noise warning makes
  the old 10 000/10 pairing visible instead of silently lopsided.
- 2,920 daily candles is a few-second request the first time; the idle prefetch
  already loads it before the benchmark tab is opened. The mempool fallback
  resamples its hourly tail to one close per UTC day — treating those points as
  daily candles labeled ~62 days as "4 years" and corrupted every indicator.
