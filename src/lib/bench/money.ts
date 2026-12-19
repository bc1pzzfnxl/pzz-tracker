// One question instead of two sliders: how does the money get in? Both plans
// are compared against the DCA baseline on the same contribution schedule.

import type { BaselineType } from "./engine"

export type ContributionMode = "weekly" | "both"

export interface MoneyPlan {
  mode: ContributionMode
  initialCapital: number
  weeklyDCA: number
  baseline: BaselineType
}

/** $10,000 now plus $10/week is a lump sum with noise: warn when the weekly
 *  stream stays under a tenth of the lump, which is where it stops moving the
 *  needle (2 years at $10 is 10% of $1,000 — already borderline). */
export const NOISE_SHARE = 0.1

export function moneyPlan(mode: ContributionMode, capital: number, weekly: number): MoneyPlan {
  if (mode === "both") {
    return { mode, initialCapital: capital, weeklyDCA: weekly, baseline: "PURE_DCA" }
  }
  return { mode: "weekly", initialCapital: 0, weeklyDCA: weekly, baseline: "PURE_DCA" }
}

/** Weekly top-ups are noise next to the lump: returns the share of the total
 *  they represent (0..1), or null when there is nothing to compare. */
export function weeklyShare(initialCapital: number, weeklyTotal: number): number | null {
  const total = initialCapital + weeklyTotal
  if (initialCapital <= 0 || total <= 0) return null
  return weeklyTotal / total
}

export function isNoisyPlan(initialCapital: number, weeklyTotal: number): boolean {
  // No weekly stream at all is not "noise", it is a deliberate lump sum.
  if (weeklyTotal <= 0) return false
  const share = weeklyShare(initialCapital, weeklyTotal)
  return share !== null && share < NOISE_SHARE
}
