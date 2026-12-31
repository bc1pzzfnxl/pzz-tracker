import { describe, expect, test } from "bun:test"
import { formatBtc, formatCompactSats, formatMdd, formatSats, formatSignedPct, formatSignedUsd, formatUsd } from "./format"

describe("formatSignedPct", () => {
  test("never prints a signed zero", () => {
    expect(formatSignedPct(0)).toBe("0.00%")
    expect(formatSignedPct(0.004)).toBe("0.00%")
    expect(formatSignedPct(-0.004)).toBe("0.00%")
    expect(formatSignedPct(-1e-9)).toBe("0.00%")
    expect(formatSignedPct(0.04, 1)).toBe("0.0%")
    expect(formatSignedPct(-0.04, 1)).toBe("0.0%")
  })
  test("keeps the sign and the magnitude", () => {
    expect(formatSignedPct(1.234)).toBe("+1.23%")
    expect(formatSignedPct(-1.234)).toBe("-1.23%")
    expect(formatSignedPct(-100)).toBe("-100.00%")
    expect(formatSignedPct(0.4, 1)).toBe("+0.4%")
    expect(formatSignedPct(-0.4, 1)).toBe("-0.4%")
  })
  test("non-finite is unavailable, not zero", () => {
    expect(formatSignedPct(NaN)).toBe("—")
    expect(formatSignedPct(Infinity)).toBe("—")
  })
})

describe("formatUsd", () => {
  test("shows cents under $100 so fees are never $0", () => {
    expect(formatUsd(0.25)).toBe("$0.25")
    expect(formatUsd(0.025)).toBe("$0.03")
    expect(formatUsd(0)).toBe("$0")
    expect(formatUsd(15791)).toBe("$15,791")
    expect(formatUsd(NaN)).toBe("—")
  })
})

describe("formatSignedUsd", () => {
  test("keeps one sign, never a double minus", () => {
    expect(formatSignedUsd(1240)).toBe("+$1,240")
    expect(formatSignedUsd(-1240)).toBe("-$1,240")
    expect(formatSignedUsd(-5)).toBe("-$5.00")
  })
  test("a gap of zero is not a gain", () => {
    expect(formatSignedUsd(0)).toBe("$0")
    expect(formatSignedUsd(-0.001)).toBe("$0")
    expect(formatSignedUsd(NaN)).toBe("—")
  })
})

describe("formatBtc", () => {
  test("keeps sat precision and trims trailing zeros", () => {
    expect(formatBtc(0.015)).toBe("0.015 BTC")
    expect(formatBtc(0.00012345)).toBe("0.00012345 BTC")
    expect(formatBtc(NaN)).toBe("—")
  })
})

describe("formatCompactSats", () => {
  test("shrinks a full figure to an axis tick", () => {
    expect(formatCompactSats(25_729_803)).toBe("25.7M")
    expect(formatCompactSats(1_500)).toBe("1.5K")
    expect(formatCompactSats(999)).toBe("999")
  })
  test("zero is zero, not a rounded nothing", () => {
    expect(formatCompactSats(0)).toBe("0")
    expect(formatCompactSats(NaN)).toBe("—")
  })
})

describe("formatSats / formatMdd", () => {
  test("sub-sat holdings are not zero", () => {
    expect(formatSats(0.4)).toBe("<1 sat")
    expect(formatSats(0)).toBe("0 sats")
    expect(formatSats(-0.4)).toBe("0 sats")
    expect(formatSats(1234567)).toBe("1,234,567 sats")
  })
  test("float-noise drawdowns read as 0.0%", () => {
    expect(formatMdd(-1.1e-16)).toBe("0.0%")
    expect(formatMdd(-0.413)).toBe("-41.3%")
    expect(formatMdd(NaN)).toBe("—")
  })
})
