import { describe, expect, test } from "bun:test"
import type { AddressStats, Spot } from "@/lib/mempool"
import {
  allocation,
  btcFromSats,
  formatBtc,
  formatFiat,
  priceFor,
  satsToFiat,
  sumSources,
} from "./portfolio"

const spot: Spot = {
  time: 0,
  USD: 75_000,
  EUR: 68_000,
  GBP: 56_000,
  CAD: 107_000,
  CHF: 62_000,
  AUD: 110_000,
  JPY: 12_000_000,
}

function stats(address: string, confirmed: number, pending = 0): AddressStats {
  return {
    address,
    chain_stats: { tx_count: 2, funded_txo_sum: confirmed, spent_txo_sum: 0 },
    mempool_stats: { tx_count: 1, funded_txo_sum: pending, spent_txo_sum: 0 },
  }
}

describe("sumSources", () => {
  test("sums confirmed and pending across sources, keeping per-source rows", () => {
    const totals = sumSources([
      { descriptor: "a", stats: stats("a", 100_000_000, 5_000_000) },
      { descriptor: "b", stats: stats("b", 50_000_000) },
      { descriptor: "c" }, // unresolved / no data yet
    ])
    expect(totals.confirmedSats).toBe(150_000_000)
    expect(totals.pendingSats).toBe(5_000_000)
    expect(totals.bySource).toHaveLength(3)
    expect(totals.bySource[2]).toEqual({ descriptor: "c", label: undefined, confirmedSats: 0, pendingSats: 0 })
  })
})

describe("valuation", () => {
  test("1 BTC at 75k USD", () => {
    expect(btcFromSats(100_000_000)).toBe(1)
    expect(satsToFiat(100_000_000, priceFor(spot, "USD"))).toBe(75_000)
    expect(satsToFiat(50_000_000, priceFor(spot, "EUR"))).toBe(34_000)
  })
})

describe("allocation", () => {
  test("shares split the confirmed total with one decimal", () => {
    const totals = sumSources([
      { descriptor: "a", stats: stats("a", 75_000_000) },
      { descriptor: "b", stats: stats("b", 25_000_000) },
    ])
    expect(allocation(totals).map((row) => row.share)).toEqual([75, 25])
  })
  test("empty portfolio allocates nothing", () => {
    const totals = sumSources([{ descriptor: "a" }])
    expect(allocation(totals)[0].share).toBe(0)
  })
})

describe("formatters", () => {
  test("fiat uses the currency and cents", () => {
    expect(formatFiat(12345.678, "USD")).toBe("$12,345.68")
    expect(formatFiat(0, "EUR")).toBe("€0.00")
  })
  test("btc keeps 8 decimals", () => {
    expect(formatBtc(1_234_567)).toBe("0.01234567")
  })
})
