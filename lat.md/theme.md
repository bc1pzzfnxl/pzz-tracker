# Theme

Light and dark share one semantic token table, and the flip between them is the
only moment the app plays a colour sweep.

## Token model

Two tiers: primitives name a value and are never used; semantics name a job and
are the only thing a component reads.

Primitives hold only the steps a role consumes (`--blue-600`, `--neutral-975`);
semantics carry the roles (`--surface-page`, `--accent`, `--positive-tint`,
`--border-control`, `--focus`), each pointing at a primitive. The dark table
re-points roles only, so a component never learns which appearance is on. Both
live in `[[src/styles/global.css]]`; the palette itself is
[[docs/adr/0006-three-accents.md]], with the vivid ramp values in
[[docs/adr/0011-vivid-bench-palette.md]].

The inline script in the document head sets the class before first paint from
[[src/lib/theme.ts#THEME_STORAGE_KEY]] and [[src/lib/theme.ts#THEME_COLORS]],
so the app never flashes light on a dark screen.
[[src/lib/theme.ts#applyTheme]] owns the class, the `color-scheme` property, the
`theme-color` meta and the stored key.

### The vivid accent ramps

Four vivid ramps run across the whole app: blue interactive, green positive,
amber secondary data, red status.

Each keeps one OKLCH hue and only the steps a role consumes. The slider fill
reads `--accent`, not `--positive`. See
[[docs/adr/0011-vivid-bench-palette.md]].

### The flip is transition-free

`applyTheme` runs the class change with transitions suppressed, so the new
colours land in one frame.

Re-pointing every token at once would otherwise start every `transition-colors`
on the page towards its new value and smear the change over 150 ms. The class
change runs with `*{transition:none!important}` in the head, flushes layout, and
removes the rule two frames later.

## The sweep

The toggle is the one event in the app that earns a colour sweep: it repaints
everything, and it is deliberate.

[[src/components/AppShell.tsx#AppShell]] mounts `GlimmProvider` with
`sweepMs: 750`; [[src/components/SiteHeader.tsx#SiteHeader]] calls `sweep()` and
puts `applyTheme` and `setTheme` inside the callback, so the new appearance is
committed behind the band and revealed rather than morphed into. See
[[docs/adr/0007-theme-sweep.md]].

- **Direction follows the action**: `ttb`, away from the button in the top bar.
- **The palette comes from the tokens**: `--sweep-dusk-*` (violet, rose,
  horizon) when dark comes on, `--sweep-dawn-*` (rose, gold) when light comes
  back, both resolved through `brandPalette([...])` at click time, with `ember`
  as the fallback.
- **Dusk is deep and dawn is light**, because the band is drawn over the outgoing
  page: a light page needs a saturated band to stain it, a dark one needs a pale
  band to glow.
- **The band is dimmed over a dark page** (`brightness: 0.85`), because it is
  drawn over the outgoing appearance.
- **Nothing sweeps on navigation.** The app has one route and a pane switch used
  many times a session; glimm's own guidance rules that out, and the pane switch
  keeps its own 200 ms lift instead ([[src/components/AppShell.tsx#AppShell]]).

Reduced motion is the library's own fallback: the theme changes instantly and no
canvas is created, so no guard is written around it. The canvas is
`aria-hidden`, and `aria-pressed` on the toggle reports the state whether or not
the sweep runs.
