import { describe, expect, test } from "bun:test"
import {
  formatCompactCurrency,
  formatCurrency,
  formatCurrencyParts,
  formatDate,
  formatDay,
  formatNumber,
  formatPercent,
  formatSats,
  formatSignedPercent,
  formatTime,
  wholePercents,
} from "./chart-format"

describe("money formatters", () => {
  test("currency follows one options-driven rule", () => {
    expect(formatCurrency(320418.16)).toBe("$320,418.16")
    expect(formatCurrency(-120.62)).toBe("-$120.62")
    expect(formatCurrency(4250, { signDisplay: "always", maximumFractionDigits: 2 })).toBe("+$4,250.00")
    expect(formatCurrency(12345.678, { currency: "EUR", maximumFractionDigits: 2 })).toBe("€12,345.68")
  })

  test("compact and parts wrappers share the same currency engine", () => {
    expect(formatCompactCurrency(25000)).toBe("$25K")
    expect(formatCompactCurrency(12500)).toBe("$12.5K")
    expect(formatCurrencyParts(320418.16)).toEqual({ symbol: "$", number: "320,418.16", symbolFirst: true })
  })
})

describe("percent and number formatters", () => {
  test("percent keeps sign display and fixed-digit rules", () => {
    expect(formatPercent(-1.16)).toBe("-1.16%")
    expect(formatPercent(13.7, { maximumFractionDigits: 2 })).toBe("13.7%")
    expect(formatPercent(13.7, { minimumFractionDigits: 2, maximumFractionDigits: 2 })).toBe("13.70%")
  })

  test("signed percent never prints a signed zero", () => {
    expect(formatSignedPercent(0)).toBe("0.00%")
    expect(formatSignedPercent(0.004)).toBe("0.00%")
    expect(formatSignedPercent(-0.004)).toBe("0.00%")
    expect(formatSignedPercent(0.04, 1)).toBe("0.0%")
    expect(formatSignedPercent(-0.04, 1)).toBe("0.0%")
    expect(formatSignedPercent(1.234)).toBe("+1.23%")
    expect(formatSignedPercent(-1.234)).toBe("-1.23%")
    expect(formatSignedPercent(NaN)).toBe("—")
  })

  test("plain and compact numbers round and group once", () => {
    expect(formatNumber(1234)).toBe("1,234")
    expect(formatNumber(18_800_000, { notation: "compact" })).toBe("18.8M")
    expect(formatNumber(1.2345, { maximumFractionDigits: 2 })).toBe("1.23")
  })

  test("whole percents still add up to 100", () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33])
    expect(wholePercents([0, 0])).toEqual([0, 0])
  })
})

describe("sats formatter", () => {
  test("one suffixed rule for zero, sub-sat, grouped amounts and unavailable values", () => {
    expect(formatSats(0)).toBe("0 sats")
    expect(formatSats(-0.4)).toBe("0 sats")
    expect(formatSats(0.4)).toBe("<1 sat")
    expect(formatSats(1234567)).toBe("1,234,567 sats")
    expect(formatSats(NaN)).toBe("—")
  })
})

describe("UTC date and time contract", () => {
  const nearMidnight = Date.UTC(2026, 11, 17, 23, 30)
  const justAfterMidnight = Date.UTC(2026, 11, 18, 0, 1)
  const newYearUtc = Date.UTC(2026, 0, 1, 0, 30)

  test("calendar dates never shift with the runtime timezone", () => {
    expect(formatDate(nearMidnight, { month: "short", day: "numeric", year: "numeric" })).toBe("Dec 17, 2026")
    expect(formatDate(justAfterMidnight, { month: "short", day: "numeric", year: "numeric" })).toBe("Dec 18, 2026")
    expect(formatDate(newYearUtc, { month: "short", day: "numeric", year: "numeric" })).toBe("Jan 1, 2026")
    expect(formatDate(new Date(nearMidnight), { weekday: "short", month: "short", day: "numeric" })).toBe("Thu, Dec 17")
    expect(formatDate("2026-12-17", { month: "short", year: "2-digit" })).toBe("Dec 26")
    expect(formatDay("2025-04-17", { month: "short" })).toBe("Apr")
    expect(formatDay("not a date", { month: "short" })).toBe("not a date")
  })

  test("times are read in UTC and print as 24-hour labels", () => {
    expect(formatTime(nearMidnight, { hour: "2-digit", minute: "2-digit", hour12: false })).toBe("23:30")
    expect(formatTime(Date.UTC(2026, 11, 17, 20, 30), { hour: "2-digit", minute: "2-digit", hour12: false })).toBe("20:30")
    expect(formatTime(Date.UTC(2026, 11, 17, 0, 5), { hour: "2-digit", minute: "2-digit", hour12: false })).toBe("00:05")
    expect(formatTime(nearMidnight, { month: "short", day: "numeric" })).toBe("Dec 17")
    expect(formatTime(justAfterMidnight, { month: "short", day: "numeric" })).toBe("Dec 18")
  })
})
