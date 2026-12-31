# Charts

The chart layer draws the app's plots on Bklit UI primitives; the Allocation tile is the exception, a CSS bar and a ledger.

The registry installs to `src/components/charts/`; the four chart tiles live
in `src/components/wallet/charts/` and the bench reads the same primitives
directly. Bklit draws plots only — a heading, a headline figure, a range control
and a legend are ours, which is why each tile is a small wrapper rather than a
library call.

## Tile wrappers

Each wallet tile keeps a narrow public surface: what to plot, in which currency, and the label copy.

| Component | Plot | Public props |
|---|---|---|
| `HeroBars` | `BarChart` | value, change, ranges, range |
| `PnlLines` | `LineChart`, 2 series | total, change, series, points |
| `FlowsArea` | `AreaChart` | total, change, points |
| `SpotCandles` | `ComposedChart` (candles + volume) | periods, stats |
| `AllocationBreakdown` | none — a CSS bar over a ledger | classes |

`ChangeNote`, `TileHeading` and `PlotLegend` in `charts/parts.tsx` are the shared
chrome, so a change to the signed-change colour or the heading rhythm lands in
one file. The allocation share bar is [[src/components/ui/share-bar.tsx#ShareBar]]
and the coin-size strip is [[src/components/ui/mini-histogram.tsx#MiniHistogram]];
bench legends share [[src/components/ui/chart-legend.tsx#ChartLegend]].

## Theme tokens

The app owns the chart palette; the registry only provides the variable names.

`src/styles/global.css` maps `--chart-1..5` onto the app's accent roles — blue
(the brand), amber (secondary data), green (positive) and the neutral for a
reference line — and points the tooltip, grid, crosshair and label tokens at the
app's own surfaces. The block sits after the one the CLI writes, so reinstalling
a component only rewrites the tokens that follow it.

The palette is two tiers: primitives name a value (`--blue-600`, 14 steps per
hue) and are never used in a component; semantics name a job. Dark is a second
value table **for the semantic tier only**, scoped to `.dark` and
`.dark [data-charts]`: each card re-declares the surface tokens to scope the
chart palette, so without the second selector a card would stay light inside a
dark page. The series colours `--chart-1..5` do not change; only
`--chart-positive` / `--chart-negative` brighten, because a candle body and a
2.5 px line need more light than a filled surface does. The tooltip panel's 1 px
border reads `--border-sub` rather than `currentColor`, which would have been a
near-white ring in dark (ADR 0005). Three accents, one neutral, one status ramp
(ADR 0006).

## Geometry rules

A plot needs a sized parent and margins wide enough to hold its own labels.

- Bklit measures its container, so a plot sits in a `min-h-* flex-1` box (or a
  fixed height) rather than sizing itself from its data.
- `BarChart` takes only `aspectRatio`; the hero fills its tile with `h-full` and
  `aspectRatio="auto"`.
- `margin.left` must clear the widest y label (46 px for compact money, 62 px for
  the bench's full dollars) and `margin.bottom` must clear both the x labels
  (drawn 12 px above the container bottom) and the lowest y tick (38 px).

## Price and volume in one frame

The Bitcoin tile draws two scales in one `ComposedChart`: grey volume bars from
the baseline, candles floating above them.

The split comes from `yDomains`, not from two charts: the volume axis is
stretched to three times its data max, and the price axis pads its lower edge by
0.45 of its own range. Volume is context, so it keeps a fixed grey fill whatever
the candle colour, and only the price axis is labelled.

## Series ends

A line's last point is the number the tile is about, so nothing here fades it.

`Line` fades its stroke at both edges by default; the PnL and bench curves pass
`fadeEdges={false}` and `Area` gets the same flag, so the current value stays
solid. The area's vertical fill gradient is a separate thing and stays.

## Allocation without a chart

The Allocation tile is a 100 % bar over a ledger, not a plot: no library, one flex row per source.

The bar's widths and the quoted percentages come from one array of exact shares,
so a slice can never disagree with its row. Rows are `flex-1` with a 38 px floor,
so two sources share the card's height evenly and eight still fit. Clicking a
source takes it out of the split and recomputes the rest; the row stays, muted,
and "Show all" puts it back.

`allocationClasses` in `src/lib/present.ts` owns the row fold and palette: empty
sources are dropped, the largest `ALLOCATION_COLORS.length` sources each get a
distinct source colour, and any remainder is folded into a single neutral
"Others" row (`ALLOCATION_OTHERS_COLOR`) that never reuses a source colour, so
no rendered row wraps around the palette.

## Pinned transactions

The Bitcoin tile marks the wallet's own transactions as a rug under the price: one 2 px tick per day, on the timeline.

`spotMarkers` in `src/lib/present.ts` keeps every confirmed entry inside the
visible period, returned in time order; the rug dedups neighbouring entries per
day. A finite `limit` still keeps only the largest entries by sats when a caller
wants a handful instead of the full history.

Each transaction is pinned to the candle that contains its block time, so the tick
and the tooltip row point at the same column. The mark is deliberately the
smallest thing that says "I acted here": a tick in the bottom margin, no badge, no
icon, no count. The registry's `ChartMarkers` badge read as a dashboard widget on
a chart whose landmarks are hairlines, and neighbouring days merged into a blob.
The amount lives in the tooltip, as one more row under the OHLC.

`SpotEventRug` is the only custom SVG child in the app: it sets the library's own
`__isPostOverlay` flag so it can sit in the margin, outside the series clip.

## Bench plots

The bench reads four more primitives than the tiles: a range band, a signed line, a box plot and a waterfall, each answering a question the curves cannot.

| Plot | Component | Question |
|---|---|---|
| Others' envelope | `Band` | Was this pick a read, or did the whole field do the same? |
| Gap to baseline | `ProfitLossLine` | By how much, and from when? |
| Where the money came from | `Bar` with `baseKey` + `waterfallData` | Own dollars, market, fees |
| Spread per row | `boxPlotData` + `BarWhisker` + `BarTick` | Is this setting robust or lucky? |

Inactive Wallet and Benchmark panes stay laid out at their measured width
(`[data-pane][hidden]` in `global.css` overrides `hidden` to an absolute,
visibility-hidden box). Switching panes is therefore a visibility flip rather
than a resize from zero: charts keep their measured size and the 200 ms nav
thumb glide runs on the compositor through WAAPI `transform`, without a
main-thread chart rerender.

The equity card switches between dollars and sats with one control under the
legend. Sats is the unit the bench is built around, and the plot makes the
verdict visible: a strategy that exits to fiat flattens at zero while DCA climbs.
`stratSats`/`baseSats` come from the same `points` array as the equity, so the
band switches with the lines, and `formatCompactSats` keeps 25 729 803 readable
as an axis tick.

Two primitives were considered and dropped: `ChartCallout` (a label pinned to a
value) and `TrendLine`. Both duplicate what the tiles already state — the
callout repeats a number the heading or the tooltip carries, and a regression
over a four-year crypto curve is an opinion the bench refuses to hold. The gap
card instead says its own extreme in a sentence: "Its widest lag was $11 368 on
Oct 26, 2025" — a fact you cannot read off the curve, in the app's voice.

`Band` edges extend the y-domain on their own, but `ProfitLossLine` never
registers a series: the gap chart carries a transparent `Line` on the same key so
the axis and the tooltip see it. Both charts share one `labels` array from the
Ledger, so the two time axes can never disagree.

The envelope is the other three strategies run at their own defaults, reusing the
same default runs the sidebar reads ([[src/lib/bench/run.ts#buildField]]), so the
band adds no extra backtests. Their points are aligned to the selected run's
dates by timestamp (`t`) rather than assumed to share an index: a profile whose
warmup pushes its start later leaves a gap where it has no point that day. On the
full 2,920-candle feed every run shares the window, so alignment is an identity.

The box plot reads the same 36 grid cells as the heatmap: one box per row, over
the six runs that share its y value. Sats alpha saturates at −100 % the moment a
strategy exits to fiat, so a whole grid can read one number — the section then
names the number and points at the other metric instead of drawing six flat
lines.

The waterfall splits the strategy's final equity into paid-in capital, gross
market result and strategy fees. Cash is the engine's own value and fees are
already deducted from it, so the market part is the residual: the three bars
reconcile to the cent. A fee bar is a hairline when fees are 1 % of the equity,
which is the true shape of it. Baseline fees are reported separately in the
metrics table, not in this strategy waterfall.

## Tooltip surface

Custom tooltip content carries its own padding, and the panel takes the tiles' radius.

`ChartTooltip` renders `content` flush against the panel's border, so a custom
`content` adds `p-3`. The panel's radius comes from `--radius-xl`, which
`src/styles/global.css` rebinds to 20 px on `[data-slot="tooltip-panel"]` only:
raising the token globally would retune every `rounded-xl` in the app.

The panel sits at `z-[60]`, above the `z-50` date pill, so a tall tooltip near
the bottom of a plot covers the pill instead of its last row hiding under it.

[[src/components/charts/tooltip/tooltip-box.tsx#TooltipBox]] flips the panel
away from the right edge and clamps its left edge inside the chart container,
so narrow charts keep the whole tooltip on screen.

## Tests

The chart layer holds no arithmetic; the series it draws are tested upstream.

`heroRanges`, `heroChange`, `priceMove`, `allocationClasses`, `candlesFor`,
`pnlSeries`, `netFlow` and `spotMarkers` live in `src/lib/present.ts` and are
covered by `src/lib/present.test.ts`, including the rule that every All-range
bar carries its own month label so the tooltip can name it, that full-history
PnL starts at the earliest activity day, that the hero change follows the
selected range with a 24 h fallback and owns its range captions, and that
markers default to every confirmed entry in the window while an explicit limit
keeps the largest by sats.
