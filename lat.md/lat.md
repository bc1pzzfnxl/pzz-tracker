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

`src/lib/locale.ts` owns `APP_LOCALE` (`en-US`); all date, number, plural and list formatting goes through `Intl` helpers built on it (`plural`, `formatList`, `formatCount`), with formatters in [[src/lib/btc/portfolio.ts]] and [[src/lib/chart-format.ts]] defaulting to the same locale.

## Deployment

The Worker is built and deployed with the Cloudflare CLI (`cf`), configured by [[cloudflare.config.ts]].

`cf build` writes Build Output v1 to `.cloudflare/output/v1/`; `cf deploy` uploads it and attaches `pzz-tracker.bc1pzzfnxl.com`. `cf` runs on Node, never on Bun, and the CI deploy job on `main` runs after the checks. The full decision is in [[docs/adr/0009-cloudflare-cli.md]]; the commands are in [[README.md]].
