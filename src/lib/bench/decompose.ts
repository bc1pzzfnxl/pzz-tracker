// Where the strategy's final equity comes from. Three named parts and a total,
// so the reader can see how much of the result is their own money, how much the
// market added, and what trading cost. Fees are already deducted from the
// engine's cash, so they are added back to isolate the market part.

import type { BenchResult } from "./engine"

export interface OutcomeSplit {
  /** Capital contributed over the window: the starting capital plus every DCA injection. */
  paidIn: number
  /** Gross result: what the portfolio is worth beyond what was paid in, before fees. */
  market: number
  /** Fees paid, positive. The waterfall subtracts them. */
  fees: number
  /** The strategy's final equity: `paidIn + market - fees`, by construction. */
  final: number
}

export function splitOutcome(result: BenchResult): OutcomeSplit | null {
  const { invested, strategyFees, finalStrat } = result.stats
  if (!Number.isFinite(invested) || !Number.isFinite(strategyFees) || !Number.isFinite(finalStrat)) return null
  // The market part is the residual: the three bars then reconcile to the cent
  // whatever the engine changes upstream.
  return { paidIn: invested, market: finalStrat - invested + strategyFees, fees: strategyFees, final: finalStrat }
}
