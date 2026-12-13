"use client"

import { useEffect, useState } from "react"

// The theme lives in one place: a class on <html>, a `color-scheme` for the UA
// chrome, the `theme-color` meta for the browser bar, and a localStorage key so
// a choice survives a reload. A tiny inline script in the document head does the
// same job before first paint, so the app never flashes light on a dark screen.

export type Theme = "light" | "dark"

const KEY = "pzz-theme-v1"
/** `--surface-page` for each appearance: the page colour behind the meta bar. */
const COLOR: Record<Theme, string> = { light: "#eff0f2", dark: "#0b0d0f" }

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark"
}

/** The stored choice, else the system's. */
export function readTheme(): Theme {
  const stored = localStorage.getItem(KEY)
  if (isTheme(stored)) return stored
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

/**
 * Runs `change` with every CSS transition suppressed.
 *
 * Flipping the theme re-points hundreds of colours at once; without this, each
 * element with a `transition-colors` animates towards its new value and the
 * whole page smears for 150 ms. The new colours have to land in a single frame,
 * and the page's own motion (a canvas sweep, WAAPI, Motion) is unaffected.
 */
function withoutTransitions(change: () => void) {
  const style = document.createElement("style")
  style.textContent = "*,*::before,*::after{transition:none!important}"
  document.head.append(style)
  change()
  // Read a layout value so the new colours are flushed into a frame of their
  // own before the transitions are allowed back.
  void document.documentElement.offsetWidth
  const restore = () => style.remove()
  requestAnimationFrame(() => requestAnimationFrame(restore))
  // A hidden tab throttles rAF, and the rule must not outlive the flip.
  window.setTimeout(restore, 200)
}

export function applyTheme(theme: Theme) {
  withoutTransitions(() => {
    const root = document.documentElement
    root.classList.toggle("dark", theme === "dark")
    root.style.colorScheme = theme
  })
  localStorage.setItem(KEY, theme)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", COLOR[theme])
}

/**
 * The theme currently painted, read from the class on <html> (the single source
 * of truth, also set before first paint). Components that paint their own
 * colours — the benchmark's canvas art, for one — follow the flip without
 * needing a provider.
 */
export function useTheme(): Theme {
  const read = (): Theme =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark") ? "dark" : "light"
  const [theme, setTheme] = useState<Theme>(read)
  useEffect(() => {
    const root = document.documentElement
    const sync = () => setTheme(root.classList.contains("dark") ? "dark" : "light")
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])
  return theme
}
