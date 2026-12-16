# 0011: Vivid accent ramps across the app

## Context

The benchmark workbench read as monotonous: almost every surface was neutral and
the primary action and selected row were black or grey. The palette already had
semantic tokens for four accents (blue interactive, green positive, amber data,
red danger), so the fix was a chroma change on those ramps, not new hues. After
review on the benchmark pane, the same palette was extended to the wallet.

## Decision

**Same hue meanings, brighter ramps, one global table.** The blue, green, amber
and red ramps are rebuilt with `culori` at constant OKLCH hue (blue 262°, green
148°, amber 48°, red 22°), a lighter tint ladder and higher chroma through the
middle steps. Primitives stay named by hue and step (`--blue-600`, `--green-200`)
and only the steps a role consumes are declared. The semantic tier in `:root`
and `.dark` points at those primitives; components still read only semantic
tokens. There is no `.palette-vivid` scope any more: the wallet and the benchmark
share the table.

**Colour roles stay strict.** Blue is interactive, green is positive, amber is
secondary data, red is status. The wallet's filled actions (`Add a wallet`,
`Add wallet`) moved from `bg-positive` to `bg-accent` with `text-accent-on`, and
the Slider fill reads `--accent` instead of borrowing `--positive`. The header's
`Sources` button stays a neutral filled action; it is not a status hue.

Measured with `culori` (WCAG) on the rendered DOM in both appearances, for the
benchmark workbench, the empty wallet, a populated wallet and the Sources
dialog: every text and UI pair passes except the two noted below, which were
left unchanged. The tightest accent pairs are the active tag on `accent-tint`
(4.54:1 light, 6.34:1 dark), the primary button ink (5.04:1 light, 5.38:1 dark)
and the vivid chart sign colours. No pair relies on colour alone: pills carry an
icon and a label.

## Consequences

- Adding `--color-{accent,positive,data,danger}-border` to `@theme inline` exposed
  the existing border roles to Tailwind.
- The old neutral palette and ADR 0006's neutral choices are unchanged; its
  accent/status section is amended by this record.
- Pre-existing pairs observed during the audit and left as-is:
  - `text-fg-soft` on `bg-surface-soft` (`Nothing tracked yet…`): 4.47:1 light,
    below the 4.5:1 text threshold.
  - The decorative Bitcoin mark (white `₿` on `#f9aa4b`): 1.93:1; a logo, so
    exempt from the text requirement.
