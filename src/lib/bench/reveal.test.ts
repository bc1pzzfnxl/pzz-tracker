import { describe, expect, test } from "bun:test"
import {
  DUEL_MS,
  DUEL_RACE_MS,
  DUEL_SETTLE_MS,
  RUN_CHART_MS,
  RUN_STEP,
  RUN_STEP_AT_MS,
  easeInOutCubic,
  easeOutCubic,
  phaseAt,
  runStepDelay,
  valueAt,
} from "./reveal"

describe("run scene schedule", () => {
  test("the duel runs long enough to read, then settles before the hand-off", () => {
    expect(DUEL_RACE_MS).toBeGreaterThanOrEqual(3000)
    expect(DUEL_SETTLE_MS).toBeGreaterThanOrEqual(300)
    expect(DUEL_MS).toBe(DUEL_RACE_MS + DUEL_SETTLE_MS)
  })

  test("the verdict lands with the hand-off and the cascade ends after the last chart", () => {
    expect(RUN_STEP_AT_MS[RUN_STEP.verdict]).toBe(0)
    for (let i = RUN_STEP.table; i <= RUN_STEP.done; i++) {
      expect(RUN_STEP_AT_MS[i]).toBeGreaterThan(RUN_STEP_AT_MS[i - 1])
    }
    expect(RUN_STEP_AT_MS[RUN_STEP.done]).toBeGreaterThanOrEqual(
      RUN_STEP_AT_MS[RUN_STEP.waterfall] + RUN_CHART_MS,
    )
  })

  test("delays chain to the settled step and stop there", () => {
    let total = 0
    for (let step = RUN_STEP.verdict; step < RUN_STEP.done; step++) {
      const delay = runStepDelay(step)
      expect(delay).toBeGreaterThan(0)
      total += delay
    }
    expect(total).toBe(RUN_STEP_AT_MS[RUN_STEP.done])
    expect(runStepDelay(RUN_STEP.done)).toBe(0)
    expect(runStepDelay(99)).toBe(0)
  })
})

describe("duel easing and sampling", () => {
  test("easing curves pin both ends and the cubic midpoint", () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.5)).toBe(0.5)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeInOutCubic(-1)).toBe(0)
    expect(easeInOutCubic(2)).toBe(1)
  })

  test("phaseAt clamps outside its window", () => {
    expect(phaseAt(1800, 0, 3600)).toBe(0.5)
    expect(phaseAt(-10, 0, 3600)).toBe(0)
    expect(phaseAt(4000, 0, 3600)).toBe(1)
  })

  test("valueAt interpolates between points and clamps at the ends", () => {
    const series = [0, 10, 30]
    expect(valueAt(series, 0)).toBe(0)
    expect(valueAt(series, 0.5)).toBe(5)
    expect(valueAt(series, 1.25)).toBe(15)
    expect(valueAt(series, 2)).toBe(30)
    expect(valueAt(series, -3)).toBe(0)
    expect(valueAt(series, 9)).toBe(30)
    expect(valueAt([7, 7, 7], 1.4)).toBe(7)
  })
})
