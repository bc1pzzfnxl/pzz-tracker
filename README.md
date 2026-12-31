<div align="center">

# pzz-tracker

**A watch-only BTC portfolio tracker on Astro and Cloudflare Workers.**
Paste an address, extended pubkey or single-sig descriptor and see balance,
value history, unrealized PnL, activity, coins, net flows, network fees and a
live strategy backtest workbench — without ever sharing a key.

[![License](https://shieldcn.dev/github/bc1pzzfnxl/pzz-tracker/license.svg)](./LICENSE)
[![CI](https://shieldcn.dev/github/bc1pzzfnxl/pzz-tracker/ci.svg)](https://github.com/bc1pzzfnxl/pzz-tracker/actions)
[![Stars](https://shieldcn.dev/github/bc1pzzfnxl/pzz-tracker/stars.svg)](https://github.com/bc1pzzfnxl/pzz-tracker/stargazers)
[![PRs welcome](https://shieldcn.dev/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

[![Astro](https://shieldcn.dev/badge/Astro-7-BC52EE.svg?logo=astro&logoColor=white)](https://astro.build)
[![React](https://shieldcn.dev/badge/React-19-087EA4.svg?logo=react&logoColor=white)](https://react.dev)
[![Cloudflare Workers](https://shieldcn.dev/badge/Cloudflare_Workers-deployed-F38020.svg?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![TypeScript](https://shieldcn.dev/badge/TypeScript-strict-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://shieldcn.dev/badge/Bun-1.4-000000.svg?logo=bun&logoColor=white)](https://bun.sh)
[![Tailwind CSS](https://shieldcn.dev/badge/Tailwind_CSS-v4-06B6D4.svg?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Bklit UI](https://shieldcn.dev/badge/Bklit_UI-charts-18181B.svg)](https://bklit.com)
[![skullet](https://shieldcn.dev/badge/skullet-skeletons-18181B.svg)](https://skullet.dev)

[Live app](https://pzz-tracker.bc1pzzfnxl.com) ·
[Quick start](#quick-start) ·
[Architecture](#architecture) ·
[Features](#features) ·
[Data flow](#data-flow) ·
[Contributing](./CONTRIBUTING.md)

</div>

---

<p align="center">
  <img src="public/docs/benchmark-workbench.webp" alt="Benchmark workbench showing the Dual MA Crossover Rule lab next to settled Strategy vs DCA results, including the equity curves and trade dots." width="1100" />
  <br />
  <sub>Real workbench capture — Dual MA Crossover vs weekly DCA over 730 closed daily Binance candles. Historical in-sample result, not a prediction.</sub>
</p>

---

## Why pzz-tracker

- **Watch-only by construction.** It parses addresses, extended pubkeys
  (`xpub`/`ypub`/`zpub`) and single-sig descriptors, refuses key material by
  name, has no login, and keeps sources and currency in `localStorage`.
- **One URL, two panes.** The wallet grid and the Benchmark workbench live in
  one shell: switching swaps panes in place — no reload, no refetch, no URL
  change, state preserved and scroll reset.
- **A real backtest, not a demo.** Four strategies ported from the `pzz-bench`
  Go engine run on daily market data over the same warmup-adjusted date range,
  with
  a live Rule lab, a dollar equity duel, equity curves, a parameter grid and
  in-sample caveats beside the profile cards, the results and the grid.
- **Tokens all the way down.** Light and dark share one semantic palette with
  three accents; Bklit charts follow the same tokens, and the only colour sweep
  plays on the theme flip.
- **Resilient, cached data.** Every upstream call goes through Worker routes
  with the Cache API and keyless fallbacks; one throttled provider degrades a
  tile with an explanation instead of blanking the page.
- **Measured loading, quiet motion.** A static boot skeleton hands over to
  skullet samples measured from the real tiles; motion stays on transforms and
  opacity, with reduced-motion fades and imperative painting on the duel.
- **Checked like production.** `bun test`, strict `astro check`, `lat check`,
  the build and a dry-run deploy run in CI, while `bench/fluid-bench` measures
  the Benchmark slider's Event Timing.

## Architecture

Two panes share one client-only React island behind a Worker that owns every
upstream call:

```
Browser · React 19 island
┌──────────────────────────────────────────────────────┐
│ AppShell · one URL / two panes                       │
│ Wallet grid                  Benchmark workbench     │
└──────────────────────────┬───────────────────────────┘
                           │ /api/v1/* · read-through caches.default
                           ▼
┌──────────────────────────────────────────────────────┐
│ Cloudflare Worker · Astro SSR + API routes           │
│ validation · caching · provider fallbacks            │
└───────────────┬──────────────────────┬───────────────┘
                ▼                      ▼
      On-chain feeds              Market feeds
   blockchain.info · Esplora    mempool.space · Coinbase
   mempool.space                blockchain.info ticker
```

| Area | Role |
|---|---|
| `src/pages/api/v1/` | Worker proxy routes for on-chain, market and Benchmark candle data |
| `src/lib/btc/` | Watch-only engines: descriptor, HD gap scan, portfolio, PnL, activity, tx, consolidation |
| `src/lib/bench/` | Backtest engine (Go port), indicators, strategy registry, candle cache, run policy, money split |
| `src/components/` | `AppShell`, wallet pane and tiles, Benchmark workbench, Bklit chart primitives, shared UI |
| `lat.md/` + `docs/adr/` | Structured behaviour reference and architecture decisions |

See [ADR 0003](docs/adr/0003-single-shell-two-routes.md) for the one-shell
model, [ADR 0004](docs/adr/0004-bklit-ui-for-plots.md) for charts and
[`lat.md/`](./lat.md/) for tile, benchmark, loading and theme behaviour.

## Features

| Area | What you get |
|---|---|
| **Wallet** | Paste an address, extended pubkey or single-sig descriptor; bounded gap scan (100 addresses per chain, gap 20); a Sources panel with per-source `Invested` cost basis (prorated by sats across that source's coins; empty sources use the first-seen price estimate); multiple sources add up while overlapping addresses are rejected; local vault for sources and currency; no keys, seeds or signing. |
| **The grid** | Eight tiles answering value, activity, unrealized PnL, coins, spot, allocation, net flow and network fees; responsive 12-column grid with breakpoints below. |
| **Charts** | Bklit UI primitives (d3 + Motion) under the app's own chrome: range-switchable value bars, full-history PnL lines, a year-long flows area, real Coinbase OHLC with volume and every wallet transaction ticked under the timeline, and an allocation bar with ledger. |
| **Benchmark** | Four strategies — Dual MA Crossover, RSI Dip Accumulator, MACD Momentum Trend, 200W SMA Valuation — on closed daily Binance candles with mempool fallback, checked for OHLC coherence and daily continuity; profile cards with alpha pills, the rule guide, the weekly DCA money plan (`Weekly buy` only), explicit UTC date-range pickers, parameter controls and a live two-lane Rule lab. Results report fees on both sides, show the candle source, coverage and UTC fetch time with a manual refresh, and state the fixed 5 bps slippage. In-sample, never a prediction. |
| **Rule lab** | Daily candles with real execution dots beside the profile's indicator lane: MACD line/signal/histogram and zero filter, RSI zones and thresholds, fast/slow MAs, 200W ratio; editable threshold handles stay in sync with the sliders. |
| **Duel & results** | `Run the backtest` races Strategy against the DCA baseline in dollars — live heads, leader pill, crossing rings, trade dots, tug-of-war bar — then settles on the verdict, final values, date and `Replay` while the ledger reveals in steps. A click, Escape or Skip cuts the scene; reduced motion lands static. |
| **Curves & grid** | Curves & metrics holds equity curves with the other three strategies shaded as a range, gap to baseline, equity waterfall and metrics table; Parameter grid holds 36 neighbouring backtests with the best cell highlighted and box plots per row; Rolling windows summarises weekly-start 1-year and 2-year windows with median/low/high alpha and returns, win share, fees, coverage and an expandable list of every window. |
| **Coins & Activity** | UTXO list with size histogram and a consolidation simulator (fee tier or custom sat/vB, output count, vsize, fee, net kept, dust and ownership warnings; copy-only plan, nothing built or broadcast); Activity list and a transaction drawer with fee, vsize, confirmations, inputs/outputs and a mempool.space link. |
| **Theme & motion** | Light/dark via semantic tokens, three accents (blue, green, amber) plus a red status ramp, and a glimm sweep only on the theme flip. Motion uses transforms, opacity, WAAPI or direct DOM painting; reduced motion keeps fades and drops movement. |
| **Loading & resilience** | Static boot skeleton in the final theme, then skullet measured skeletons over real sample geometry; failed feeds keep per-tile Retry states; all upstream traffic is Worker-proxied and cached with fallbacks. |

## The grid

Eight tiles, each answering one question:

| Tile | Wrapper | Answers |
|---|---|---|
| Portfolio value | `HeroBars` (`BarChart`) | How much is it worth, and how did it move? Week/Month/Year/All, change follows the tab. |
| Activity | list + tx drawer | What moved lately? |
| Unrealized PnL | `PnlLines` (`LineChart`) | Am I up, against which cost basis, across the wallet's history? |
| Coins | list + histogram + simulator | Which UTXOs make up the balance, and what would sweeping them cost? |
| Bitcoin | `SpotCandles` (`ComposedChart`) | What is spot doing over 1D–All? Real OHLC with volume in the same frame, and the wallet's transactions ticked under the timeline. |
| Allocation | `AllocationBreakdown` (CSS bar + ledger) | How is the portfolio split per source — in sats, share and value? |
| Flows | `FlowsArea` (`AreaChart`) | Am I accumulating sats, or spending them, over the last year? |
| Network | custom strip | What does a transaction cost right now? |

The Wallet and Benchmark panes share one shell at one URL: switching swaps them
in place, keeps state and resets scroll. There is no `/bench/` route — the
benchmark is a pane, not a page.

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

Every route in `src/pages/api/v1/*` has a second keyless provider and returns
JSON errors, so a throttled explorer degrades one tile instead of the page
([ADR 0002](docs/adr/0002-explorer-and-price-fallbacks.md)). Read-through
`caches.default` keeps upstream traffic down. Watched addresses and txids are
sent to those upstreams through the Worker proxy — never a private key, which
the app never asks for.

## Quick start

Requirements: [Bun](https://bun.sh) for install, dev and tests;
[Node.js](https://nodejs.org) 22.18+ for `cf` and `astro check` (neither runs
under Bun); a Cloudflare account only when deploying.

```bash
bun install
bun run dev          # Astro dev on http://localhost:8787
```

Port 8787 is pinned for both `dev` and `preview` in `astro.config.mjs`. Astro 7
runs `astro dev` as a background daemon: `bunx astro dev status`,
`bunx astro dev logs` and `bunx astro dev stop` manage it. Copy `.env.example`
to `.env.local` only if you need one of its secrets — the app itself needs no
key.

Production lives at `https://pzz-tracker.bc1pzzfnxl.com` (`site` in
`astro.config.mjs`). `cloudflare.config.ts` declares the `pzz-tracker` Worker
and that custom domain.

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` | Astro dev server on `:8787` |
| `bun run build` | `npx cf build` → `.cloudflare/output/v1` |
| `bun run preview` | Astro preview on `:8787` |
| `bun test` | Engine tests: portfolio, PnL, gap scan, activity, bench, vault, presentation |
| `bun run check` | `astro check` for types and diagnostics |
| `bun run lat:check` | Validate the `lat.md/` knowledge graph |
| `bun run deploy` | Build and deploy the Worker with `cf` |
| `bun run deploy:dry` | Checks and build without uploading |
| `bun run deploy:prebuilt` | Deploy the existing build artifact |
| `bun run dev:portless` | Start the dev server through portless |

`sh bench/fluid-bench/run.sh` builds, runs tests and checks, measures keyboard
steps on the Benchmark slider, and compares snapshots with
`bench/fluid-bench/baseline.json`.

### Adding Bklit components

`@bklit` is declared in `components.json` as
`https://ui.bklit.com/r/{name}.json`, so the registry needs no token:

```bash
bunx shadcn@latest add -y -o @bklit/<slug>
```

Installed files land in `src/components/charts/`. The registry merges its
`--chart-*` tokens into `src/styles/global.css`; remap them onto the app palette
right after the block the CLI writes, so a reinstall only touches what follows.
Check `git diff` afterwards: the CLI can re-append its own `.dark` block and
re-add an unused dependency such as `@number-flow/react`. Rejected primitives
stay out (see [ADR 0004](docs/adr/0004-bklit-ui-for-plots.md)).

## Deployment

`cf` runs on Node 22.18+, never on Bun:

```bash
npx cf auth login       # once
bun run deploy          # build, upload assets + Worker, attach custom domain
bun run deploy:dry      # same checks and build, no upload
```

`bun run deploy:prebuilt` deploys the artifact from `bun run build` without
rebuilding it. Pushes to `main` run the `deploy` job in
`.github/workflows/ci.yml` after `check` passes; it needs
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. See
[ADR 0009](docs/adr/0009-cloudflare-cli.md).

The Worker enables Workers Logs and Traces with query strings redacted, so
watched addresses and transaction IDs in API URLs never enter logs. Page
responses carry Astro's build-hashed CSP: `default-src 'self'`, `connect-src
'self'`, `img-src 'self' data:`, `font-src 'self'`, `script-src 'self'` plus
per-page hashes with no `unsafe-inline`/`unsafe-eval`, and `style-src 'self'
'unsafe-inline'` because UI SDK/skullet inject style tags and React applies
style props. API responses and static assets send the baseline headers
(`nosniff`, framing, referrer, permissions) with a narrow `frame-ancestors` /
`base-uri` / `object-src` CSP.

Rate limiting is zone-level, not app code: on the `bc1pzzfnxl.com` zone add a
**Security → WAF → Rate limiting rules** rule for `POST
/api/v1/onchain/addresses` (for example 60 requests per minute per IP, blocked
with `429`). The rule counts IPs at the edge; the Worker stores no client IP
and redacts query strings, so keep IP privacy by not adding IP logging to the
Worker.

## Documentation

| Document | Contents |
|---|---|
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Setup, checks, conventions and data policy |
| [`lat.md/`](./lat.md/) | Knowledge graph: wallet, bench, charts, loading and theme behaviour |
| [`docs/adr/`](./docs/adr/) | Architecture decision records 0001–0012 |
| [`GLOSSARY.md`](./GLOSSARY.md) | Shared domain vocabulary |
| [`public/llms.txt`](./public/llms.txt) | App summary for answer engines |
| [`research/`](./research/) | Product veille behind the tile set |
| [`bench/fluid-bench/`](./bench/fluid-bench/) | Slider timing proof and snapshot baseline |

`public/robots.txt` allows AI search crawlers (`GPTBot`, `ClaudeBot`,
`PerplexityBot`, `Google-Extended`) and blocks uncredited scraping (`CCBot`);
[`public/llms.txt`](./public/llms.txt) summarizes the app for answer engines.

## Limits

- Mainnet only; no testnet keys.
- xpub gap scan is bounded (100 addresses per chain, gap 20) and cached in
  `localStorage` (`pzz-hd-cache-v1`).
- Feeds cover every enabled watched address (six concurrent requests, 90 s feed
  budget); full transaction history pages up to 500 pages per address as a
  safety cap, and historical pages are edge-cached for 24 h. A pathological
  address can still hit that cap.
- Spot candles are real Coinbase OHLC; `All` pages Coinbase back to its 2015
  listing (up to 5,000 daily candles), and `1Y` asks for 365 daily candles. If
  the candle feed is down the tile falls back to open→close bodies from the full
  mempool price history (no invented wicks).
- The PnL value line is an equity curve reconstructed from the full loaded
  activity (from the earliest activity day through the last close), so it is
  only as complete as the transaction and price feeds; the cost-basis line stays
  flat at today's cost basis. Coinbase history fallback also pages to its
  listing era, while mempool history is primary from 2010.
- Manual "Invested" amounts are stored in the currency they were entered in and
  converted to the display currency at today's spot ratio (an FX approximation,
  not the historical rate).
- Benchmark results are in-sample; the 36-cell grid ranks neighbouring settings
  on the same period and is never a prediction. The caveat sits beside the
  profile cards, the results and the grid, not only in the footer.
- Benchmark auto-refresh revalidates at UTC rollover (an edge-cache payload
  from an earlier UTC day is treated as stale and rebuilt), on returning to the
  tab, and retries failures with backoff; an `Auto-refresh` switch beside
  `Refresh data` pauses it and the choice persists in `localStorage`.
- Result summaries show the selected period, the actually simulated period and
  warmup days skipped, with `Starts …` on profile cards when warmup delays a
  profile; `Max drawdown` explains its deposit-adjusted NAV basis.
- Each results row can copy or download a reproducible run manifest: strategy
  and parameters, selected/effective window, fees, slippage, contribution plan,
  candle provenance and a local SHA-256 snapshot hash, with no wallet data.
- Benchmark candles are closed UTC days only (today's forming candle is
  excluded) and must pass OHLC coherence and daily continuity checks; a corrupt
  or gapped feed fails loudly instead of being patched or shifted.
- If the transaction feed fails, Activity says so and offers Retry; Flows labels
  the failure instead of showing a $0 that looks like real data. The same
  failed-with-Retry pattern covers Coins, Allocation, Spot and the Network strip.
- Unconfirmed coins are shown but kept out of the cost basis (BlueWallet rule).

## Contributing

Changes go through a branch and a pull request; `bun test`, `bun run check`,
`bun run build` and `bun run lat:check` must pass. Read
[`CONTRIBUTING.md`](./CONTRIBUTING.md) for setup, commit conventions and the
review checklist. The data policy is strict: this repository holds code only —
never private keys, seeds, secrets, generated credentials or dumps.

## License

[MIT](./LICENSE). Copyright (c) 2026 bc1pzzfnxl.
