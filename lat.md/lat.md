# pzz-tracker

A watch-only Bitcoin wallet tracker and a strategy backtester, in one page shell.

This directory defines the high-level concepts, business logic, and architecture of this project using markdown. It is managed by [lat.md](https://www.npmjs.com/package/lat.md) - a tool that anchors source code to these definitions. Install the `lat` command with `npm i -g lat.md` and run `lat --help`.

- [[charts]] - how every plot is drawn and which part of it the app owns.
- [[bench]] - the benchmark workbench, its profile list and its money model.
- [[loading]] - static boot skeleton, measured skeletons, and the `client:only` shell choice.
- [[theme]] - the two-tier token table, the vivid bench scope, the transition-free flip and the sweep.
- [[wallet]] - wallet feed policy, cancellable refresh runs, and the grouped wallet context.

## Copy and locale

The interface speaks one voice: plain sentences addressed to you, sentence case, and verbs that name the action.

Headings, labels and buttons use sentence case. Errors say what failed and how to recover, destructive actions name the object and its consequence before confirming, empty states point to the next step, and a missing value never renders as zero.

`src/lib/locale.ts` owns `APP_LOCALE` (`en-US`) and the plural, list and count helpers; money, sats, percent and date formatting goes through the one cached `Intl` seam in [[src/lib/chart-format.ts]].

The seam holds the shared rules: money is formatted through options-driven currency formatters (bench `formatUsd` drops cents at $100 and above, `formatFiat` caps at two decimals), signed money and percents never print `+0` or `-0`, and `formatSats` is the single sats formatter (`0 sats`, `<1 sat`, `1,234,567 sats`). [[src/lib/bench/format.ts]] and [[src/lib/btc/portfolio.ts]] keep only thin named wrappers over it.

Every date, day and time helper pins UTC, so daily candles, chart axes, tooltips, the bench and wallet lists print the same calendar day regardless of the runtime timezone. Inline `toLocaleDateString`/`toLocaleTimeString` calls are not used for these labels.

Type runs on the `typo-*` roles in [[src/styles/global.css]], their sizes in `rem`: bench body copy uses `typo-body-02-regular` (14 px, unitless 1.5) capped at a readable measure, wrapping headings balance, and numeric tables and counters carry `tabular-nums`. Section titles across the bench share the `typo-heading-01-semibold` step under the page `h1`, and font smoothing is set once on `body`, never per component.

## Deployment

The Worker is built and deployed with the Cloudflare CLI (`cf`), configured by [[cloudflare.config.ts]].

`cf build` writes Build Output v1 to `.cloudflare/output/v1/`; `cf deploy` uploads it and attaches `pzz-tracker.bc1pzzfnxl.com`. `cf` runs on Node, never on Bun, and the CI deploy job on `main` runs after the checks. The full decision is in [[docs/adr/0009-cloudflare-cli.md]]; the commands are in [[README.md]].
