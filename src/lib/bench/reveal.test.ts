import { describe, expect, test } from "bun:test"
import { RUN_CHART_MS, RUN_RACE_MS, RUN_STEP, RUN_STEP_AT_MS, frameAtProgress, runStepDelay } from "./reveal"

describe("run scene schedule", () => {
  test("the race sets the pace of the verdict", () => {
    expect(RUN_STEP_AT_MS[RUN_STEP.verdict]).toBe(RUN_RACE_MS)
  })

  test("steps start in order and the last chart has time to draw", () => {
    for (let i = 1; i < RUN_STEP_AT_MS.length; i++) {
      expect(RUN_STEP_AT_MS[i]).toBeGreaterThan(RUN_STEP_AT_MS[i - 1])
    }
    expect(RUN_STEP_AT_MS[RUN_STEP.done]).toBeGreaterThanOrEqual(
      RUN_STEP_AT_MS[RUN_STEP.waterfall] + RUN_CHART_MS,
    )
  })

  test("delays chain to the settled step and stop there", () => {
    let total = 0
    for (let step = RUN_STEP.race; step < RUN_STEP.done; step++) {
      const delay = runStepDelay(step)
      expect(delay).toBeGreaterThan(0)
      total += delay
    }
    expect(total).toBe(RUN_STEP_AT_MS[RUN_STEP.done])
    expect(runStepDelay(RUN_STEP.done)).toBe(0)
    expect(runStepDelay(99)).toBe(0)
  })
})

describe("frameAtProgress", () => {
  test("maps the tween ends to the first and last frame", () => {
    expect(frameAtProgress(0, 729)).toBe(0)
    expect(frameAtProgress(1, 729)).toBe(729)
  })

  test("clamps out-of-range progress instead of inventing frames", () => {
    expect(frameAtProgress(-0.5, 729)).toBe(0)
    expect(frameAtProgress(1.5, 729)).toBe(729)
    expect(frameAtProgress(0, 0)).toBe(0)
  })

  test("rounds midway to the nearest frame", () => {
    expect(frameAtProgress(0.5, 729)).toBe(365)
    expect(frameAtProgress(0.25, 10)).toBe(3)
  })
})
