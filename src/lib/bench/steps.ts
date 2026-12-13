/** The four questions the benchmark asks, in the order it asks them: what
 *  strategy, how it trades, with what money, and what came out. */
export type BenchStep = "strategy" | "trades" | "money" | "results"

export const STEPS: ReadonlyArray<{ id: BenchStep; label: string }> = [
  { id: "strategy", label: "Strategy" },
  { id: "trades", label: "Trades" },
  { id: "money", label: "Money" },
  { id: "results", label: "Results" },
]

export function stepIndex(id: BenchStep): number {
  const i = STEPS.findIndex((s) => s.id === id)
  return i < 0 ? 0 : i
}

/**
 * +1 when the step moves forward (the new panel enters from the right and the
 * old one leaves to the left), -1 when it moves back. The panel's slide has to
 * agree with the stepper, or the motion contradicts the click.
 */
export function stepDirection(from: BenchStep, to: BenchStep): 1 | -1 {
  return stepIndex(to) >= stepIndex(from) ? 1 : -1
}
