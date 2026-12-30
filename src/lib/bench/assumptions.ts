// Execution-cost assumptions fixed by the bench UI. The visible Fee slider only
// sets the platform fee rate; slippage is a constant applied to every fill.

/** Simulated slippage per execution, as a decimal rate (5 bps). */
export const SLIPPAGE_RATE = 0.0005

/** The same rate in basis points, for the copy shown next to results. */
export const SLIPPAGE_BPS = 5
