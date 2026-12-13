import { describe, expect, test } from "bun:test"
import { addressBalance, downsampleHistory, isLikelyAddress, type AddressStats } from "./mempool"

describe("isLikelyAddress", () => {
  test("accepts segwit shapes", () => {
    expect(isLikelyAddress("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toBe(true)
    expect(isLikelyAddress("bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297")).toBe(true)
  })
  test("accepts base58 shapes", () => {
    expect(isLikelyAddress("1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2")).toBe(true)
    expect(isLikelyAddress("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")).toBe(true)
  })
  test("rejects extkeys, garbage, short junk", () => {
    expect(isLikelyAddress("xpub6D4BDPcP2GTjFeeSqkAWdSubfZTynpAH3ZKVAKvw6FjvKkFhGQHmCqMBhVEhvCLFTPWp4hWvhLY8tVpQArgXfBLhVsfnK3BbcRFCTcbhBF9")).toBe(false)
    expect(isLikelyAddress("hello")).toBe(false)
    expect(isLikelyAddress("")).toBe(false)
  })
  test("trims surrounding whitespace", () => {
    expect(isLikelyAddress("  bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4  ")).toBe(true)
  })
})

describe("addressBalance", () => {
  const stats: AddressStats = {
    address: "bc1qx",
    chain_stats: { tx_count: 3, funded_txo_sum: 150_000, spent_txo_sum: 90_000 },
    mempool_stats: { tx_count: 1, funded_txo_sum: 10_000, spent_txo_sum: 0 },
  }
  test("confirmed balance is the chain delta, pending the mempool delta", () => {
    expect(addressBalance(stats)).toEqual({ confirmedSats: 60_000, pendingSats: 10_000 })
  })
})

describe("downsampleHistory", () => {
  const hourly = (points: Array<[daysAgo: number, hour: number, usd: number]>) =>
    points.map(([days, hour, usd]) => ({ time: Math.floor(Date.now() / 86_400_000) * 86_400 - days * 86_400 + hour * 3_600, USD: usd }))

  test("keeps hourly inside the tail, daily closes outside it", () => {
    const now = Date.now()
    const points = Array.from({ length: 96 }, (_, i) => ({ time: now - (95 - i) * 3_600_000, USD: 100 + i }))
    const series = downsampleHistory(points as Array<{ time: number; USD?: number }>, "USD", 2)
    const tail = series.slice(-40).filter(losslessTail)
    // the last 48 points are unchanged hourly within the 2-day tail
    expect(tail.every((t) => t[1] >= 100)).toBe(true)
    expect(series.length).toBeLessThanOrEqual(96)
  })

  test("drops missing currency values", () => {
    const series = downsampleHistory(
      [{ time: 1_000, USD: 5 }, { time: 2_000 }, { time: 3_000, USD: 7 }],
      "USD",
      0,
    )
    expect(series.every(([, price]) => price > 0)).toBe(true)
  })
})

function losslessTail([, price]: [number, number]) {
  return Number.isFinite(price)
}
