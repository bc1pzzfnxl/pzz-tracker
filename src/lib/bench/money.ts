// Every app run uses the same weekly contribution schedule on both sides.

import type { BaselineType } from "./engine"

export interface MoneyPlan {
  initialCapital: number
  weeklyDCA: number
  baseline: BaselineType
}

export function moneyPlan(weekly: number): MoneyPlan {
  return { initialCapital: 0, weeklyDCA: weekly, baseline: "PURE_DCA" }
}
