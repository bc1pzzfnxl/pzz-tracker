# Veille — How Bitcoin wallet / portfolio trackers work

**Date:** 2026-11-07
**Purpose:** Ground the design of a single-page, tile-grid BTC portfolio tracker (light UI, local-only, no login) built with Astro + React on Cloudflare Workers, in evidence from primary sources.

---

## 1. Block explorers: what a tracked-address view shows

### mempool.space

mempool.space is an open-source mempool visualizer, block explorer, and API service ([GitHub: mempool/mempool](https://github.com/mempool/mempool)). Its address endpoints expose precisely the data a tracker needs behind each address page:

- `GET /api/address/:address` returns `chain_stats` and `mempool_stats`, each containing `tx_count`, `funded_txo_count`, `funded_txo_sum`, `spent_txo_count`, `spent_txo_sum` — i.e. total received, total sent, and (by subtraction) current balance, both on-chain and in the mempool ([mempool.space REST API docs](https://mempool.space/docs/api/rest)).
- `GET /api/address/:address/txs` returns transaction history **sorted newest first** (up to 50 mempool transactions plus the first 25 confirmed; more confirmed pages via `after_txid`) ([mempool.space REST API docs](https://mempool.space/docs/api/rest)).
- `GET /api/address/:address/txs/mempool` returns unconfirmed transactions only; `GET /api/address/:address/utxo` returns the unspent outputs ([mempool.space REST API docs](https://mempool.space/docs/api/rest)).
- A WebSocket API (`wss://mempool.space/api/v1/ws`) provides real-time info on blocks, mempools, transactions, and **address tracking** ([mempool.space WebSocket docs](https://mempool.space/docs/api/websocket)).

**Takeaway for the address view:** balance (in/out stats), recent activity feed (newest first), and UTXO list are the canonical three blocks; mempool.pending state is surfaced as a separate stat from confirmed state.

### OXT (oxt.me)

OXT is "a tool for Exploratory Blockchain Analysis of the Bitcoin ledger" providing visual and interactive exploration tools ([OXT introduction — Cypherhunter profile](https://www.cypherhunter.com/en/p/oxt/)). Per the OXT team's own write-up, once an account is set up, **cluster statistics including daily balance, daily volumes, transaction lists, and address lists** become accessible — i.e. time-series balance/volume charts plus entity-level labeling ([Samourai Wallet / OXT Research, "Understanding Bitcoin Privacy with OXT — Part 2/4"](https://medium.com/oxt-research/understanding-bitcoin-privacy-with-oxt-part-2-4-20010e0dab97)).

**Takeaway:** the "tracked address page" pattern in privacy-analysis explorers is a **daily balance / volume time-series** plus an activity ledger. For a personal tracker, the daily-balance series is the part worth borrowing; cluster labeling is OSINT, not portfolio features. Barrier: OXT requires an account, so it is not a viable data feed — only a design reference.

### Blockchair

Blockchair's site and `blockchair.com/api/docs` were not accessible to automated fetching during this research (repeated 401 responses), so its API details could not be verified against the primary source here. Treat Blockchair as a fallback multi-chain explorer with a documented but **unverified-in-this-session** keyless free tier; prefer mempool.space as the primary feed.

---

## 2. Watch-only wallets & portfolio trackers: front-page metrics and tiles

### BlueWallet — Watch-only wallet + BlueWallet Portfolio (Chrome extension)

BlueWallet's watch-only wallet "tracks balances, transactions, and receiving addresses **without storing private keys**" from an xpub/ypub/zpub or a single public address ([bluewallet.io/watch-only](https://bluewallet.io/watch-only/)). Its FAQ warns: "An XPUB cannot spend funds, but it reveals all addresses and balances for that account" — the core privacy trade-off of any watch-first tracker ([bluewallet.io/watch-only](https://bluewallet.io/watch-only/)).

**BlueWallet Portfolio**, a watch-only Chrome extension, is the closest live analog to the design brief. Its front page shows ([bluewallet.io/extension](https://bluewallet.io/extension/)):

- **Total value in USD with BTC balance underneath** (hero metric).
- **Holdings change over selectable windows: 1 week, 1 month, 6 months, 1 year, all.**
- **Unrealized return, average buy price, and cost basis**, computed from confirmed coins using the **historical USD price at the time each confirmed UTXO first appeared**.
- **A UTXO breakdown** per coin: amount, current USD value, cost basis, plus when the coin appeared.
- **Market context:** live BTC price with 1h/6h/1d chart, mempool depth / latest blocks, and **estimated fees for next block, ~30 min, ~1 hour**.
- **Explicit "won't do" list:** no sending, no seeds, no key import; USD only; cost basis tracked on **confirmed** coins only.

This is effectively a published tile spec for a BTC-only, keys-never-touched tracker.

### Sparrow

Sparrow's fast path is connecting to a public server to "view your balance, and send and receive transactions" ([Sparrow quick-start](https://sparrowwallet.com/docs/quick-start.html)). A Sparrow watch-only wallet "lets you view your Bitcoin **balance, transactions and receiving addresses**" without connecting the signing device ([BitBox Support: Sparrow watch-only wallet](https://support.bitbox.swiss/en_US/sparrow-wallet/create-sparrow-watch-only-wallet)). Sparrow's strengths (PSBT/multisig/coin-control tooling) are transaction-construction features out of scope for a display-only dashboard.

### CoinTracker (SaaS, custodial-data model)

The CoinTracker product page fronts ([cointracker.com](https://www.cointracker.com/)):

- **Portfolio total with a change stat** ("$125,430.18 · +$4,210.55 (3.47%) past month").
- **Per-asset rows**: quantity, USD value, and % change (e.g. "Bitcoin 0.9241 BTC · $58,210 · +4.1%").
- **Portfolio value chart with a timeframe selector (1D, 1W, 1M, 3M, YTD, 1Y, ALL)**.
- **Cost basis / gains emphasis**, plus balance-change and sync-health notifications ("Know when something changes — get notified when your balances move or an account stops syncing").

### Delta by eToro (consumer multi-asset tracker)

Delta positions itself as "real-time portfolio tracking, detailed analytics, and a clear view of your **asset allocation**" across asset classes ([delta.app](https://delta.app/en)); its "Track" pillar is about "monitoring **gains and losses** with simple, stress-free tools" ([delta.app — Track](https://delta.app/en/features/track)).

### rotki (open source, local-first)

rotki is an **open-source, self-hosted** "portfolio tracking, analytics, accounting and management application that protects your privacy" ([GitHub: rotki/rotki](https://github.com/rotki/rotki)). Its five headline features map 1:1 to dashboard tiles ([GitHub: rotki/rotki](https://github.com/rotki/rotki)): **Portfolio Overview** (balances across platforms/blockchains/exchanges), **Graphical Insights** (historical data visualization), **Transaction Decoding** (readable history feed), **Data Customization** (main currency, UI), and **PnL Reports**. rotki's pitch — "your data encrypted and stored locally, you stay in control" — is the exact local-only / no-login framing of this project, with the privacy cost being only what you choose to expose (public addresses, never keys).

**Consensus across trackers — the front-page metric set:**

1. Total portfolio value (fiat) + total BTC
2. Change over a selected period (24h / week / month / custom)
3. Portfolio-value over time chart (primary chart)
4. Per-asset / per-account breakdown with allocation shares
5. Unrealized PnL + cost basis (BlueWallet Portfolio, CoinTracker, rotki)
6. Recent-activity feed, newest first
7. Coin/UTXO detail list (BlueWallet, Sparrow)

---

## 3. Data-viz patterns

- **Equity-area chart** as the lead visual: CoinTracker's value chart is the hero, paired with timeframe chips 1D–ALL ([cointracker.com](https://www.cointracker.com/)); BlueWallet Portfolio leads with a USD-value view plus 1W→ALL holdings history ([bluewallet.io/extension](https://bluewallet.io/extension/)). Price charts are also area-style with short lookbacks (1h/6h/1d) in BlueWallet's market panel.
- **Sparklines** for compact context inside small tiles (BlueWallet's price-with-chart card in a side panel).
- **Allocation** is a summary view (Delta: "clear view of your asset allocation" ([delta.app](https://delta.app/en))); for a BTC-only tracker, allocation becomes **per-account / per-address share** of total holdings (a donut or horizontal stacked bar over watched accounts).
- **Activity timeline**: tx list sorted newest first (mempool.space address API ordering) with in/out direction, amount, and time ([mempool.space REST API docs](https://mempool.space/docs/api/rest)).
- **Fee/mempool gauge**: next-block / ~30 min / ~1 hour estimated fees, as published by BlueWallet Portfolio ([bluewallet.io/extension](https://bluewallet.io/extension/)) and served by mempool `GET /api/v1/fees/recommended` ([mempool.space REST API docs](https://mempool.space/docs/api/rest)).

---

## 4. Keyless APIs usable from a Cloudflare Worker

### mempool.space (primary feed — free, no key, no registration)

Confirmed live during this session (2026-11-07) by direct request; no auth observed:

| Endpoint | Shape | Verified live |
| --- | --- | --- |
| `GET https://mempool.space/api/v1/prices` | `{"time":1794054908,"USD":75885,"EUR":68130,"GBP":56857,"CAD":107336,"CHF":62360,"AUD":110625,"JPY":11996307}` | ✔ ([endpoint](https://mempool.space/api/v1/prices), [docs](https://mempool.space/docs/api/rest)) |
| `GET https://mempool.space/api/v1/historical-price?currency=USD` | `{"prices":[{"time":1794052800,"USD":75897}, …]}` — series of `{time, USD}` points at hourly intervals (supports `timestamp=` param addressed as `?currency=USD&timestamp=…`) | ✔ ([endpoint](https://mempool.space/api/v1/historical-price), [docs](https://mempool.space/docs/api/rest)) |
| `GET /api/address/:address` | `{address, chain_stats, mempool_stats}` with tx/funded/spent counts and sums | ✔ documented ([docs](https://mempool.space/docs/api/rest)) |
| `GET /api/address/:address/txs` (+`/chain`, `/mempool`) | newest-first tx history; 25 confirmed per page via `after_txid`; up to 50 mempool txs | ✔ documented ([docs](https://mempool.space/docs/api/rest)) |
| `GET /api/address/:address/utxo` | unspent outputs list | ✔ documented ([docs](https://mempool.space/docs/api/rest)) |
| `GET /api/v1/fees/recommended` | recommended fee levels (sat/vB) | ✔ documented ([docs](https://mempool.space/docs/api/rest)) |
| `GET /api/v1/validate-address/:address` | address validity fields | ✔ documented ([docs](https://mempool.space/docs/api/rest)) |
| `GET /api/mempool` | mempool backlog stats `{count, vsize, total_fee, fee_histogram}` | ✔ documented ([docs](https://mempool.space/docs/api/rest)) |
| `wss://mempool.space/api/v1/ws` | real-time blocks/mempool/**address tracking** | documented ([WebSocket docs](https://mempool.space/docs/api/websocket)) |

Note on xpubs: mempool.space exposes single addresses, not account-level balance for an xpub. Deriving address chains from an xpub must happen client-side (or in the Worker) and each derived address queried via `/api/address/:address` — the same model BlueWallet describes for watch-only accounts ([bluewallet.io/watch-only](https://bluewallet.io/watch-only/)). Rate limits: shipping a hard numeric limit could not be verified from an official primary page in this session; size requests conservatively and cache aggressively (Section 4.4).

### CoinGecko `simple/price` (fallback price source — requires free Demo key)

- `GET /api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true` returns `{USD, USD_market_cap, USD_24h_vol, USD_24h_change, last_updated_at}` ([docs.coingecko.com — simple/price](https://docs.coingecko.com/reference/simple-price)).
- The **Demo plan is free but issues an API key** ("Demo API plan is accessible to all CoinGecko users at zero cost"); rate limit 100 calls/min, 10,000 calls/month cap ([coingecko.com/en/api FAQ](https://www.coingecko.com/en/api)). So it is not truly keyless — contra the brief — but it is free. Its **24h change field is a precomputed buy for the 24h-change tile**; mempool.space would then be reserved for address/UTXO data.
- CoinGecko itself says "endpoints are all cached to around 1 to 5 minutes", and paid plans get ~30 s updates on `/simple/price` — respect that with the `Cache-Control` you emit ([coingecko.com/en/api FAQ](https://www.coingecko.com/en/api)).

### blockchain.info (legacy keyless endpoints)

The Blockchain.com explorer documents its blockchain API at [blockchain.com/explorer/api](https://www.blockchain.com/explorer/api) (now behind "API key access" for commercial use), and the legacy endpoints — notably `rawaddr/{addr}` (address transaction history) — "remain genuinely useful and keyless" (secondary source: [block-tracker.com explorer review](https://block-tracker.com/explorers/blockchain-com-explorer)). The provider's own docs pages were JS-shelled in this session and the exact keyless rate-limit ceiling could not be verified first-hand; treat blockchain.info as a fallback mirror of history data only, and verify CORS + limits empirically during implementation.

### Cloudflare `caches.default` — cache-friendly feeds

From the Workers Cache API reference ([developers.cloudflare.com/workers/runtime-apis/cache](https://developers.cloudflare.com/workers/runtime-apis/cache/)):

- `caches.default` is a global cache object; `put`/`match` key on the request, and **contents do not replicate across data centers** (fine: each PoP caches independently).
- **`Cache-Control` on the response passed to `cache.put()` controls TTL**; `ETag`/`Expires`/`Last-Modified` are honored; `stale-while-revalidate` and `stale-if-error` are **not** supported by `cache.put`/`match`.
- Only **GET** responses can be stored (`put` throws otherwise); responses with `Set-Cookie` are never cached.

Cacheability classification of the feeds above:

| Feed | Cache key | Suggested TTL via `Cache-Control` | Rationale |
| --- | --- | --- | --- |
| mempool `/api/v1/prices` | origin URL | 30–60 s | price moves slowly; cheap tile |
| mempool `/api/v1/historical-price` | URL incl. `timestamp`/currency | 5–15 min | point-in-time series changes only at the tail |
| mempool `/api/address/:address` | address | 30 s confirmed / 0 s when mempool_stats active | balance changes on new tx in mempool |
| mempool `/:address/txs` | address | 30–60 s, latest page only | newest-first feed; paginate historical separately with a long TTL |
| mempool `/api/v1/fees/recommended` | URL | 30 s | next-block estimates change every ~10 min |

All mempool.space price & address calls are plain GET JSON, ideal for a `fetch → cache.put` Worker proxy; using the Worker also sidesteps any CORS quirks and hides the absence of an auth layer cleanly.

---

## 5. Freshness / refresh cadence across dashboards

- **BlueWallet Portfolio** renders a "live" price and "latest blocks as they come in" — i.e. near-real-time streaming for market context, with balance recomputed on events ([bluewallet.io/extension](https://bluewallet.io/extension/)).
- **mempool.space WebSocket** is the designed mechanism for real-time blocks, mempool state, and address updates ([WebSocket docs](https://mempool.space/docs/api/websocket)); REST callers should poll at bounded intervals instead.
- **CoinGecko** tells integrators explicitly not to hammer: data is cached 1–5 min upstream, so client polling faster than ~30–60 s adds nothing ([coingecko.com/en/api FAQ](https://www.coingecko.com/en/api)).
- **CoinTracker** leans on alerts for change-pushing and warns when "your balances move or an account stops syncing" — push-on-change rather than fixed polling ([cointracker.com](https://www.cointracker.com/)).
- **BlueWallet Portfolio cost basis rule:** compute from **confirmed** UTXOs and their first-seen historical price; exclude mempool activity from PnL ([bluewallet.io/extension](https://bluewallet.io/extension/)).

**Recommended cadence for this app:** fetch on load; poll `prices` every 60 s and `address` every 30–60 s while the tab is visible (`document.visibilityState`); serve longer-TTL cached historical series; recompute PnL only on confirmed-UTXO changes; offer manual pull-to-refresh on the activity tile.

---

## 6. Recommended tiles (ranked) and their keyless API feeds

Ranked by importance for a BTC wallet tracker; the top three address the core user questions ("how much do I have / is it up / did I profit?") in the order the reference trackers lens them ([BlueWallet](https://bluewallet.io/extension/), [CoinTracker](https://www.cointracker.com/), [rotki](https://github.com/rotki/rotki)).

| # | Tile | Why it matters | Keyless API feed | Cache |
| --- | --- | --- | --- | --- |
| 1 | **Portfolio hero** — total value in USD + BTC sat/mainnet amount, with Δ vs. 24 h | The single number every tracker fronts ([BlueWallet Portfolio](https://bluewallet.io/extension/), [CoinTracker](https://www.cointracker.com/)) | `mempool.space /api/address/:address` (sum all watched addresses) + `/api/v1/prices` | address 30 s; price 60 s |
| 2 | **Activity feed** — newest-first tx list with direction, amount, fee, confirmation state | Watch-only wallets are built around transaction lists ([BlueWallet](https://bluewallet.io/watch-only/), [Sparrow](https://support.bitbox.swiss/en_US/sparrow-wallet/create-sparrow-watch-only-wallet)) | `mempool.space /api/address/:address/txs` (+ `txs/mempool` for pending, badge as unconfirmed) | 30–60 s |
| 3 | **Unrealized PnL card** — unrealized return, average buy price, cost basis | Third core metric in BlueWallet Portfolio; rotki's PnL report is a headline feature ([BlueWallet](https://bluewallet.io/extension/), [rotki](https://github.com/rotki/rotki)) | local stores of per-UTXO first-seen time fed by `mempool.space /:address/utxo` + ` /api/v1/historical-price?currency=USD&timestamp=<firstSeen>` | UTXOs 30–60 s; history per-timestamp long TTL |
| 4 | **Portfolio value chart** — area chart, timeframe chips 1D/1W/1M/YTD/ALL | Lead visual in CoinTracker + holdings-history in BlueWallet ([CoinTracker](https://www.cointracker.com/), [BlueWallet](https://bluewallet.io/extension/)) | rebuild series client-side: address tx timestamps × `mempool.space /api/v1/historical-price?currency=USD` | history 5–15 min |
| 5 | **BTC spot + 24 h change sparkline** — price, 24 h Δ%, small price line | Compact market context; BlueWallet embeds 1h/6h/1d price chart in a side panel ([BlueWallet](https://bluewallet.io/extension/)) | mempool `/api/v1/prices` (now) + `/api/v1/historical-price` (24 h sparkline); optional CoinGecko `simple/price` w/ free Demo key for the ready-made `24h_change` field ([docs](https://docs.coingecko.com/reference/simple-price)) | 60 s |
| 6 | **Account / address breakdown (allocation)** — per watched address or xpub account: BTC, USD, % of total | Delta's allocation view, per-account labels in BlueWallet ([Delta](https://delta.app/en), [BlueWallet](https://bluewallet.io/extension/)) | `mempool.space /api/address/:address` per account (+ xpub chaining client-side per [watch-only model](https://bluewallet.io/watch-only/)) | 30 s |
| 7 | **UTXO tile** — confirmed coin list: amount, USD value, µ BTC | BlueWallet Portfolio's "understand your coins" card; Sparrow-style coin awareness ([BlueWallet](https://bluewallet.io/extension/)) | `mempool.space /api/address/:address/utxo` | 30–60 s |
| 8 | **Fee & mempool context strip** — next block / ~30 min / ~1 h fee estimates + in/out share of total | Browsing-time context in BlueWallet Portfolio; helps decide on not portfolio but timing actions ([BlueWallet](https://bluewallet.io/extension/)) | `mempool.space /api/v1/fees/recommended`; `/api/mempool` for backlog ([docs](https://mempool.space/docs/api/rest)) | 30 s |

Tile sizes 4 > 1 > 2 > 3 (hero as the biggest card) map naturally to a light-theme tile grid; chain any code-only derived metrics (PnL, 24 h change) locally from `localStorage`-cached historical price points, keeping the Worker stateless.

---

## Sources

Primary:
- [mempool.space REST API docs](https://mempool.space/docs/api/rest) — endpoint shapes for address, txs, UTXO, prices, historical price, fees.
- [mempool.space WebSocket docs](https://mempool.space/docs/api/websocket) — real-time address-tracking surface.
- [GitHub: mempool/mempool](https://github.com/mempool/mempool) — project provenance.
- [docs.coingecko.com — simple/price](https://docs.coingecko.com/reference/simple-price) — endpoint shape; 24 h change; staleness fields.
- [coingecko.com/en/api FAQ](https://www.coingecko.com/en/api) — Demo plan free w/ key, 100 calls/min, 10k/mo, 1–5 min cache, ~30 s Pro updates.
- [bluewallet.io/watch-only/](https://bluewallet.io/watch-only/) — what a watch-only wallet exposes; xpub trade-off.
- [bluewallet.io/extension/](https://bluewallet.io/extension/) — full set of front-page metrics and cost-basis rule.
- [support.bitbox.swiss — Sparrow watch-only](https://support.bitbox.swiss/en_US/sparrow-wallet/create-sparrow-watch-only-wallet) — Sparrow front-page exposure.
- [sparrowwallet.com/docs/quick-start.html](https://sparrowwallet.com/docs/quick-start.html) — connectivity model.
- [cointracker.com](https://www.cointracker.com/) — front-page tiles, timeframe chips, balance-change alerts.
- [delta.app/en](https://delta.app/en), [delta.app/en/features/track](https://delta.app/en/features/track) — allocation + gains/losses positioning.
- [GitHub: rotki/rotki](https://github.com/rotki/rotki) — feature set and privacy-first framing.
- [developers.cloudflare.com/workers/runtime-apis/cache/](https://developers.cloudflare.com/workers/runtime-apis/cache/) — `caches.default` semantics, TTL via Cache-Control, GET-only.

Secondary:
- [OXT Research (Medium), Understanding Bitcoin Privacy with OXT — Part 2/4](https://medium.com/oxt-research/understanding-bitcoin-privacy-with-oxt-part-2-4-20010e0dab97) — cluster statistics surface.
- [Cypherhunter — OXT](https://www.cypherhunter.com/en/p/oxt/) — product description.
- [block-tracker.com — Blockchain.com explorer review](https://block-tracker.com/explorers/blockchain-com-explorer) — legacy keyless `rawaddr` status (verify CORS/rate limits empirically).
- [blockchain.com/explorer/api](https://www.blockchain.com/explorer/api) — API landing page (docs shell not readable in this session).

---

## Addendum — implementation finding (2026-11-07)

mempool.space throttles per-address bursts hard: a 40-address gap-scan probe hung for
more than 3 minutes, with single requests observed at 60+ s. Address balances are
therefore read from `blockchain.info/multiaddr` (bulk, keyless, ~370 ms for 40
addresses), while transactions, UTXOs, fees and every price feed stay on
mempool.space. See `docs/adr/0001-address-stats-bulk-feed.md`.

## Addendum 2 — provider fallbacks after throttling (2026-11-07)

mempool.space throttled every feed (stats, txs, UTXOs, history) during live
validation, and blockchain.info `rawaddr`/charts answered `429`. Final routing:
Blockstream Esplora for transactions and UTXOs (same shapes, 0.2–1 s), Coinbase
Exchange candles for history fallback, blockchain.info `multiaddr` (bulk) with
Esplora per-address behind it, and blockchain.info `ticker` for spot fallback.
See `docs/adr/0002-explorer-and-price-fallbacks.md`.
