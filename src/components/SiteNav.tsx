"use client"

import { SHELL_LABELS } from "@/lib/copy"
import { ChartSegmentedControl } from "./ui/chart-segmented-control"

/**
 * The global Wallet | Benchmark switch. Controlled by the shell: selecting
 * the other page switches the tab in place (no reload), the thumb slides to
 * it. Keyboard arrows move between options (Radix ToggleGroup).
 */
export function SiteNav({ active, onNavigate }: { active: "wallet" | "bench"; onNavigate: (page: "wallet" | "bench") => void }) {
  return (
    <ChartSegmentedControl
      variant="rounded"
      size="fit"
      duration={200}
      aria-label="Main sections"
      items={[
        { value: "wallet", label: SHELL_LABELS.wallet },
        { value: "bench", label: SHELL_LABELS.benchmark },
      ]}
      value={active}
      onValueChange={(next) => {
        if (next === "bench" || next === "wallet") onNavigate(next)
      }}
    />
  )
}
