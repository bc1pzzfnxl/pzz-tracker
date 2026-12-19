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

**One expandable row per profile, parameters in its panel.** The Strategy step
is a database-style table at `xl` (column header: Profile, Equity, Alpha vs
baseline, Trades, Settings), each row the profile at a glance (tag, `Current`
chip on the chosen one, name, rule, a compact equity sparkline, headline alpha
— sats, or equity when the run ends in cash — trade count, axis settings as
labelled pairs such as `Fast 21`). Below `xl` the row is a compact summary of
tag, name, alpha and chevron. Expanding a row reveals the full equity curve,
"how it trades" in three rows, the real parameter controls, and `Choose`. Rows
are independent: several can be open at once, and expanding one never disturbs
another. Expanding is inspecting, `Choose` is deciding, and choosing commits the
strategy *and* the parameters tuned in that panel, then hands over to Money
after 200 ms.

- **Readable type over a fixed column grid.** The name, alpha and headings use
  the heading tokens with `leading-tight`; descriptions, rules and captions use
  14 px/1.5–1.6 and 12 px/5, never line-height 1 on wrapped text. `Current` is
  visible text, not a lone check glyph that reads as a checkbox on the tag.
  A shared grid template (`STRATEGY_ROW_GRID`) aligns the header labels and
  every row's cells; `axisPairs` replaces the unlabelled `21 / 55` string.

- **The draft is per row.** Expanding a row copies that profile's defaults
  (or its settings in force, for the chosen one) into a draft, so tuning one
  profile never edits another. Collapsing keeps the draft; committing copies
  it into the run and discards it.
- **Only the dragged row reruns while dragging a slider.** Open-row runs are
  cached by parameter signature, so a pointer move costs one backtest, not four.
- **A row that cannot run says so** and its `Choose` is disabled: either the
  parameters contradict each other (`fast >= slow`, red) or the indicator warmup
  cannot fit the selected window ("Needs 4 years", amber).
- **The row is Panelo's Collapsible** (MIT, vendored in `ui/collapsible.tsx`
  over the UI SDK primitive), chosen over Panelo's Accordion after prototyping
  both: independent rows beat one-at-a-time when tuning several profiles side
  by side. This replaces the earlier flip-card + glimm treatment, removed
  after review — the 3D flip hand-off between cards read as chaos and the
  fixed-height cards clipped their footers at 320 px. Rows size to content
  and edges use the stronger `--border-sub` token, because `--border-soft` on
  `surface-white` measured 1.24:1 — surfaces dissolved into the panel.

**Money asks one question: how does it get in?**

| Mode | Fields | Engine |
| --- | --- | --- |
| Invest weekly | weekly amount | `initialCapital = 0`, `weeklyDCA > 0`, baseline `PURE_DCA` |
| Both | both fields | both, baseline `PURE_DCA` |

Both remaining modes compare against DCA on the same contribution schedule. The
lump-sum-only `Invest now` mode was removed because it answered a different
question (lump sum vs buy-and-hold) rather than comparing against DCA. The step
prints what the plan actually puts in over the simulated window - deposits
counted on the same Monday boundaries the engine injects on (`weeklyDeposits`) -
and warns when the weekly stream is under a tenth of the lump sum, which is
where it stops moving the needle.

`validateConfig` now accepts `initialCapital = 0` and refuses a plan that
contributes nothing at all. The day-one baseline buy is skipped when there is no
lump to buy with.

**The date range is derived from the series actually loaded.** The candle route asks
for 2,920 days (~8 years); the UI opens on the last two years inside the loaded
calendar and lets the user pick any From/To range (`windows.ts`), resetting a
stale choice when a shorter feed lands. The 200-week average needs 1,399 days of
warmup, so a short range can leave it with too few days; 2,920 candles give it a
full simulated range, and any range it still cannot serve says why.

## Consequences

- Choosing is a comparison of shapes, not of names, and the parameters are
  visible at the moment of choosing — at the cost of a taller Strategy step
  when several rows are open (the page scrolls; rows size to their content,
  so nothing clips at 320 px).
- The collapsed panel is hidden/inert until expanded; `Esc` collapses the
  open row and returns focus to its trigger.
- `initialCapital = 0` makes "invest weekly" honest, and the noise warning makes
  the old 10 000/10 pairing visible instead of silently lopsided.
- 2,920 daily candles is a few-second request the first time; the idle prefetch
  already loads it before the benchmark tab is opened. The mempool fallback
  resamples its hourly tail to one close per UTC day — treating those points as
  daily candles labeled ~62 days as "4 years" and corrupted every indicator.
