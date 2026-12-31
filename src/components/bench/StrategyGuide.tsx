"use client"

import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs"

import { ChartSegmentedControl } from "@/components/ui/chart-segmented-control"
import type { ParamValues, StrategyProfile } from "@/lib/bench/strategies"

/** The chosen profile's trading rule and its phases. Phases switch as a real
 *  tablist (UI SDK Tabs: arrow keys, Home/End, selected and panel ARIA come
 *  from the primitive); the panel is keyed by profile at the call site so a
 *  new profile opens on Enter. A phase can own a boolean choice inline, so the
 *  Exit decision and its consequence read together. */
export function StrategyGuide({
  rule,
  how,
  params,
  onParam,
}: Pick<StrategyProfile, "rule" | "how"> & {
  params: ParamValues
  onParam: (name: string, value: ParamValues[string]) => void
}) {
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
        {how.map((row) => {
          const control = row.control
          const current = control ? params[control.param] === true : false
          const selected = control ? (control.options.find((option) => option.value === current) ?? control.options[0]) : null
          return (
            <TabsPanel
              key={row.label}
              value={row.label}
              className="strategy-guide-panel mt-3 rounded-xl border border-border-soft bg-surface-white px-4 py-3"
            >
              <p className="max-w-prose typo-body-02-regular text-fg-normal text-pretty">{row.text}</p>
              {control && selected ? (
                <>
                  <div className="mt-3">
                    <ChartSegmentedControl
                      size="text"
                      variant="rounded"
                      duration={200}
                      aria-label={control.label}
                      items={control.options.map((option) => ({
                        value: option.value ? "on" : "off",
                        label: option.label,
                      }))}
                      value={current ? "on" : "off"}
                      onValueChange={(value) => onParam(control.param, value === "on")}
                    />
                  </div>
                  <p className="mt-2.5 max-w-prose typo-body-02-regular text-fg-normal text-pretty">{selected.text}</p>
                </>
              ) : null}
            </TabsPanel>
          )
        })}
      </Tabs>
    </section>
  )
}
