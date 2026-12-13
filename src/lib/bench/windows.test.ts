import { describe, expect, test } from "bun:test"
import { defaultWindow, fitsWindow, minWindowYears, windowOptions, windowStartIndex } from "./windows"

describe("bench windows", () => {
  test("offers only the years the series can actually serve", () => {
    expect(windowOptions(1500)).toEqual([1, 2, 4])
    expect(windowOptions(730)).toEqual([1])
    expect(windowOptions(800)).toEqual([1, 2])
  })

  test("still offers one option on a stub series, so the UI can explain itself", () => {
    expect(windowOptions(40)).toEqual([1])
  })

  test("opens on two years when available, not on the widest window", () => {
    expect(defaultWindow(1500)).toBe(2)
    expect(defaultWindow(730)).toBe(1)
  })

  test("starts the window by counting back from the last candle", () => {
    expect(windowStartIndex(1500, 4)).toBe(40)
    expect(windowStartIndex(1500, 2)).toBe(770)
    expect(windowStartIndex(100, 4)).toBe(0)
  })

  test("knows when a warmup cannot fit the window", () => {
    // Warmup runs on pre-window candles, so what matters is the simulated days
    // left after max(window start, warmup): 200W on 1,500 candles simulates
    // 101 days in any window; on 2,920 it simulates the full window.
    expect(fitsWindow(1500, 2, 1399)).toBe(true)
    expect(fitsWindow(1500, 4, 1399)).toBe(true)
    expect(fitsWindow(2920, 1, 1399)).toBe(true)
    // Fewer than 30 simulated days after the warmup boundary: no fit.
    expect(fitsWindow(1400, 4, 1399)).toBe(false)
    // 21/55 MA needs 55.
    expect(fitsWindow(800, 2, 55)).toBe(true)
  })

  test("names the shortest window a card can run in", () => {
    expect(minWindowYears(1500, 1399)).toBe(1)
    expect(minWindowYears(1500, 55)).toBe(1)
  })

  test("has no answer when the series itself is too short", () => {
    expect(minWindowYears(400, 1399)).toBeNull()
  })
})
