"use client"

import * as React from "react"
import { GlimmProvider } from "glimm/react"
import { forgetShapes } from "skullet"
import { SkulletProvider } from "skullet/react"
import { BenchBody } from "./bench/BenchPage"
import { SiteHeader } from "./SiteHeader"
import { prefetchBenchCandles } from "@/lib/bench/cache"
import { WalletActions, WalletBody } from "./wallet/WalletPage"
import { WalletProvider } from "./wallet/WalletProvider"

export type AppPage = "wallet" | "bench"

const TITLES: Record<AppPage, string> = {
  wallet: "pzz-tracker — BTC wallet tracker",
  bench: "Benchmark — backtest BTC strategies",
}

const MemoWalletBody = React.memo(WalletBody)
const MemoBenchBody = React.memo(BenchBody)

/** Memoised so switching tabs never re-renders the eight wallet tiles. */
const WalletPane = React.memo(function WalletPane({
  visible,
  sourcesOpen,
  onSources,
  onCloseSources,
  onNavigate,
}: {
  visible: boolean
  sourcesOpen: boolean
  onSources: () => void
  onCloseSources: () => void
  onNavigate: (page: AppPage) => void
}) {
  return (
    <div data-pane="wallet" hidden={!visible}>
      <MemoWalletBody
        sourcesOpen={sourcesOpen}
        onSources={onSources}
        onCloseSources={onCloseSources}
        onNavigate={onNavigate}
      />
    </div>
  )
})

const BenchPane = React.memo(function BenchPane({ visible }: { visible: boolean }) {
  return (
    <div data-pane="bench" hidden={!visible}>
      <MemoBenchBody />
    </div>
  )
})

/**
 * The single-page shell: one persistent header, both panes kept mounted and
 * toggled with `hidden`. There is one route (`/`): the nav switch is pure
 * state, so the URL is not touched and nothing can read it as navigation. The
 * panes are memoised so only the nav's thumb moves. The bench candles are
 * prefetched while the wallet is idle and its optimizer grid only computes when
 * the Lab is on screen, so the switch stays at frame rate.
 */
export function AppShell() {
  const [page, setPage] = React.useState<AppPage>("wallet")
  const [benchSeen, setBenchSeen] = React.useState(false)
  const [sourcesOpen, setSourcesOpen] = React.useState(false)

  // Drop the static pre-hydration skeleton in a layout effect so React's first
  // measured skeleton paints in the same frame: no frame with both or neither.
  React.useLayoutEffect(() => {
    document.getElementById("boot-skeleton")?.remove()
  }, [])

  // Keep skullet's shape memory in-session only: the wallet promises nothing
  // persists beyond the vault itself, so clear stored shapes on entry and exit.
  React.useEffect(() => {
    forgetShapes()
    const clear = () => forgetShapes()
    window.addEventListener("pagehide", clear)
    return () => window.removeEventListener("pagehide", clear)
  }, [])

  const openSources = React.useCallback(() => setSourcesOpen(true), [])
  const closeSources = React.useCallback(() => setSourcesOpen(false), [])

  const go = React.useCallback((next: AppPage) => {
    setPage((prev) => (prev === next ? prev : next))
    if (next === "bench") {
      setBenchSeen(true)
      prefetchBenchCandles()
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  }, [])

  React.useEffect(() => {
    document.title = TITLES[page]
  }, [page])

  // The incoming pane lifts in while the nav's thumb travels, so the swap reads
  // as one motion instead of a hard cut. Reduced motion gets the swap alone.
  const firstRender = React.useRef(true)
  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const pane = document.querySelector<HTMLElement>(`[data-pane="${page}"]`)
    pane?.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    )
  }, [page])

  // Warm the bench series and mount its (hidden) body while the wallet is
  // idle. The inactive pane stays laid out at its real width (global.css), so
  // showing it never resizes a chart from zero during the nav glide.
  React.useEffect(() => {
    prefetchBenchCandles()
    const mountLater = () => setBenchSeen(true)
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    const id = ric ? ric(mountLater, { timeout: 3000 }) : window.setTimeout(mountLater, 1200)
    return () => {
      const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback
      if (ric && cic) cic(id)
      else window.clearTimeout(id)
    }
  }, [])

  return (
    <SkulletProvider reveal="smart">
      <GlimmProvider sweepMs={750}>
        <WalletProvider>
        <div className="min-h-dvh bg-surface-page p-3 sm:p-4 xl:p-6">
          <a
            href={page === "wallet" ? "#wallet-grid" : "#bench-content"}
            className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:rounded-full focus:bg-surface-white focus:px-4 focus:py-2 focus:outline-none focus:ring-2 focus-visible:ring-focus"
          >
            {page === "wallet" ? "Skip to wallet" : "Skip to benchmark"}
          </a>
          <div className="mx-auto max-w-[1440px]">
            <SiteHeader
              active={page}
              onNavigate={go}
              action={page === "wallet" ? <WalletActions onSources={openSources} /> : null}
            />
            <div className="relative">
              <WalletPane
                visible={page === "wallet"}
                sourcesOpen={sourcesOpen}
                onSources={openSources}
                onCloseSources={closeSources}
                onNavigate={go}
              />
              {benchSeen && <BenchPane visible={page === "bench"} />}
            </div>
          </div>
        </div>
        </WalletProvider>
      </GlimmProvider>
    </SkulletProvider>
  )
}
