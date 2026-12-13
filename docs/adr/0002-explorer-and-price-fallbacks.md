# ADR 0002 — Explorer and price fallbacks (Esplora, Coinbase candles, ticker)

**Status:** accepted (2026-11-07)

## Context

While validating the live page, mempool.space throttled our IP hard: address
statistics, transaction feeds, UTXOs and price history all timed out, and
blockchain.info's `rawaddr`/charts endpoints answered `429 Rate limited` after a
burst. A single free upstream is not a reliable primary for a tracker that fans
out over dozens of addresses.

Verified alternatives (2026-11-07, live requests):

- **Blockstream Esplora** (`blockstream.info/api/address/…`): same payload shapes
  as mempool.space (address stats, `/utxo`, `/txs`), answered in 0.2–1 s.
- **Coinbase Exchange candles**
  (`api.exchange.coinbase.com/products/BTC-{USD,EUR,GBP}/candles?granularity=86400`):
  keyless daily closes, ~300 points, 60–150 ms.
- **blockchain.info `multiaddr`**: bulk stats for 40–100 addresses in one request
  (still the only bulk path), with Esplora per-address as its fallback.
- **blockchain.info `ticker`**: spot fallback across all seven currencies.

## Decision

Routes try a primary then fall back, in this order:

| Route | Primary | Fallback |
|---|---|---|
| `/api/v1/spot` | mempool `/prices` (4 s) | blockchain.info `ticker` |
| `/api/v1/market/history` | mempool `/historical-price` (4 s) | Coinbase candles (USD/EUR/GBP pairs; others convert at today's ticker rate) |
| `/api/v1/market/fees` | mempool fees + mempool | Esplora `/fee-estimates` + `/mempool` |
| `/api/v1/onchain/addresses` | blockchain.info `multiaddr` | Esplora `/address/:a` (concurrency 6) |
| `/api/v1/onchain/txs` | Esplora `/txs` | mempool `/txs` |
| `/api/v1/onchain/utxos` | Esplora `/utxo` | mempool `/utxo` |

Every route returns JSON errors (never an HTML 500) and every upstream call has a
timeout, so a throttled provider degrades a tile instead of blanking the page.

## Consequences

- Coinbase candles cover ~300 days, so the 1Y range is shorter than the mempool
  full-history series; the fallback is explicitly "good enough to draw".
- Non-USD history in the fallback is today's-rate converted (mempool's series is
  historically exact when it responds).
- Adding a provider is a route-local change; the client only knows the shapes.
