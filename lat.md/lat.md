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

## UI primitives

Shared controls in [[src/components/ui]] are `@ui-sdk/react` primitives styled with Panelo UI source and this project's semantic tokens, so screens compose controls instead of restyling native ones.

[[src/components/ui/button.tsx#Button]] wraps `@ui-sdk/react/button` with the project variants (`default`, `outline`, `secondary`, `ghost`, `destructive`, `contrast`, `link`, `none`) and sizes; `asChild` maps to the primitive's `render`, and pending/success and native `disabled` semantics stay the primitive's. Bench `PrimaryButton` keeps the primitive enabled and reports `aria-disabled`, so an invalid run still focuses the offending control. [[src/components/ui/input.tsx#Input]], [[src/components/ui/label.tsx#Label]] and [[src/components/ui/field.tsx#Field]] wrap the matching UI SDK parts and let Field wire label ids and descriptions. [[src/components/ui/select.tsx#Select]] drives the header currency picker on the UI SDK Select top-layer listbox. [[src/components/ui/switch.tsx#Switch]] composes its thumb into the Tracked/Paused pill. [[src/components/ui/collapsible.tsx#Collapsible]] drives the Supported formats and format explanation disclosures, [[src/components/ui/toggle-group.tsx#ToggleGroup]] the consolidation fee tiers, and [[src/components/ui/tabs.tsx#Tabs]] the bench result views; both result panels pass `keepMounted` so the ledger stays mounted behind the Parameter grid tab and never replays its charts.

[[src/components/ui/alert.tsx#Alert]] carries the neutral, destructive, success and data callouts; only live errors and notices use alert/status roles, while the data variant stays a plain note. [[src/components/ui/badge.tsx#Badge]], [[src/components/ui/card.tsx#Card]], [[src/components/ui/empty.tsx#Empty]] and [[src/components/ui/spinner.tsx#Spinner]] are adapted from Panelo UI and shadcn/ui onto the same tokens. [[src/styles/global.css]] imports `@ui-sdk/core/layer.css` first so the SDK's hidden-part rule and layers apply before Tailwind; `@ui-sdk/core` and `class-variance-authority` are direct dependencies. Measured `Collapsible` panels animate height and opacity from the SDK's height variable, feedback alerts and the Undo banner share the `.feedback-in` entrance, and reduced motion keeps colour/opacity fades without transform movement. The bench's visible DOM contract stays locked by `bun bench/fluid-bench/measure.ts`.

## Deployment

The Worker is built and deployed with the Cloudflare CLI (`cf`), configured by [[cloudflare.config.ts]].

`cf build` writes Build Output v1 to `.cloudflare/output/v1/`; `cf deploy` uploads it and attaches `pzz-tracker.bc1pzzfnxl.com`. `cf` runs on Node, never on Bun, and the CI deploy job on `main` runs after the checks. The Worker enables Workers Logs and Traces with request query strings redacted, so watched addresses and txids in API URLs do not enter logs (logs sample every request; traces sample 10%). Page responses carry Astro's build-hashed CSP header (`default-src 'self'`, `connect-src 'self'`, `img-src 'self' data:`, `font-src 'self'`, `script-src 'self'` plus hashes including the inline boot scripts registered with `Astro.csp.insertScriptHash`, no `unsafe-inline`/`unsafe-eval`; `style-src 'self' 'unsafe-inline'` because UI SDK/skullet inject style tags and React applies style props). Worker-rendered API responses and static assets use [[src/middleware.ts]] and [[public/_headers]] for baseline headers (`nosniff`, no framing, strict-origin referrer, restrictive permissions) and a narrow `frame-ancestors`/`base-uri`/`object-src` CSP fallback. Public API rate limiting is not an in-app counter: configure a Cloudflare zone **Security → WAF → Rate limiting rules** rule for `POST /api/v1/onchain/addresses` (edge-counted, e.g. 60/min per IP, `429`); the Worker stores no client IP and keeps query strings out of logs. The full decision is in [[docs/adr/0009-cloudflare-cli.md]]; the commands are in [[README.md]].
