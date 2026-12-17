"use client"

import * as React from "react"
import { brandPalette, useGlimm } from "glimm/react"
import { Moon, Sun } from "lucide-react"
import { BRAND_NAME } from "@/lib/copy"
import { applyTheme, readTheme, type Theme } from "@/lib/theme"
import { SiteNav } from "./SiteNav"

/** The band's palette, in sweep order: a sunset when dark comes on, a sunrise
    when light comes back. Tokens, so the band follows the theme layer. */
const SWEEP: Record<Theme, string[]> = {
  dark: ["var(--sweep-dusk-1)", "var(--sweep-dusk-2)", "var(--sweep-dusk-3)"],
  light: ["var(--sweep-dawn-1)", "var(--sweep-dawn-2)"],
}

/**
 * The persistent global header. The Wallet | Benchmark switch is absolutely
 * centred so it never shifts when the side content changes (the wallet shows a
 * currency select and Sources, the bench has no page action). On phones it
 * drops to its own centred row, still in the same place on both pages.
 *
 * The theme toggle lives here rather than in the page actions, so it is the
 * same control on both panes and keeps its place when the wallet's actions
 * change.
 */
export function SiteHeader({
  active,
  onNavigate,
  action,
}: {
  active: "wallet" | "bench"
  onNavigate: (page: "wallet" | "bench") => void
  action?: React.ReactNode
}) {
  const [theme, setTheme] = React.useState<Theme>(() => readTheme())
  const { sweep } = useGlimm()

  // The flip itself is the one moment this app earns a colour sweep for: it is
  // rare, it changes everything on screen, and it is the only way to make a
  // re-point of a hundred tokens read as one event. The band runs down the page,
  // away from the button in the top bar, and the theme changes behind it, so the
  // new appearance is revealed rather than morphed into.
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark"
    sweep(
      () => {
        applyTheme(next)
        setTheme(next)
      },
      {
        direction: "ttb",
        // The band is drawn over the outgoing page: full strength leaves a
        // light page, and 0.85 keeps it from blooming against near-black.
        brightness: theme === "dark" ? 0.85 : 1,
        palette: brandPalette(SWEEP[next]) ?? "ember",
      },
    )
  }

  return (
    <header className="relative flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex min-w-0 items-center gap-2.5">
        {/* The house mark: the pzz badge mark (double-Z on the cobalt tile, no
            name). A brand asset keeps its own colours; one file reads on both
            appearances, and the product name beside it is the accessible label. */}
        <img
          src="/logo.svg?v=3"
          alt=""
          width={32}
          height={32}
          draggable={false}
          className="size-8 shrink-0 select-none"
        />
        <span className="typo-heading-01-semibold truncate text-fg-loud">{BRAND_NAME}</span>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          className="flex size-9 shrink-0 select-none items-center justify-center rounded-full border border-border-soft text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:size-11 focus-visible:ring-2 focus-visible:ring-focus"
        >
          {theme === "dark" ? <Sun aria-hidden size={16} strokeWidth={1.75} /> : <Moon aria-hidden size={16} strokeWidth={1.75} />}
        </button>
        {action}
      </div>

      {/* Last in the DOM: below the actions on a phone, centred from sm up. */}
      <div className="flex w-full justify-center sm:absolute sm:top-1/2 sm:left-1/2 sm:w-auto sm:-translate-x-1/2 sm:-translate-y-1/2">
        <SiteNav active={active} onNavigate={onNavigate} />
      </div>
    </header>
  )
}


