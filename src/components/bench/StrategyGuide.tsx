"use client"

import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs"

import type { StrategyProfile } from "@/lib/bench/strategies"

/** The chosen profile's trading rule and its Enter / Exit / Cash phases.
 *  Phases switch as a real tablist (UI SDK Tabs: arrow keys, Home/End, selected
 *  and panel ARIA come from the primitive); the panel is keyed by profile at
 *  the call site so a new profile opens on Enter. */
export function StrategyGuide({ rule, how }: Pick<StrategyProfile, "rule" | "how">) {
  return (
    <section aria-labelledby="profile-guide-title" className="mt-4 rounded-2xl border border-border-soft bg-surface-soft px-4 py-4 sm:px-5">
      <h2 id="profile-guide-title" className="typo-label-02-semibold text-accent-strong">
        How this profile works
      </h2>
      <p className="mt-1.5 max-w-prose typo-body-02-regular text-fg-normal text-pretty">{rule}</p>
      <Tabs className="mt-4" defaultValue={how[0]?.label}>
        <TabsList aria-label="Strategy phases" className="relative flex items-center gap-1 rounded-full bg-surface-base p-px">
          <TabsIndicator aria-hidden="true" className="strategy-guide-indicator" />
          {how.map((row) => (
            <TabsTab
              key={row.label}
              value={row.label}
              className="relative z-10 min-w-0 flex-1 rounded-full px-3 py-2 typo-label-02-semibold text-fg-normal outline-none transition-colors duration-150 ease-out data-selected:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
            >
              {row.label}
            </TabsTab>
          ))}
        </TabsList>
        {how.map((row) => (
          <TabsPanel
            key={row.label}
            value={row.label}
            className="strategy-guide-panel mt-3 rounded-xl border border-border-soft bg-surface-white px-4 py-3"
          >
            <p className="max-w-prose typo-body-02-regular text-fg-normal text-pretty">{row.text}</p>
          </TabsPanel>
        ))}
      </Tabs>
    </section>
  )
}
