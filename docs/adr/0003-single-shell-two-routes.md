# 0003: One page shell, two routes

> Amended: the shell now has **one route**. See "Update: one route" at the end —
> everything above still describes the shell itself.

## Context

The wallet and the benchmark were two separate Astro pages. Moving between
them reloaded the document: the header re-painted, every feed refetched, the
bench re-downloaded its candle series, and the nav's sliding indicator could
never animate because it was re-created each time. Users read that reload as
the page "jumping", not as navigation.

Both pages are client-rendered React islands over the same proxied feeds, so
nothing in the document actually needs to survive a round trip.

## Decision

`AppShell` owns the visible page. Both panes stay mounted and are toggled with
the `hidden` attribute; the header and the `WalletProvider` live above them and
never unmount. Switching tabs is **pure state**: the URL is not touched, so
nothing in the browser can read it as navigation and the switch cannot reload.
`/` and `/bench/` remain real routes that both render the same shell with a
different `initial`, so a deep link or a refresh lands on the right tab; the
control itself is absolutely centred in the header so it never shifts when the
side actions change (currency + Sources on the wallet, nothing on the bench).

Three rules keep the switch at frame rate:

- panes are memoised, with stable callbacks, so a tab change never re-renders
  the eight wallet tiles or the bench subtree;
- the bench candle series is prefetched while the wallet is idle, and its
  optimizer grid only computes when the Lab is open;
- the provider's poll loop reads status through a ref; depending on `status`
  restarted the effect on every `setStatus` and fired three full refreshes per
  mount.

A 200 ms lift-in on the incoming pane keeps the swap from reading as a hard
cut; reduced motion gets the swap alone. The nav's indicator slides in 200 ms,
shorter than the kit's 280 ms default because this control is used far more
often than a chart range.

## Consequences

- No reload, no refetch, no URL change, no state loss on tab switch; scroll
  resets to the top.
- The browser's back button no longer steps between tabs; `/bench/` is still
  the address for a deep link or a bookmark.
- The wallet provider now runs on the bench too (one light poll every 60 s),
  which is the same cost as having both pages open in two tabs.
- Any future page joins the shell by adding a pane and a route, not a document.
- Route-specific `<head>` (canonical, OG) still comes from the two `.astro`
  files, since those are server-rendered per URL.

## Update: one route

The two routes did not earn their keep. `/bench/` rendered the *same* shell with
a different initial state, so it was an entry point, not a page: nothing was
shared that a single URL could not share, and the second head cost a duplicate
title, description and sitemap entry to maintain. The header switch is pure
state, so the benchmark was already reachable without a URL at all.

`src/pages/bench.astro`, the `initial` prop on `AppShell` and the unused
`pageFromPath` helper are gone. `astro.config.mjs` keeps `/bench` and `/bench/`
as redirects to `/`, so old bookmarks and links land on the app instead of a
404. Everything else in the decision above still holds: both panes mounted,
`hidden` toggling, memoised subtrees, the prefetch and the 200 ms lift-in.
