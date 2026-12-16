# 0006: Three accents, one cool neutral

> Amended by [0011](0011-vivid-bench-palette.md): the accent and status ramps
> are now vivid, built in OKLCH, and shared globally; the hue meanings and the
> neutral ramp below still hold.

## Context

The palette had five accent hues — orange, green, purple, blue, yellow — plus a
light blue and a red. Each arrived with a tile: orange for the hero, purple and
blue for the PnL's two lines, yellow and light blue for allocation slices nobody
could name. Three of the six colours on the allocation bar meant nothing beyond
"this row is not the first two".

The dark appearance inherited the same hues by inverting the ends of each ramp
(`50`/`100` became dark tints, `700`+ became light ink) so that
`bg-primary-green-100 text-primary-green-800` kept its meaning. That worked, but
it made every step mean two different things depending on the theme, and it left
the components reading hue-named tokens whose value depended on which table was
active.

## Decision

**Three accents, one status ramp, one neutral.** Blue is the brand and drives
interactive states; green means positive; amber carries secondary data; red is
the only status colour and sits 33° from the amber so the two cannot be
mistaken. Fine, red and amber are separate ramps, measured, never a tint by eye.

Two tiers, and components read only the second:

- **Primitives** name a value (`--blue-600`, `--neutral-975`, 14 steps per hue).
  Never used in a component.
- **Semantics** name a job (`--accent`, `--accent-strong`, `--accent-tint`,
  `--surface-page`, `--border-control`, `--focus`). The dark table re-points
  these and nothing else, so a component never learns which appearance is on.

Each accent ships five roles: `-tint` for cells and pills, `-soft` for the
page-adjacent wash, the bare name for a fill, `-strong` for text, `-on` for the
ink that sits on the fill. The fill *lightens* a step in dark and its ink
inverts, which is what keeps `bg-positive text-positive-on` at 4.5:1 in both.

**Colour carries state, not decoration.** The allocation bar uses the three
accents at two steps each plus the neutral for "Others"; the charts use blue as
series 1, amber as series 2, green as series 3 and the neutral as a reference
line, so a chart can never look like a fifth accent.

Neutral is cool (hue `252`, chroma `0.014`), page `#eff0f2`, card `#fbfcfd`: a
white that is not white. Dark is `#0b0d0f` for the page and `#131518` for the
card, so cards float rather than sink. Neither end reaches black or white.

## Consequences

- Every pair the app renders was measured in both appearances; the worst is the
  disabled/placeholder text at 3.85:1 (light) and the control boundary at
  3.20:1 (dark), both above their 3:1 floor. Text is 5.2:1 or better.
- `--border-control` exists because a separator and a field boundary are
  different jobs: `--border-soft` is 1.4:1 (a hairline) and never acceptable on
  an input.
- Focus rings read `--focus` (the accent) at full opacity. The old
  `ring-primary-green-500/40` measured whatever sat behind it.
- The app's old names (`--primary-orange-*`, `--error-*`) are gone. Every call
  site moved to a role (`bg-positive-tint`, `text-data-strong`, `ring-focus`),
  so the hue can change again without touching a component.
- The palette was chosen from three prototypes (warm neutral, cool neutral, pure
  graphite) rendered as a full dashboard; the cool one won. See
  `docs/adr/0005` for the theme mechanism it plugs into.
