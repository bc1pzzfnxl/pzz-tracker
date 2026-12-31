import { describe, expect, test } from "bun:test"
import { moneyPlan } from "./money"

describe("money plan", () => {
  test("uses weekly contributions only", () => {
    expect(moneyPlan(50)).toEqual({
      initialCapital: 0,
      weeklyDCA: 50,
      baseline: "PURE_DCA",
    })
  })
})
