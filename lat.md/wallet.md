# Wallet

The wallet state lives in [[src/components/wallet/WalletProvider.tsx#WalletProvider]] and reaches the tiles through a grouped context with portfolio, feeds and actions.

## Feed policy

Feeds cover every enabled watched address; activity pages each address through its full history.

[[src/lib/wallet/feeds.ts#selectFeedAddresses]] returns every enabled address (explicit plus extkey receipts, deterministic vault order, de-duplicated), with no address cap. [[src/lib/wallet/feeds.ts#loadAddressHistory]] pages each address until an empty page, no confirmed cursor, a repeated cursor, or the 500-page safety cap. Historical transaction pages (`after` set) get a 24h edge cache while the first page keeps 45s.

## Multi-source integrity

Addresses are owned by one enabled Source, and manual cost basis is prorated per Source, so overlapping wallets never double-count.

[[src/lib/wallet/sources.ts#claimSourceAddresses]] assigns each address to the first enabled Source that claims it; [[src/lib/wallet/feeds.ts#computePortfolio]] sums only those owned addresses. Adding an overlapping address or extkey is refused in `WalletProvider`; re-adding the same descriptor still upserts. [[src/lib/wallet/sources.ts#prorateInvestedOverrides]] converts each Source's `Invested` to the display currency and prorates it across that Source's confirmed UTXOs by sats, so a multi-address xpub keeps the entered total once and distinct wallets add up.

## Refresh and cancellation

[[src/lib/wallet/feeds.ts#createRefreshController]] serialises refresh runs and [[src/lib/wallet/feeds.ts#startRefresh]] gates every state update on cancellation, so late responses are dropped.

Core spot/stats/history share a 15s timeout; fees, UTXOs and fully paged activity get 90s and six concurrent addresses. The 60s poll skips while a refresh is active. Production fetchers live in [[src/lib/wallet/fetchers.ts#httpWalletFetchers]].

## Derived values

Derived values aggregate owned addresses, prorate manual cost basis and load five spot candle periods.

[[src/lib/wallet/feeds.ts#computePortfolio]] aggregates each Source's owned addresses, [[src/lib/wallet/feeds.ts#costOverrides]] delegates invested proration to `sources.ts`, and [[src/lib/wallet/feeds.ts#loadSpotCandles]] loads `1D`, `1W`, `1M`, `1Y` and `ALL` for the display currency so stale candles cannot survive a currency switch.

## Full-history views

PnL and spot charts use the full history instead of fixed 365-day or 300-candle caps.

[[src/lib/present.ts#pnlSeries]] covers the span from the earliest activity UTC day through the last close when no day limit is passed, and PnL labels add the year past 365 days. `spotMarkers` defaults to every confirmed transaction in the visible candle window (the rug dedups per day); Coinbase OHLC candles page back up to 5,000 daily bars for `ALL`, while the fallback uses body-only candles from the full mempool price history without invented wicks. The Coinbase history fallback also pages to its listing era; mempool history remains full from 2010.

## Sources panel

The Sources modal shows every tracked Source as a ledger row: name, balance, full descriptor, cost basis and management.

[[src/components/wallet/SourcePanel.tsx#SourcePanel]] keeps the add form under the modal header with an optional name (blank generates the default label) and the descriptor; the Add button stays disabled until text is present, and the submit runs the secret-shape check before [[src/components/wallet/WalletProvider.tsx#WalletProvider]] validates the descriptor and refuses overlaps. Supported formats is a Collapsible disclosure, and a watch-only amber Alert sits above the list. One removal can be armed at a time; it disarms after six seconds or on `Escape`, and the nine-second Undo banner reinserts the exact row through [[src/lib/vault.ts#restoreSource]].

Each row is [[src/components/wallet/SourcePanel.tsx#SourceCard]]. Its name is an inline editable field saved by [[src/lib/vault.ts#renameSource]], and the format chip opens a plain-language explanation from [[src/components/wallet/SourcePanel.tsx#formatFor]]. The balance leads with BTC in a large tabular figure ([[src/components/wallet/SourcePanel.tsx#formatBtcBalance]]), then fiat and sats; a paused source shows Paused, and a loading or failed feed shows Syncing… or Balance unavailable. The descriptor is always shown whole, broken at four-character chunks by [[src/components/wallet/SourcePanel.tsx#BreakableText]], with [[src/components/wallet/SourcePanel.tsx#CopyButton]] providing `Copied` / `Failed` feedback. The footer pairs [[src/components/wallet/SourcePanel.tsx#InvestedField]] on the left with a Tracked/Paused switch and Remove on the right; the Invested input groups thousands through [[src/components/wallet/SourcePanel.tsx#groupThousands]] as you type and [[src/components/wallet/SourcePanel.tsx#ungroupThousands]] before saving, converting a stored amount to the display currency.
