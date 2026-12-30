"use client"

// The workbench's loading skeleton shape: a neutral, unlabelled mirror of the
// loaded page (Dual MA Crossover, weekly plan) using the same layout classes
// and structural copy, with every data-dependent value replaced by a block.
// Skullet measures these boxes while the candle feed loads and draws animated
// bars in their place, so the skeleton reserves the loaded height at every
// breakpoint without showing any figure that could be mistaken for a result.

import { Database, TriangleAlert, Wallet } from "lucide-react"
import { STRATEGIES, describeStrategy } from "@/lib/bench/strategies"

/** skullet draws an element carrying this attribute as one solid block. */
const BLOCK = { "skullet-block": "" } as const

const desc = describeStrategy("MA_CROSS")
const cards = STRATEGIES.map((strategy) => describeStrategy(strategy.id))

export function BenchSample() {
  return (
    <>
      <section className="mt-4 rounded-3xl bg-surface-white p-4 sm:p-5" aria-hidden>
        <header>
          <span className="typo-label-01-semibold block uppercase tracking-[0.08em] text-accent-strong">Profiles</span>
          <span className="mt-1 block max-w-prose typo-body-02-regular text-fg-normal text-pretty">
            Select a profile to compare against the baseline. Every figure below reflects this choice. The pill is each
            profile's sats alpha against the baseline, or its equity alpha in dollars when the run ends in cash.
          </span>
        </header>
        <div className="mt-2 max-w-prose">
          <div className="relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-2xl border border-border-soft bg-surface-soft px-4 py-3 typo-body-02-regular has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:translate-y-0.5">
            <TriangleAlert aria-hidden size={16} strokeWidth={2} />
            <div className="col-start-2 grid justify-items-start gap-1 typo-body-02-regular">
              <span className="leading-relaxed">
                Historical in-sample results. The best setting is selected on this same period, so it can be overfit and
                is not a prediction.
              </span>
            </div>
          </div>
        </div>
        <div className="relative mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((card) => (
            <div key={card.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-transparent p-3">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
                  <span className="min-w-0 truncate typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
                    {card.profile.tag}
                  </span>
                </span>
                <span {...BLOCK} className="block h-5 w-16 shrink-0 rounded-full" />
              </div>
              <span className="min-w-0">
                <span className="typo-label-02-semibold block text-balance leading-snug text-fg-loud">{card.name}</span>
                <span {...BLOCK} className="mt-0.5 block h-[16.5px] w-24 rounded-full" />
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-4 min-w-0 rounded-3xl bg-surface-white p-5 sm:p-6 lg:p-8" aria-hidden>
        <header className="mb-6">
          <span className="typo-label-01-semibold block uppercase tracking-[0.08em] text-accent-strong">Set up</span>
          <span className="typo-heading-01-semibold mt-1 block text-balance leading-tight text-fg-loud">{desc.name}</span>
          <span className="mt-2 block max-w-prose typo-body-02-regular text-fg-normal text-pretty">
            Set what this profile trades with. Both sides receive the same money; only the timing differs.
          </span>
          <div className="mt-4 rounded-2xl border border-border-soft bg-surface-soft px-4 py-4 sm:px-5">
            <span className="typo-label-02-semibold block text-accent-strong">How this profile works</span>
            <span className="mt-1.5 block max-w-prose typo-body-02-regular text-fg-normal text-pretty">
              {desc.profile.rule}
            </span>
            <div className="mt-4">
              <div className="relative flex items-center gap-1 rounded-full bg-surface-base p-px">
                {desc.profile.how.map((row) => (
                  <span
                    key={row.label}
                    className="relative z-10 min-w-0 flex-1 rounded-full px-3 py-2 typo-label-02-semibold text-fg-normal"
                  >
                    {row.label}
                  </span>
                ))}
              </div>
              <div className="mt-3 rounded-xl border border-border-soft bg-surface-white px-4 py-3">
                <span className="block max-w-prose typo-body-02-regular text-fg-normal text-pretty">
                  {desc.profile.how[0]?.text}
                </span>
              </div>
            </div>
          </div>
        </header>

        <div>
          <div className="grid gap-x-6 gap-y-4 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
            {["Weekly buy", "Fee"].map((label) => (
              <div key={label}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="typo-label-02-medium text-fg-normal">{label}</span>
                    <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
                  </span>
                  <span {...BLOCK} className="block h-3.5 w-14 rounded-full" />
                </div>
                <span {...BLOCK} className="mt-2 block h-7 w-full rounded-full" />
              </div>
            ))}
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="typo-label-02-medium text-fg-normal">Date range</span>
                <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
              </div>
              <div className="mt-2 grid min-w-0 grid-cols-2 gap-2">
                {["From", "To"].map((label) => (
                  <div key={label} className="flex min-w-0 flex-col gap-1">
                    <span className="block select-none typo-label-02-medium leading-snug text-fg-normal">{label}</span>
                    <span {...BLOCK} className="block h-9 w-full rounded-xl" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <span className="typo-label-02-regular mt-3 block text-fg-normal text-pretty">
            Slippage simulated: fixed 5 bps per buy and sell execution (not editable).
          </span>

          <div className="mt-4">
            <div className="flex items-center gap-1">
              <span className="typo-label-02-medium text-fg-normal">How the money goes in</span>
              <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
            </div>
            <span {...BLOCK} className="mt-2 block h-9 w-full rounded-full" />
          </div>

          <div className="typo-label-02-medium mt-4 flex items-start gap-2 rounded-2xl bg-accent-soft px-4 py-3 leading-relaxed text-accent-strong">
            <Wallet aria-hidden size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex h-[22.75px] items-center">
                <span {...BLOCK} className="block h-3.5 w-full rounded-full" />
              </span>
              <span className="hidden h-[22.75px] items-center max-[418px]:flex">
                <span {...BLOCK} className="block h-3.5 w-3/5 rounded-full" />
              </span>
            </span>
          </div>

          <div className="mt-4">
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="typo-label-02-regular flex min-w-0 items-start gap-1.5 text-fg-normal">
                <Database aria-hidden size={14} strokeWidth={2} className="mt-0.5 shrink-0" />
                <span className="flex min-w-0 flex-col">
                  {[
                    "flex w-[870px] max-w-full",
                    "hidden w-[840px] max-w-full max-[985px]:flex",
                    "hidden w-[780px] max-w-full max-[529px]:flex",
                    "hidden w-[700px] max-w-full max-[391px]:flex",
                    "hidden w-[620px] max-w-full max-[313px]:flex",
                  ].map((className, line) => (
                    <span key={line} className={`h-3.5 items-center ${className}`}>
                      <span {...BLOCK} className="block h-2.5 w-full rounded-full" />
                    </span>
                  ))}
                </span>
              </p>
              <span className="flex flex-wrap items-center gap-2">
                <span {...BLOCK} className="block h-7 w-[113px] rounded-full" />
                <span className="inline-flex items-center gap-2">
                  <span {...BLOCK} className="block h-5 w-9 rounded-full" />
                  <span className="typo-label-02-regular text-fg-normal">Auto-refresh</span>
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 border-t border-border-sub pt-5">
          <span className="typo-label-02-semibold block text-accent-strong">Profile parameters</span>
          <div className="mt-4">
            <div className="grid gap-x-6 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
              {desc.specs.map((spec) => {
                const numeric = spec.kind === "int" || spec.kind === "float"
                return (
                  <div key={spec.name}>
                    <div
                      className={
                        numeric
                          ? "flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5"
                          : "flex items-center gap-1"
                      }
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="typo-label-02-medium text-fg-normal">{spec.display}</span>
                        <span {...BLOCK} className="size-5 shrink-0 rounded-full" />
                      </span>
                      {numeric ? <span {...BLOCK} className="block h-3.5 w-12 rounded-full" /> : null}
                    </div>
                    {numeric ? (
                      <span {...BLOCK} className="mt-2 block h-7 w-full rounded-full" />
                    ) : (
                      <span {...BLOCK} className="mt-2 block h-9 w-full rounded-full" />
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="typo-label-02-medium text-fg-normal">Reset money</span>
          </div>
          <span {...BLOCK} className="block h-11 w-36 rounded-full" />
        </div>
      </section>

      <section className="mt-4 min-w-0 rounded-3xl bg-surface-white p-5 sm:p-6 lg:p-8" aria-hidden>
        <header className="mb-4">
          <span className="typo-label-01-semibold block uppercase tracking-[0.08em] text-accent-strong">
            Curves &amp; data
          </span>
          <span className="typo-heading-01-semibold mt-1 block text-balance leading-tight text-fg-loud">
            Rule lab &amp; results
          </span>
          <span className="mt-1 block max-w-prose typo-body-02-regular text-fg-normal text-pretty">
            Watch the selected strategy's rule curve respond live, then run the backtest for the full equity curves,
            metrics and parameter grid.
          </span>
        </header>

        <div className="min-w-0 rounded-2xl border border-border-soft bg-surface-white p-4">
          <ul className="mb-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 typo-label-01-regular text-fg-normal">
            <li className="flex items-center gap-1.5">
              <span className="h-0.5 w-3 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              Fast EMA
            </li>
            <li className="flex items-center gap-1.5">
              <span className="h-0.5 w-3 shrink-0 rounded-full bg-data" aria-hidden="true" />
              Slow EMA
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full bg-positive" aria-hidden="true" />
              Buy
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full bg-danger" aria-hidden="true" />
              Sell
            </li>
          </ul>
          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
                  Price · daily candles
                </span>
                <span className="typo-label-01-regular text-fg-normal">executions on open</span>
              </div>
              <span {...BLOCK} className="mt-1 block h-48 w-full rounded-xl sm:h-56 xl:h-64" />
            </div>
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">EMA 21 / 55</span>
                <span className="typo-label-01-regular text-fg-normal">thresholds &amp; strategy signals</span>
              </div>
              <span {...BLOCK} className="mt-1 block h-48 w-full rounded-xl sm:h-56 xl:h-64" />
            </div>
          </div>
          <div className="mt-3 flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border-soft pt-3">
            {[
              { label: "Fast EMA", blocks: ["w-[72.2px]"] },
              { label: "Executions", blocks: ["w-[18.3px]", "w-[82.3px]"] },
              { label: "Signals", blocks: ["w-[18.3px]"] },
              { label: "Equity alpha", blocks: ["w-[63.3px]"] },
            ].map((item) => (
              <span
                key={item.label}
                className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 typo-label-01-regular text-fg-normal"
              >
                <span>{item.label}</span>
                {item.blocks.map((width) => (
                  <span key={width} {...BLOCK} className={`block h-3.5 ${width} rounded-full`} />
                ))}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 typo-label-02-regular text-fg-normal">
          <span className="flex min-w-0 w-[398px] max-w-full flex-col">
            <span className="flex h-3.5 items-center">
              <span {...BLOCK} className="block h-2.5 w-full rounded-full" />
            </span>
            <span className="hidden h-3.5 items-center max-[462px]:flex">
              <span {...BLOCK} className="block h-2.5 w-3/5 rounded-full" />
            </span>
          </span>
          <span {...BLOCK} className="block size-5 shrink-0 rounded-full" />
        </div>

        <div className="mt-6 border-t border-border-sub pt-5">
          <div className="flex flex-col items-start gap-1 rounded-2xl border border-dashed border-border-sub bg-surface-soft px-4 py-4">
            <span className="typo-label-02-semibold block text-fg-loud">Backtest results</span>
            <span className="block max-w-prose typo-body-02-regular text-fg-normal text-pretty">
              Run the backtest above to fill the equity curves, metrics table, gap, waterfall and parameter grid here.
            </span>
          </div>
        </div>
      </section>

      <span className="mx-auto mt-8 block max-w-prose text-center typo-body-02-regular text-fg-normal text-pretty">
        Backtest, not advice. Signals fill at the next open (zero look-ahead), fees and slippage are included. Results
        are in-sample; ranking settings on the same period can overfit.
      </span>
    </>
  )
}
