# 0005: One token set, two themes

## Context

The app was light-only, and said so: `color-scheme: light`, every surface and
foreground in a single `:root` block, no `.dark` counterpart. That was a
deliberate scope cut, not a bug — but it meant a dark screen at night showed a
white page, and the "dark" block the Bklit registry appends on every install had
to be deleted each time because nothing could use it.

Adding dark is not a filter. Half the colour in the app is not a token: the
charts draw `--chart-*`, the benchmark's grid paints positive/negative cells with
`bg-primary-green-100 text-primary-green-800`, the header's primary button is
`bg-fg-loud text-fg-white`, and the modal's scrim was `bg-fg-loud/25` — which in
dark would have been a *white* veil.

## Decision

One set of **semantic names**, two value tables. Every component already reads
`bg-surface-white` / `text-fg-loud` / `border-border-soft`; dark is a second
`--surface-*`/`--fg-*`/`--border-*`/`--icon-*` block scoped to `.dark`, so no
component had to learn about a theme beyond the places where a literal was
hiding (below).

Three rules make it work without touching every file:

- **`[data-charts]` is re-declared too.** Each card re-declares the surface
  tokens to scope the chart palette, so the dark block targets
  `.dark, .dark [data-charts]`; otherwise a card would stay light inside a dark
  page.
- **The accent ramps invert their ends.** `primary-*-50/100` become dark tints
  and `600/700/800` become light ink. That keeps
  `bg-primary-green-100 text-primary-green-800` meaningful in both themes with no
  `dark:` variants, and keeps the benchmark grid readable.
- **Two tokens are new, not remapped.** `--surface-page` (the body background,
  previously borrowed from `--surface-soft`, which is also a *fill inside* a
  card and must move the other way) and `--scrim` (the modal veil, dark in both
  themes).
- **`--surface-loud` and `--fg-white` are a pair.** The loud surface is the
  inverted one (near-black in light, near-white in dark) and `--fg-white` is the
  ink that sits on it, so `bg-surface-loud text-fg-white` works in both. Call
  sites using Tailwind's literal `text-white` on that surface were moved to
  `text-fg-white`.

Charts keep `--chart-1..5` (the app palette, unchanged) but their **sign**
colours get brighter dark values: a 6 px candle body and a 2.5 px line need more
light than a filled surface, and the UI's green/red are tuned for fills.

The theme is a class on `<html>`, set before first paint by a small inline script
in the document head (`localStorage` choice, else `prefers-color-scheme`), so the
app never flashes light. `src/lib/theme.ts` owns the key, the class, the
`color-scheme` property and the `theme-color` meta; the toggle sits in the
header, left of the page actions, because it belongs to the shell rather than to
either pane.

## Consequences

- The Bklit CLI's `.dark` block can finally be merged instead of deleted; the
  next install will append its own and the values here win or need re-mapping.
- A new colour must be a semantic token (or a `dark:` pair) to work in both
  themes. A literal `bg-white` is now a bug, not a shortcut.
- The toggle is ~30 lines and one inline script: no theme provider, no context,
  no flash, no hydration mismatch (the shell is `client:only`).
- The `data-charts` scoping rule means the chart palette lives on the card, so a
  future theme (a "high contrast" variant, say) is one more block, not a
  refactor.
