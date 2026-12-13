# 0007: A colour sweep on the theme flip, and nowhere else

## Context

The appearance used to change in a single frame: the class flips, hundreds of
semantic tokens re-point, and the page is the other colour before the eye has
finished the click. Two things were wrong with that. Every element carrying a
`transition-colors` started animating towards its new value, so the page smeared
for 150 ms instead of changing. And the click was the largest visual event the
app has — it repaints everything — with no motion at all, which read as a glitch
rather than a mode.

`glimm` plays a band of WebGL colour across the viewport during a transition: the
outgoing page stays ahead of the band, the incoming one is revealed behind it. It
respects `prefers-reduced-motion`, falls back to plain navigation without WebGL,
and ships no runtime dependencies.

## Decision

**One sweep, on the theme flip.** Not on navigation: the app is a dashboard with
one route and a ten-times-a-minute pane switch, which is the case glimm's own
guidance recommends against. A mode switch is the other case in that guidance —
rare, self-inflicted, and it changes something the person cares about.

- **`GlimmProvider` wraps the shell** (`AppShell`), `sweepMs: 750`. `sweep()` runs
  `applyTheme` and `setTheme` inside its callback, so the new appearance is
  committed while the band covers it and is revealed rather than morphed into.
- **The band travels `ttb`**, away from the toggle in the top bar. Direction is
  cheap semantics: it should always run away from the thing that was pressed.
- **Two palettes, one per direction.** Going dark plays a **sunset**: violet
  `#6f2bbd`, rose `#d92d45`, horizon `#e35510`. Coming back plays a **sunrise**:
  rose `#ff8a96` to gold `#ffc247`. Both live in the token layer as
  `--sweep-dusk-*` / `--sweep-dawn-*` and reach the band through
  `brandPalette([...])` at click time, so a future palette change moves the
  sweep with it instead of leaving two hexes in a component. `ember` is the
  fallback if the tokens cannot be read.
- **The two are measured, not picked by eye.** Dusk is deep (`L` 0.47-0.63,
  `C` 0.19-0.21) because it is drawn over a *light* page and has to stain it;
  dawn is light (`L` 0.76-0.85) because it is drawn over a *dark* one and has to
  glow. Every hue is within 120° of its neighbour through magenta or red, so the
  fitted band never passes through the grey of two opposite hues.
- **Dim the band over a dark page** (`brightness: 0.85`), because the band is
  drawn over the *outgoing* appearance and blooms against near-black.

**The flip itself is transition-free.** `applyTheme` injects
`*{transition:none!important}` for the frame in which the class changes, flushes
layout, then removes it after two frames. That is a separate fix, not part of the
sweep: without it the sweeps reveal a page that is still sliding from one colour
to the other.

## Consequences

- `glimm` is a runtime dependency (~a few KB, no transitive ones). It is used in
  two files: the provider in the shell, `useGlimm()` in the header. Removing it
  means deleting those two call sites and the package.
- The page is not clickable for the 750 ms the sweep runs (a View Transition
  blocks input). That is the reason the sweep is on the theme only: it is a
  deliberate, occasional action, and its result — a repaint of everything — is
  what the animation is for.
- Reduced motion is glimm's own fallback (`reducedMotion: 'instant'`): the theme
  changes at once and no canvas is created. No guard was written around it.
- The band's canvas is `aria-hidden` and `pointer-events: none`; the toggle's
  `aria-pressed` still flips, so assistive tech gets the state change with no
  dependence on the animation.
- The toggle reads the live token values, so a future palette change moves the
  band with it. See `docs/adr/0005` for the theme mechanism and `docs/adr/0006`
  for the palette the band samples.
