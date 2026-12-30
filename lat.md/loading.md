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
- Benchmark: [[src/components/bench/BenchSample.tsx#BenchSample]] mirrors the
  loaded workbench with neutral blocks where results would be (profile pills
  and trade meta, money values, Rule lab stats) while keeping the real layout
  classes and structural copy: the Profiles caveat, the rule guide, money
  controls, contribution band, provenance and refresh/auto-refresh row,
  parameter grid, Reset/Run row, full Rule lab shell, the Rule curve window
  line and the pre-run results placeholder. The contribution band, provenance
  text and Rule curve window are neutral line blocks with responsive line
  counts matched to the loaded layout; no sample figure, contribution amount,
  source, date or trade count appears. Skullet therefore reserves the loaded
  height at every breakpoint. On the first load the
  Rule lab also uses the fresh run instead of the empty deferred snapshot, so it
  mounts at its full height with the rest of the content instead of growing a
  beat later.
- Transaction drawer: `TxSample` inside
  [[src/components/wallet/TxPanel.tsx#TxPanel]] shapes the summary and party
  lists while the tx is in flight.

Each feed has its own wrapper. The first paint skeleton covers the whole grid
until balances are ready; after that a secondary feed (activity, coins, fees)
shows a skeleton only while it is still empty, then reveals. A failed feed shows
an error explaining what could not load and a `Retry loading` button, and a ready
wallet with no coins or no transactions keeps its empty copy with a next step. In [[src/components/bench/BenchPage.tsx#BenchBody]]
the whole Workbench is skeletonised until the candle feed settles; its inline
status line shows a pulsing label instead of `loading market data…`.

## Loading chart labels

`ChartLoadingLabel` fades out with `ShimmeringText`
([[src/components/shimmering-text.tsx#ShimmeringText]]), which pulses opacity
instead of repainting a background gradient each frame.

The pulse runs between 0.55 and 1 and holds at full opacity when stopped or
under reduced motion. While exiting with normal motion, the wrapper fades,
drops 30 px and blurs slightly; under `prefers-reduced-motion` it fades opacity
only for 180 ms with no movement or blur.

## Boot skeleton

The client-only island's first HTML is a static `#boot-skeleton` mirroring the measured skeleton in both vault variants ([[src/pages/index.astro]], [[src/styles/global.css]]).

An inline head script reads the vault key ([[src/lib/vault.ts#VAULT_STORAGE_KEY]]) before paint and calls [[src/lib/vault.ts#bootVaultIsEmpty]], serialized into the script at build time from that exported self-contained predicate, to set `data-boot="empty"` when no valid source exists ([[src/lib/vault.ts#normalizeVault]] validates each row through the same function); CSS then shows either the empty grid (EmptyHero copy, Spot, Fees) or the full eight-tile grid. The header, nav labels and empty-hero wording are rendered at build time from shared copy ([[src/lib/copy.ts#BRAND_NAME]], [[src/lib/copy.ts#SHELL_LABELS]], [[src/lib/copy.ts#EMPTY_HERO_COPY]]) that the live components render too, and the inline theme script shares [[src/lib/theme.ts#THEME_STORAGE_KEY]] and [[src/lib/theme.ts#THEME_COLORS]] with the app theme code. Both variants repeat the real header and footer and mirror each tile's sample geometry — Activity's six rows, Coins' five UTXOs and coin-size strip, the four chart blocks, Fees' columns — so the bars land in the same boxes as the skullet skeleton that takes over.

It uses the same tokens and a CSS sweep (`--skullet-radius` as the default bar radius, so `rounded-full` and `rounded-none` match skullet's pills and blocks): a 220%-wide highlight layer translates across each bar on the compositor instead of repainting a background gradient. The theme class is already on `<html>`, so it paints in the correct appearance before any JavaScript runs. The inline sweep stops under `prefers-reduced-motion` (the highlight layer is hidden, leaving the calm base bar); inside the app skullet handles reduced motion itself (bars hold still).

[[src/components/AppShell.tsx#AppShell]] removes the boot frame in a layout effect, so React's first measured skeleton paints in the same frame with no overlap or blank frame; skullet's shape memory is still cleared on entry and `pagehide`. The hand-off keeps layout shift low: a throttled audit measured a cumulative layout shift of about 0.03.

## Choosing `client:only` over SSR

SSR (`client:load`) was rejected for now: the static boot frame covers first paint without making the data layer SSR-safe.

The vault lives in `localStorage`, the theme toggle reads
`window.matchMedia`, and the charts measure their host on the client, so
SSR would either need guarded branches through those modules or produce an
island whose markup cannot match the dark/empty state. The cost is that crawlers and no-JS visitors see only the skeleton
and the shell's document head; for a watch-only client app that trade is
acceptable. Revisit if SEO for the wallet contents becomes a goal. See
[[docs/adr/0012-skeleton-loading.md]].
