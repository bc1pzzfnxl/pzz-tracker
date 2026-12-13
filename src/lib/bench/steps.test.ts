import { describe, expect, test } from "bun:test"
import { STEPS, stepDirection, stepIndex } from "./steps"

describe("bench steps", () => {
  test("asks strategy, trades, money, then results", () => {
    expect(STEPS.map((s) => s.id)).toEqual(["strategy", "trades", "money", "results"])
  })

  test("labels the four steps distinctly, so the stepper never repeats a name", () => {
    const labels = STEPS.map((s) => s.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels.every((l) => l.trim().length > 0)).toBe(true)
  })

  test("numbers the steps in order", () => {
    expect(stepIndex("strategy")).toBe(0)
    expect(stepIndex("results")).toBe(3)
  })

  test("reads forward as +1 and back as -1", () => {
    expect(stepDirection("strategy", "trades")).toBe(1)
    expect(stepDirection("strategy", "results")).toBe(1)
    expect(stepDirection("results", "money")).toBe(-1)
    expect(stepDirection("money", "strategy")).toBe(-1)
  })

  test("treats the same step as forward, which no click ever asks for", () => {
    expect(stepDirection("money", "money")).toBe(1)
  })
})
