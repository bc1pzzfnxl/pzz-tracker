# Loading

The app never shows a blank page or a text placeholder: the first paint is a
static skeleton, and every data-backed tile swaps a measured skeleton for its
real content in the same box.

## Measured skeletons

`Loading` ([[src/components/ui/loading.tsx#Loading]]) wraps any tile or panel whose data can be absent: skullet measures an invisible `sample` and shimmers in its exact box.

While loading, [skullet](https://skullet.dev) renders the `sample` invisibly, measures its geometry and draws animated bars in its place; when data lands it reveals the real content over the same box. The
provider sits once at the root ([[src/components/AppShell.tsx#AppShell]]) with
`reveal="smart"`, so data that beats skullet's hold never flashes a skeleton.

Appearance comes from CSS custom properties in [[src/styles/global.css]]:
`--skullet-base` and `--skullet-highlight` point at the semantic surfaces in
both appearances, so a theme toggle repaints skeletons with the theme and no JS
colour table is passed to the provider. Skullet's shape memory is cleared on
entry and on `pagehide` in [[src/components/AppShell.tsx#AppShell]], so nothing
beyond the vault persists in `localStorage`.

Samples are fixed-data renders of the real tiles, not hand-drawn copies:

- Wallet: [[src/components/wallet/WalletSample.tsx#SampleWallet]] feeds
  `WalletContext` a plausible wallet, so Hero, Activity, PnL, Coins, Allocation,
  Flows and Network measure the real layout. `SampleSpotTile` draws the spot
  chart directly so the hidden sample never fires the candle feed.
- Chart plots: an SVG cannot be measured leaf by leaf, so the four chart
  wrappers mark their plot area with `skullet-block` when
  [[src/components/ui/loading.tsx#useSampleMode]] is true; skullet draws the
  plot as one block instead of leaving a hole.
- Benchmark: [[src/components/bench/BenchSample.tsx#BenchSample]] renders the
  Workbench first paint (profile list plus the `Pick a profile` prompt) while
  candles load.
- Transaction drawer: `TxSample` inside
  [[src/components/wallet/TxPanel.tsx#TxPanel]] shapes the summary and party
  lists while the tx is in flight.

Each feed has its own wrapper. The first paint skeleton covers the whole grid
until balances are ready; after that a secondary feed (activity, coins, fees)
shows a skeleton only while it is still empty, then reveals. A failed feed shows
an error explaining what could not load and a `Retry loading` button, and a ready
wallet with no coins or no transactions keeps its empty copy with a next step. In [[src/components/bench/BenchPage.tsx#BenchBody]]
the whole Workbench is skeletonised until the candle feed settles; its inline
status line shows a shimmer bar instead of `loading market data…`.

## Boot skeleton

The page is a `client:only="react"` island ([[src/pages/index.astro]]), so the first HTML is a static `#boot-skeleton` mirroring the header and tile grid.

It uses the same tokens and a CSS shimmer; the
theme class is already on `<html>`, so it paints in the correct appearance
before any JavaScript runs. `AppShell` removes it on mount, and skullet's first
measured skeleton takes over at the same geometry.

The inline shimmer is pure CSS and stops under `prefers-reduced-motion`; inside
the app skullet handles reduced motion itself (bars hold still). The hand-off
keeps layout shift low: a throttled audit measured a cumulative layout shift of
about 0.03.

## Choosing `client:only` over SSR

SSR (`client:load`) was rejected for now: the static boot frame covers first paint without making the data layer SSR-safe.

The vault lives in `localStorage`, the theme toggle reads
`window.matchMedia`, and the charts measure their host on the client, so
SSR would either need guarded branches through those modules or produce an
island whose markup cannot match the dark/empty state. The cost is that crawlers and no-JS visitors see only the skeleton
and the shell's document head; for a watch-only client app that trade is
acceptable. Revisit if SEO for the wallet contents becomes a goal. See
[[docs/adr/0012-skeleton-loading.md]].
