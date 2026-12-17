"use client"

// The workbench's first paint as fixed sample markup: the profile list and the
// "pick a profile" prompt. Skullet measures it while the candle feed loads, so
// the real workbench reveals into the same boxes.

import * as React from "react"
import { describeStrategy } from "@/lib/bench/strategies"

/** skullet draws an element carrying this attribute as one block. */
const BLOCK = { "skullet-block": "" } as const

/** Fixed Sample figures (not live results) shown while the candle feed loads.
 *  The tag and name come from the strategy registry so a rename stays in sync. */
const SAMPLE_FIGURES = [
  { id: "MA_CROSS", meta: "Ends in cash · 10 trades", alpha: "+81.4%" },
  { id: "RSI_DCA", meta: "104 trades", alpha: "+18.6%" },
  { id: "MACD_TREND", meta: "33 trades", alpha: "+49.9%" },
  { id: "MACRO_200W", meta: "104 trades", alpha: "+11.2%" },
] as const

const PROFILES = SAMPLE_FIGURES.map(({ id, meta, alpha }) => {
  const { name, profile } = describeStrategy(id)
  return { id, tag: profile.tag, name, meta, alpha }
})

export function BenchSample() {
  return (
    <>
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <aside className="rounded-3xl bg-surface-white p-5 lg:sticky lg:top-4">
          <h2 className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Profiles</h2>
          <p className="typo-body-02-regular mt-2 text-fg-normal text-pretty">
            Select a profile to compare against the baseline. Every figure on the right reflects this choice.
          </p>
          <div className="mt-4 flex flex-col gap-1.5" aria-hidden>
            {PROFILES.map((profile) => (
              <div key={profile.id} className="flex w-full items-center gap-2.5 rounded-2xl border border-transparent px-2.5 py-3 sm:gap-3 sm:px-3">
                <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
                <span className="min-w-0 flex-1">
                  <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">{profile.tag}</span>
                  <span className="typo-label-02-semibold mt-0.5 block text-balance leading-snug text-fg-loud">{profile.name}</span>
                  <span className="typo-label-01-regular mt-0.5 block leading-snug text-fg-normal">{profile.meta}</span>
                </span>
                <span className="typo-label-01-semibold inline-flex shrink-0 items-center rounded-full px-2 py-1 tabular-nums">
                  {profile.alpha}
                </span>
                <span {...BLOCK} className="size-3.5 shrink-0 rounded-full max-[380px]:hidden" />
              </div>
            ))}
          </div>
        </aside>

        <div className="min-w-0">
          <div className="flex flex-col items-center rounded-3xl border border-dashed border-accent-border bg-accent-soft px-6 py-12 text-center">
            <span {...BLOCK} className="size-11 shrink-0 rounded-2xl" />
            <p className="typo-heading-01-semibold mt-4 text-fg-loud">Pick a profile</p>
            <p className="typo-body-02-regular mx-auto mt-2 max-w-prose text-fg-normal text-pretty">
              Choose a money plan and a window, then run the backtest. Each answer fills this pane.
            </p>
          </div>
        </div>
      </div>

      <p className="typo-body-02-regular mx-auto mt-8 max-w-prose text-center text-fg-normal text-pretty">
        Backtest, not advice. Signals fill at the next open (zero look-ahead), fees and slippage are included, and the
        optimizer is in-sample.
      </p>
    </>
  )
}
