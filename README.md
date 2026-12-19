# pzz-tracker - a watch-only BTC portfolio tracker

One page, a light tile grid, no login: paste a Bitcoin address, an extended
pubkey or a single-sig descriptor and see balance, value history, allocation,
unrealized PnL, activity, coins, net flow and network fees. Watch-only — it never
asks for a key.

## The grid

Eight tiles, each answering one question:

| Tile | Wrapper | Answers |
|---|---|---|
| Portfolio value | `HeroBars` (`BarChart`) | How much is it worth, and how did it move? Week/Month/Year/All, change follows the tab. |
| Activity | list + tx drawer | What moved lately? |
| Unrealized PnL | `PnlLines` (`LineChart`) | Am I up, against which cost basis, over the last year? |
| Coins | list + histogram + simulator | Which UTXOs make up the balance, and what would sweeping them cost? |
| Bitcoin | `SpotCandles` (`ComposedChart`) | What is spot doing over 1D–1Y? Real OHLC with volume in the same frame, and the wallet's four biggest transactions ticked under the timeline. |
| Allocation | `AllocationBreakdown` (CSS bar + ledger) | How is the portfolio split per source — in sats, share and value? |
| Flows | `FlowsArea` (`AreaChart`) | Am I accumulating sats, or spending them, over the last year? |
| Network | custom strip | What does a transaction cost right now? |

The header switches to a second pane, **Benchmark**, which backtests four
strategies (Dual MA Crossover, RSI Dip Accumulator, MACD Momentum Trend, 200W
SMA Valuation - a TS port of the `pzz-bench` Go engine with its param registry)
against DCA/lump-sum on real daily market data (Binance klines, mempool
fallback). The pane is a one-column **Workbench** using the full width: four
strategy cards at the top (tag, name, trade count and signed alpha pill), then
`Set up` - the rule and `How this profile works` tabs, the money plan/window,
`Profile parameters`, `Reset money` and `Run the backtest` - then `Curves & data`
with the live **Rule lab** (daily candles + real executions beside the profile's
indicator lane: MACD line/signal/histogram and zero-line filter, RSI zones and
thresholds, fast/slow MAs, 200W ratio; threshold handles stay in sync with the
sliders and every editable control has an info-button explanation).
`Dual MA Crossover` is selected on arrival. `Run the backtest` reveals the duel
and Results below the Rule lab: Strategy and DCA race across the equity chart in
dollars (live heads, leader badge, crossing rings, a tug-of-war bar, buy/sell
dots); the duel then settles and stays as the results hero (verdict pill,
final values, final date, `Replay`) while the `Curves & metrics` cards and
`Parameter grid` reveal beneath it block by block. A click, Escape or Skip cuts
the hand-off short, reduced motion lands flat with the settled duel shown
static. `Adjust the money` scrolls back to Set up while keeping the
results visible, and `Start over` resets the page. Both portfolios are simulated
over the **same window** - from the strategy's warmup boundary - so a long-warmup
strategy cannot be judged against a DCA that compounded for years while it
waited. The window options come from the series actually loaded (2,920 daily
candles, so 1Y/2Y/4Y are only offered where they fit). Drawdown is measured on
the injection-adjusted NAV, not raw equity.



"Curves & metrics" holds four cards: the equity curves (dollars or sats, with the
other three strategies shaded behind them as a range and buy/sell points on the
strategy curve), the gap to DCA over time
— the margin two curves a few percent apart hide — a split of the final equity
into paid-in capital, market result and fees, and the metrics table, all stacked
in one full-width column so every plot and its stats share the same edges.
"Parameter grid" holds 36 neighbouring backtests around the current setting with
labelled axes and the best cell highlighted, plus a box plot per row showing
whether a setting is robust or a coin toss. In-sample, never a prediction.

The two panes live in one shell (ADR 0003) at **one URL**: switching swaps them
in place — no reload, no refetch, no URL change, state preserved, scroll reset.
There is no `/bench/` route any more; the benchmark is a pane, not a page.

Row 4 is a full-width band: the flows curve is a year-long area, and a band gives
it room the 5-column side of a pair could not.

The hero absorbed the balance chart in v1.1: its Week/Month/Year/All ranges already
answer "value over time", so a separate equity-curve tile only repeated it. The
change stat follows the selected tab (Last 7 d … Since start), falling back to
Last 24 h when a range has fewer than two bars. Its
per-source list moved to the Sources panel, where you also manage the entries;
the Allocation tile answers composition.

Coins carries a size histogram (fixed sats bands) and a consolidation simulator:
pick a fee tier or a custom sat/vB and an output count, and it prices sweeping
every confirmed coin — vsize from per-script input weights, fee, net kept and
cost as a share of value — with dust and common-ownership warnings. Watch-only
means simulation only: nothing is built or broadcast, the plan is copied out.

Every Activity and Coins row opens a transaction drawer (v1.2): fee and sat/vB,
virtual size, confirmations, block time, net sats to your wallets, and each input
and output with your side marked — plus a link out to mempool.space so any number
on the page can be checked on-chain.

Cost basis is per source, set in the Sources panel: an "Invested" amount (in the
current display currency) replaces the estimate for that source's coins, prorated
across them by sats. Sources left empty keep the first-seen price estimate, and
the PnL header says which mode is in play.

### Breakpoints

Twelve columns from `xl`, two columns from `md`, one below. Rows are sized by
their chart tile and the list or strip beside them stretches to match.

| Row | xl | md | Phone |
|---|---|---|---|
| 1 | Hero 8 + Activity 4 | Hero (full), then Activity + PnL | stacked |
| 2 | PnL 7 + Coins 5 | Coins (full) | stacked |
| 3 | Bitcoin 7 + Allocation 5 | Bitcoin + Allocation | stacked |
| 4 | Flows (full band) | Flows (full) | stacked |
| 5 | Network (full strip) | Network (full) | 2-col cells |

## Stack

- **Astro 7** with `@astrojs/cloudflare` (SSR on Workers) and **React 19** islands
- **Tailwind v4** + [Bklit UI](https://bklit.com/docs/components) charts (d3 +
  Motion, installed through the shadcn registry, see below)
- **skullet** for measured loading skeletons, drawn in the semantic palette
- **Allo** variable typeface ([`allo-font`](https://allo.joshpuckett.me), OFL-1.1)
  for all text, with system rounded fallbacks
- **Cloudflare CLI (`cf`) 1.1** for build and deploy; local dev runs in workerd
  through the adapter's Vite plugin, and a deploy attaches the custom domain
- **bun** for install, tests and local dev; `cf` and `astro check` run on Node

## Theme

Light and dark, one class on `<html>`, no flash: an inline script in the head
reads `localStorage` (else `prefers-color-scheme`) before first paint, and the
sun/moon toggle in the header writes it back. Two tiers: **primitives** name a
value (`--blue-600`, `--neutral-975`) and are never used in a component;
**semantics** name a job (`--surface-page`, `--accent`, `--positive-tint`,
`--border-control`, `--focus`) and are the only thing components read, so the
dark table re-points roles and a component never learns which appearance is on.

Three accents: **blue** (brand, interactive), **green** (positive), **amber**
(secondary data), plus a red status ramp. Each accent ships five roles — `-tint`
for cells, `-soft` for a wash, the bare name for a fill, `-strong` for text,
`-on` for the ink on the fill — and the fill lightens in dark while its ink
inverts. Neutral is cool (`252°`), page `#eff0f2` on card `#fbfcfd`, dark page
`#0b0d0f` on card `#131518`.

A new colour has to be a token (a primitive behind a role): a literal `bg-white`
or a hue-named class in a component is a bug. The one exception is the pzz logo
— a brand asset keeps its own colours: the header, the favicon and the og image
carry the badge mark, double-Z without a name (`public/logo.svg`, cobalt tile
`#3157D5`), one file for both appearances. See
[ADR 0005](docs/adr/0005-light-and-dark-theme.md) and
[ADR 0006](docs/adr/0006-three-accents.md).

The flip plays a colour sweep: `glimm` bands the viewport and the theme changes
behind it — a warm **sunset** (violet, rose, horizon) when dark comes on, a
**sunrise** (rose, gold) when light comes back, from the `--sweep-dusk-*` /
`--sweep-dawn-*` tokens. The class change runs with transitions suppressed, so
the page lands on the new colours in one frame instead of smearing; reduced
motion gets the instant flip. It is the only sweep in the app - navigation and
the pane switch do not get one ([ADR 0007](docs/adr/0007-theme-sweep.md)).

## Loading

The page is a `client:only="react"` island, so the HTML ships a static
`#boot-skeleton` of the header and tile grid; `AppShell` removes it on mount and
skullet's measured skeletons take over. Each tile wraps its real content in
`Loading` ([[src/components/ui/loading.tsx]]): while data is absent, skullet
draws a shimmer in the shape of a fixed-data sample of that tile, then reveals
the content in the same box. Colours come from `--skullet-base` /
`--skullet-highlight` in `src/styles/global.css` (both appearances), shapes are
not persisted across visits, failed feeds keep their Retry states, and reduced
motion holds the bars still. See [ADR 0012](docs/adr/0012-skeleton-loading.md)
and `lat.md/loading.md`.

## Local development

```bash
bun install
bun run dev          # astro dev, http://localhost:8787
bun test             # pure engines: portfolio, PnL, gap scan, activity, vault, presentation
bun run build        # npx cf build -> .cloudflare/output/v1
npx astro check      # types (astro2tsx needs Node, not Bun)
```

Production URL is `https://pzz-tracker.bc1pzzfnxl.com` (`site` in
`astro.config.mjs`). `cloudflare.config.ts` declares the Worker and the
`pzz-tracker.bc1pzzfnxl.com` custom domain, so a deploy creates the DNS record
and certificate. `cf` runs on Node 22.18+, never on Bun:

```bash
npx cf auth login       # once; separate credentials from wrangler
npx cf deploy           # builds and deploys
# or build once, deploy the same artifact:
npx cf build
npx cf deploy --prebuilt
```

Pushes to `main` run the deploy job in `.github/workflows/ci.yml`; it needs
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

`robots.txt` allows AI search crawlers (`GPTBot`, `ClaudeBot`, `PerplexityBot`,
`Google-Extended`) and blocks uncredited scraping (`CCBot`); `/llms.txt`
summarizes the app for answer engines.

Port 8787 is pinned for both `dev` and `preview` in `astro.config.mjs`.

Astro 7 runs `astro dev` as a background daemon: `bunx astro dev status`,
`bunx astro dev logs`, `bunx astro dev stop` manage it.

### Adding Bklit components

`@bklit` is declared in `components.json` as
`https://ui.bklit.com/r/{name}.json`, so the registry needs no token:

```bash
bunx shadcn@latest add -y -o @bklit/<slug>
```

Installed files land in `src/components/charts/`. The registry merges its
`--chart-*` tokens into `src/styles/global.css`; this app remaps them onto its
own palette right after the block the CLI writes, so a reinstall only touches
the tokens that follow. Charts draw with `--chart-1..5` and the tiles keep their
own chrome (heading, total, range control, legend), which the library does not
provide.

An install always leaves two things to undo, so check `git diff` afterwards: the
CLI re-appends its own `.dark` block (the app has a real one now, so keep the
values here and re-map anything it adds), and it can re-add a dependency nothing
imports any more (`@number-flow/react` came back twice). Primitives the app has
rejected stay out: see ADR 0004 for the markers and callout decisions.

## Data flow

| Feed | Source | Cache |
|---|---|---|
| Spot price, 24 h | mempool.space `/api/v1/prices` → blockchain.info `ticker` | 45 s |
| Price history | mempool.space `/historical-price` → Coinbase candles | 10 min |
| Spot OHLC candles | Coinbase Exchange `/products/:pair/candles` (real high/low) | 10 min |
| Address balances (batch) | blockchain.info `multiaddr` → Blockstream Esplora | 60 s |
| Transactions / UTXOs | Blockstream Esplora → mempool.space (txs paginated 25/page) | 45 s |
| Transaction detail + tip | Blockstream Esplora `/tx/:id`, `/blocks/tip/height` → mempool.space | 30 s |
| Fees + mempool depth | mempool.space → Esplora `/fee-estimates` | 30 s |

Every route falls back to a second keyless provider and returns JSON errors, so a
throttled explorer degrades one tile instead of the page (ADR 0002).

All upstream traffic goes through Worker routes in `src/pages/api/v1/*` with
read-through `caches.default`, so the browser never calls an explorer directly.
Watched addresses and txids are sent to those upstreams through the proxy (that
is how balances and history load) — never any private key, which the app never
asks for.

## Where things live

```
src/lib/btc/        engines: descriptor, hd, gap-scan, portfolio, pnl, activity, tx
src/lib/bench/      backtest engine (Go port), indicators, strategy registry, candle cache, money split
src/lib/vault.ts    localStorage Vault (sources + currency)
src/lib/present.ts  chart-shaped data (hero bars, candles, PnL and flow series, transaction marks)
src/components/AppShell.tsx  the page shell: header, panes, URL sync (ADR 0003)
src/components/wallet/  wallet pane, provider, sources panel, tx drawer, tiles
src/components/wallet/charts/  the tile wrappers (hero, PnL, flows, candles, allocation) + shared chrome
src/components/bench/   benchmark workbench: strategy switcher, setup, rule lab, results
src/components/charts/  Bklit primitives, from the registry; the app's own rug/mark children live beside the tiles
src/pages/api/v1/   Worker proxy routes
public/             brand assets: the pzz badge mark (header, favicon, og)
research/           the tracker veille that grounded the tile set
lat.md/             the structured knowledge graph behind those docs
```

## Limits (v1)

- Mainnet only; no testnet keys.
- xpub gap scan is bounded (100 addresses per chain, gap 20) and cached in
  `localStorage` (`pzz-hd-cache-v1`).
- The activity and UTXO feeds read the 12 most recent addresses so a large xpub
  cannot hammer mempool.space (the Activity and Coins subtitles show `used/total`
  when truncated), and the activity feed pages each address's history
  up to 4 × 25 confirmed transactions until it covers ~400 days — enough for the
  year-long Flows. A very busy address may still show a flat tail where that cap
  stops.
- Spot candles are real Coinbase OHLC; the 1Y period is capped at 300 daily
  candles by Coinbase. If the candle feed is down the tile falls back to
  open→close bodies (no invented wicks).
- The PnL value line is an equity curve reconstructed from the loaded activity
  (today's sats minus later net flows), so it shares the activity feed's depth
  limit; the cost-basis line stays flat at today's cost basis.
- Manual "Invested" amounts are stored in the currency they were entered in and
  converted to the display currency at today's spot ratio (an FX approximation,
  not the historical rate).
- If the transaction feed fails, Activity says so and offers Retry; Flows labels
  the failure instead of showing a $0 that looks like real data. The same
  failed-with-Retry pattern covers Coins, Allocation, Spot and the Network strip.
- Unconfirmed coins are shown but kept out of the cost basis (BlueWallet rule).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): `bun install`, `bun test`,
`npx astro check`, `npx cf build` and `bunx lat check` must pass. One focused
commit per change, docs updated in the same change.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 bc1pzzfnxl.
