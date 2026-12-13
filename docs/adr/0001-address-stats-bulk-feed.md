# ADR 0001 — Address stats via blockchain.info `multiaddr`, mempool.space for the rest

**Status:** accepted (2026-11-07)

## Context

The gap scan derives up to ~100 addresses per chain and needs a stats block per
address. Against `mempool.space/api/address/:address`, a 40-address probe hung for
more than three minutes during implementation (2026-11-07), and even the 20-address
case showed single upstream requests taking 60+ s under throttling. A one-time xpub
scan that takes minutes is not shippable.

`blockchain.info/multiaddr?active=a|b|…&n=0` answers 40 addresses in ~370 ms with
`n_tx`, `total_received`, `total_sent` and `final_balance` — keyless, no account.

## Decision

`POST /api/v1/onchain/addresses` reads balances from blockchain.info `multiaddr`
(chunks of 100, one request), mapping `n_tx / total_received / total_sent` onto the
mempool `AddressStats` shape. If multiaddr fails, the route falls back to the
per-address mempool call (concurrency 3). Everything else stays on mempool.space:
spot price, price history, transaction feeds, UTXOs, fees and mempool depth.

Consequences:

- `mempool_stats` is reported as zero by the bulk feed, so pending balances do not
  appear in the address stats. Pending coins still show through the UTXO feed.
- The route caches per content: the cache key carries the address list, so two
  batches can never share a cache entry.
- PnL stays correct: cost basis uses confirmed UTXOs from mempool, not the bulk
  balance.

## Considered options

- **mempool.space per address only** — correct but unusable for scans (minutes).
- **One mempool request per address in parallel, more workers** — upstream throttles;
  more concurrency made it worse, and it hammers a free public service.
- **Blockchair** — docs were not verifiable in the veille session, desk rejects
  automated fetches without a key; kept as a fallback candidate only.
