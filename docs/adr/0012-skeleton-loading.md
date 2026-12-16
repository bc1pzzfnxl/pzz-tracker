# 0012: Measured skeletons with skullet and a static boot frame

## Context

The page is a single `client:only="react"` island, so before hydration the HTML
was an empty body. After hydration, every wallet tile and the benchmark pane
showed centred `Loading …` copy or `—` placeholders, then jumped to its real
layout. The benchmark and transaction drawer did the same. The goal is no blank
page and no text placeholder: a skeleton in the shape of the content that
arrives, in both themes and at every breakpoint.

## Decision

**Use skullet for measured loading skeletons, themed by CSS tokens.**
[[src/components/ui/loading.tsx#Loading]] wraps a tile in skullet's `Skeleton`.
While its data is missing, skullet renders a `sample` invisibly, measures it,
and draws shimmer bars in its exact geometry; it then reveals the real content
over the same box. The provider lives at the root with `reveal="smart"` so a
fast response never flashes a skeleton. No `mode` or JS colour theme is passed:
`--skullet-base` and `--skullet-highlight` in [[src/styles/global.css]] resolve
from the semantic surfaces in both appearances, so skeletons follow the app
theme switch without a JS table. Skullet's shape memory is cleared on mount and
on `pagehide`; no shape persists across visits.

**Samples render the real components against fixed data.** Wallet samples use
`WalletContext` with plausible values, chart wrappers mark their plot as one
`skullet-block` while rendering as a sample (SVGs cannot be measured leaf by
leaf), and the benchmark and transaction drawer have small sample layouts.
This keeps the skeleton's layout tied to the component it covers.

**One skeleton per tile, not one per page.** The first paint skeleton covers
the grid until balances are ready; secondary feeds each keep a skeleton only
while they are still empty, then reveal. Failed feeds keep their unavailable
state and Retry; ready-but-empty wallets keep their existing copy.

**Keep `client:only` and serve a static boot skeleton from the HTML.** The
`#boot-skeleton` in [[src/pages/index.astro]] mirrors the header and tile grid
with the same tokens and a CSS shimmer, is removed by `AppShell` on mount, and
hands over to skullet's measured skeleton at the same layout. Rendering the
shell on the server (`client:load` / SSR React) was rejected because the vault
is `localStorage`-backed, the theme toggle reads `window.matchMedia`, and the
charts measure their host on the client; SSR would require guards through that
code or produce mismatched markup. The trade-off is that non-JS visitors and
crawlers only see the boot skeleton and document head.

## Consequences

- `skullet@0.0.3` is a runtime dependency. Its provider injects its own style
  tag; because we pass no theme, its default palette does not override the
  token values from `global.css`.
- The boot skeleton duplicates the wallet grid geometry in static HTML. Any
  change to the header or the grid's row spans/height needs a matching edit
  there; the measured skullet skeletons do not need that maintenance because
  they measure the real tiles.
- Loading copy is gone from the tiles; only skullet's screen-reader `label`
  remains (visually hidden), and each skeleton is `aria-hidden` for sighted
  users.
- Reduced motion: skullet holds its bars still and the boot CSS shimmer stops;
  layout shift stays low because both skeletons share the loaded geometry.
- Tests: pure engine tests are unaffected. The loading states are verified in
  the dev server with a throttled API (both themes, 1440 and 390, CLS, reduced
  motion, console clean).
