"use client"

// The workbench's first paint as fixed sample markup: the strategy switcher in
// the header, the full-width setup card and the curves/data card. Skullet
// measures it while the candle feed loads, so the real page reveals into the
// same one-column boxes.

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
      <section className="mt-4 rounded-3xl bg-surface-white p-4 sm:p-5" aria-hidden>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Profiles</h2>
          <p className="max-w-prose typo-label-02-regular text-fg-normal text-pretty">
            Select a profile to compare against the baseline. Every figure below reflects this choice.
          </p>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {PROFILES.map((profile) => (
            <div key={profile.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-transparent p-3">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
                  <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">{profile.tag}</span>
                </span>
                <span className="typo-label-01-semibold inline-flex shrink-0 items-center rounded-full px-2 py-1 tabular-nums">
                  {profile.alpha}
                </span>
              </div>
              <span className="typo-label-02-semibold block text-balance leading-snug text-fg-loud">{profile.name}</span>
              <span className="typo-label-01-regular block leading-snug text-fg-normal">{profile.meta}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-3xl bg-surface-white p-5 sm:p-6 lg:p-8" aria-hidden>
        <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Set up</p>
        <span {...BLOCK} className="mt-2 block h-6 w-64 rounded-full" />
        <p className="typo-body-02-regular mt-2 max-w-prose text-fg-normal text-pretty">
          Set what this profile trades with. Both sides receive the same money; only the timing differs.
        </p>
        <div className="mt-4 rounded-2xl border border-border-soft bg-surface-soft px-4 py-4 sm:px-5">
          <span {...BLOCK} className="block h-3 w-40 rounded-full" />
          <span {...BLOCK} className="mt-3 block h-3 w-full rounded-full sm:w-4/5" />
          <div className="mt-4 flex flex-wrap gap-2">
            <span {...BLOCK} className="h-8 w-28 rounded-full" />
            <span {...BLOCK} className="h-8 w-28 rounded-full" />
            <span {...BLOCK} className="h-8 w-28 rounded-full" />
          </div>
          <span {...BLOCK} className="mt-3 block h-16 w-full rounded-xl" />
        </div>
        <div className="mt-6 grid gap-x-6 gap-y-4 border-t border-border-sub pt-5 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
          {PROFILES.slice(0, 4).map((profile) => (
            <div key={profile.id} className="min-w-0">
              <span {...BLOCK} className="block h-3 w-24 rounded-full" />
              <span {...BLOCK} className="mt-2 block h-7 w-full rounded-full" />
            </div>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-3xl bg-surface-white p-5 sm:p-6 lg:p-8" aria-hidden>
        <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-accent-strong">Curves &amp; data</p>
        <span {...BLOCK} className="mt-2 block h-5 w-52 rounded-full" />
        <div className="mt-4 rounded-2xl border border-border-soft bg-surface-white p-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <span {...BLOCK} className="block h-48 w-full rounded-xl sm:h-56 xl:h-64" />
            <span {...BLOCK} className="block h-48 w-full rounded-xl sm:h-56 xl:h-64" />
          </div>
        </div>
      </section>

      <p className="typo-body-02-regular mx-auto mt-8 max-w-prose text-center text-fg-normal text-pretty">
        Backtest, not advice. Signals fill at the next open (zero look-ahead), fees and slippage are included, and the
        optimizer is in-sample.
      </p>
    </>
  )
}
