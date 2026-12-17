# Wallet

The wallet state lives in [[src/components/wallet/WalletProvider.tsx#WalletProvider]] and reaches the tiles through a grouped context with portfolio, feeds and actions.

## Feed policy

[[src/lib/wallet/feeds.ts#selectFeedAddresses]] queries explicit addresses first, then the most recent extkey receipts, capped at 12; [[src/lib/wallet/feeds.ts#loadAddressHistory]] pages each address back 400 days with a 4-page cap.

## Refresh and cancellation

[[src/lib/wallet/feeds.ts#createRefreshController]] serialises refresh runs and [[src/lib/wallet/feeds.ts#startRefresh]] gates every state update on cancellation, so a new refresh, source change or unmount drops late responses. Production fetchers live in [[src/lib/wallet/fetchers.ts#httpWalletFetchers]].

## Derived values

[[src/lib/wallet/feeds.ts#computePortfolio]] aggregates extkey receipts per source, [[src/lib/wallet/feeds.ts#costOverrides]] converts manual cost basis into the display currency, and [[src/lib/wallet/feeds.ts#loadSpotCandles]] loads the four spot periods for the display currency so stale candles cannot survive a currency switch.
