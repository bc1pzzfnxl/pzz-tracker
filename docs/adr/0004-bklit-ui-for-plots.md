# 0004: Bklit UI for plots, the app's chrome around them

## Context

Every chart on the page was a bespoke component copied from a Figma design
(`total-value-chart.tsx`, `ethereum-chart.tsx`, `investment-performance-chart.tsx`,
`portfolio-allocation-chart.tsx`, `cash-flow-area-chart.tsx`, plus nine never
imported siblings). Together they were ~10 700 lines that each re-implemented
scales, ticks, paths, tooltips and entrance animation by hand, under anime.js.

That is a lot of code for plots with no hover: none of the five responded to a
pointer, the axes were hard-coded to a fixed pixel height, and the same
"nice step" and label-thinning logic was written three times. The bench's
equity curves were a fourth copy, drawn as a raw `<svg>`.

## Decision

Plots come from **Bklit UI** (d3 + Motion, installed through the shadcn registry
into `src/components/charts/`); the tiles keep their own chrome.

- **Four plots migrated**: hero range → `BarChart`, PnL → `LineChart` (2 series),
  Flows → `AreaChart`, Bitcoin → `ComposedChart` (candles + a volume lane). The
  bench's equity curves also moved to `LineChart`. The Allocation tile left the
  chart library altogether (see the update at the end).
- **The chrome stays ours**: heading, headline figure and its signed change, the
  range `ChartSegmentedControl`, the allocation legend with its per-source
  toggle, empty and failure states. Bklit draws plots, not cards.
- **Tokens are remapped, not adopted wholesale.** The registry writes
  `--chart-1..5` and points the tooltip at shadcn's `--popover`; this app has
  neither, so `src/styles/global.css` overrides them with its own palette right
  after the installed block (orientation: orange, then green, purple, blue,
  yellow) and routes the tooltip to `--surface-white` / `--fg-loud`.
- **Data keeps its shape.** `Candle` and the hero's `PortfolioRange` moved into
  `src/lib` so the data layer no longer imports from a component.
- **One dependency removed**: `cn` (the `cn()` helper is now `clsx` +
  `tailwind-merge`, what the registry ships).

The old components, the eleven kit pieces only they used, `use-chart-size`,
`chart-arcs`, `chart-series`, the `@mebius` registry, `MEBIUS_TOKEN`, the
`.env.example` key and the `.chart-chrome-off` CSS hack are deleted.

## Consequences

- All five plots now answer a hover: crosshair, dots, a tooltip that names the
  day and the value, and a date pill on the x axis.
- ~9 000 lines of chart code leave the repo (the registry's primitives are
  shared and add ~130 files).
- Two animation engines coexist: `motion` inside `src/components/charts/**`,
  anime.js in the kit's segmented control and the nav. Keeping them apart is a
  rule, not a preference: nothing outside the charts folder imports `motion`.
- Bklit measures its own box, so a plot needs a sized parent (`min-h-*` with
  `flex-1`, or a fixed height). `LineChart` and the rest take `style`, but
  `BarChart` only takes an `aspectRatio`, so the hero passes `h-full` plus
  `aspectRatio="auto"` to fill its tile.
- Axis labels live in the margin: a plot whose `margin.left` is smaller than its
  widest label silently clips it. Every tile here passes ≥ 46 px.
- The x-axis draws its labels 12 px above the bottom of the container, so the
  bottom margin also has to clear the y axis' lowest tick (38 px here).
- The Bitcoin tile keeps its volume lane by composing `Candlestick` with
  `SeriesBar` on a second y-scale: `yDomains` shrinks the volume to the bottom
  third so the candles float above it, which is why `@bklit/composed-chart` is
  installed and `@bklit/candlestick-chart` alone would not do.
- The library fades line strokes at both edges by default. That hides the value
  the curve ends on, so the PnL, Flows and bench series opt out.
- Accessibility is per tile: each plot is `aria-hidden` inside a card that
  carries an `sr-only` summary, because the library's hover is pointer-only.

## Update: the Allocation tile left the library

Three layouts were prototyped for the tile (a stacked bar over a ledger, a
promoted "spotlight" source, and a grid of source cards) and the bar-and-ledger
won. It is a CSS 100 % bar over a flex list: no chart, no hover model, no
`aria-hidden` — the rows are buttons that isolate a source.

That removed the last consumer of `@bklit/pie-chart`, so its module (pie chart,
slice, centre, ticks, arc path, stat flow) and the `@number-flow/react`
dependency are gone. The tile now quotes sats, share and fiat per source, which
is what the ring could not do in 470 px without a legend.

The four remaining plots are unchanged: Bar, Line, Area, Composed.

## Update: the bench uses four more primitives

The registry ships more than the four chart shells, and the bench now reads them
where the curves genuinely cannot answer the question:

- `Band` behind the equity curves — the min/max of the other three strategies,
  each at its defaults, on the same window. It says whether a 3 % edge is a read
  or noise. Its edges extend the y-domain by themselves.
- `ProfitLossLine` for the gap to DCA, with a transparent `Line` on the same key
  because the sign-coloured line never registers a series. `Grid`'
  `highlightRowValues={[0]}` draws the break-even row.
- `Bar` with `baseKey` plus `waterfallData` for paid-in capital, market result
  and fees, and `boxPlotData` with `BarWhisker` / `BarTick` for the spread of
  each grid row.

All four arrive with `@bklit/line-chart` and `@bklit/bar-chart`: no new install,
so no new pass over `global.css`. The waterfall's total bars use `--fg-soft` and
the steps green / red, so the levels are context and the movement is the story.

## Update: a rug on the candles, sparklines in the pills

- The Bitcoin tile marks every confirmed wallet transaction with a rug under the
  plot: one 2 px tick per day, in the bottom margin. `ChartMarkers` was installed
  and removed the same day — a badge above the plot with an icon, a count and a
  dashed guide is a dashboard pattern that fought a chart whose landmarks are
  hairlines, and neighbouring days merged into one blob. `SpotEventRug` replaces
  it as a post-overlay child (the library's own `__isPostOverlay` flag), which is
  also the only reason the registry stays involved at all.
- `LineSparkline` in each bench pill draws that strategy's equity in 44 px, so
  the picker compares shapes rather than four names. It reads the same `field`
  memo as the band: the selected strategy shows the user's parameters, the
  others their defaults.

The sparkline install brought no tokens of its own; the markers install was
uninstalled with it, and `global.css` ends the sequence identical to where it
started. The CLI's `.dark` block is re-appended on every run and deleted every
time.

## Update: the curves have a unit

The equity card now switches between dollars and sats. Sats is the KPI the bench
is built on and the one the verdict quotes, yet the plot only ever showed
dollars; the second reading makes "Sats α −100 %" visible as a curve that
flattens at zero while DCA climbs. The band follows, because `BenchPoint` carries
both units, and the axis keeps its width thanks to a compact formatter.

`ChartCallout` and `TrendLine` were the other two candidates from the registry
scan and both were dropped. A callout pins a label to a value, and every value
these cards plot is already in a heading, a tooltip or the table; a trend line
adds a fitted opinion to a benchmark whose whole stance is that it does not
predict. The gap card states its extreme in prose instead, which is information
no hover can give.

## Update: the segmented control glides on the compositor

`ChartSegmentedControl` no longer uses anime.js. The thumb animates through the
Web Animations API with `transform` only: `translateX` for equal segments and
`translateX` + `scaleX` from the old box for the `fit` pills, so no `width`
layout runs per frame. `animejs` is removed from the dependencies. The inactive
Wallet/Benchmark pane also stays laid out at its real width behind the active
one, so showing a pane does not resize and rerender every chart while the nav
thumb is moving.

## Update: live Rule lab updates snap

The Benchmark Rule lab recomputes both its price and indicator lanes on every
tuning step, so their ComposedCharts pass `animationDuration={0}`,
`yDomainTween={false}` and `yDomainTweenDuration={0}`. A 500 ms path/domain
morph replayed on each step would queue long tasks while the slider drags; the
charts snap statically and keep their colors, data and tooltip behavior.
