# 0010: Strategy profiles and the weekly DCA money model

## Status

Amended in place. The current money model is **weekly DCA only** and the
strategy step now lives in the Benchmark workbench. The early wizard and
flip-card/expandable-row decisions below are kept as historical context, not as
implementation instructions; current behaviour is documented in the README and
`lat.md/bench.md`.

## Context

### The early money model

The wizard's money step once asked for a start capital (250–10 000) *and* a
weekly DCA *and* a "DCA style", so the baseline was a third, invisible variable:
$10,000 now plus $10/week is a lump sum with noise, but the screen called it a
hybrid and the comparison against "weekly DCA" was meaningless. The engine also
refused `initialCapital = 0`, which made "invest only weekly" — the default the
step recommended — literally unrepresentable.

A later iteration offered `Invest weekly` and `Both` modes, with a `Start
capital` field for `Both` and a warning when the weekly amount was under a tenth
of the lump sum. That was an intermediate state, not the current product model.

### Strategy selection before the workbench

The wizard's first two steps were originally a row of pills and a parameter
form, both too thin: the pills gave four names and nothing about how each
profile trades, and the parameters lived on the next step, out of sight while
choosing. An intermediate design used expandable profile rows in a
database-style table at `xl`, with per-row drafts and a `Choose` action; an
earlier version used flip cards. Both have since been replaced by the Benchmark
workbench's profile cards and full-width `Set up` / `Curves & data` sections
(see `lat.md/bench.md`).

## Decision — current money model

**One weekly contribution schedule, one DCA baseline.** Every benchmark run
compares the selected strategy with weekly DCA on the same Monday deposit
schedule. `moneyPlan(weekly)` returns `initialCapital = 0`,
`weeklyDCA = weekly`, baseline `PURE_DCA`; the verdict, gap chart and metrics
table all read the `DCA` baseline label.

The `Set up` controls expose only `Weekly buy`, `Fee` and `Date range`. There is
no money-mode selector, no `Start capital` field, no `Both` mode and no
noisy-plan warning. The contribution band prints the weekly amount, the number
of weekly deposits and the total contributed over the simulated window,
counted on the same Monday boundaries the engine injects on
(`weeklyDeposits`).

`validateConfig` still accepts `initialCapital = 0` and refuses a plan that
contributes nothing at all. The engine's config retains `initialCapital` for
tests and direct runs, and skips the day-one baseline buy when there is no lump
sum to buy with; the product's money plan never contributes a lump sum.

**The date range is derived from the series actually loaded.** The candle route
asks for 2,920 days (~8 years); the UI opens on the last two years inside the
loaded calendar and lets the user pick any From/To range (`windows.ts`),
resetting a stale choice when a shorter feed lands. The 200-week average needs
1,399 days of warmup, so a short range can leave it with too few days; 2,920
candles give it a full simulated range, and any range it still cannot serve
says why.

**Strategy selection now belongs to the workbench.** The current layout and
behaviour — top profile cards, the full-width `Set up` guide and controls, the
live two-lane Rule lab and the Results tabs — live in `lat.md/bench.md` and the
README. The workbench preserves the useful readability intent of the earlier
design (readable type, aligned layout edges, controls that do not clip at
320 px), but not its flip-card or expandable-row structure.

## Historical decisions kept for context

- **`Invest now` was removed** because it answered a different question (lump
  sum vs buy-and-hold) rather than comparing against DCA. The lump-sum-only
  baseline chassis remains in the engine (`LUMP_SUM`), but the product money
  plan uses `PURE_DCA` only.
- **`Invest weekly` / `Both` were collapsed into weekly DCA only.** With both
  modes gone, `Start capital` and the noisy-plan warning have no trigger and
  are no longer part of the UI. Do not reintroduce a mode selector, a start
  capital field or that warning without a new product decision.
- **Flip cards and expandable profile rows were superseded.** The intermediate
  expandable-row design used a database-style table at `xl` with a shared grid
  template, readable type over a fixed column grid, per-row parameter drafts,
  `Choose` as the commit action after a 200 ms hand-off, cached runs so only the
  dragged row reran, and Panelo's `Collapsible` rows. Those interaction rules
  are historical and must not be read as a description of the current Benchmark
  pane; the readable-type, shared-grid and no-clipping lessons remain as design
  principles.

## Consequences

- Current: one contribution plan and one baseline make every comparison
  same-schedule and keep the money controls to `Weekly buy`, `Fee` and
  `Date range`. The engine still refuses a zero-contribution plan and keeps
  `initialCapital = 0` working for weekly-only schedules.
- Current: the Benchmark workbench is the single strategy surface; profile
  cards switch profiles, `Set up` holds the guide, money fields and parameters,
  and `Curves & data` holds the Rule lab and Results.
- Historical: 2,920 daily candles is a few-second request the first time; the
  idle prefetch already loads it before the benchmark tab is opened. The
  mempool fallback resamples its hourly tail to one close per UTC day — treating
  those points as daily candles labeled ~62 days as "4 years" and corrupted
  every indicator.
