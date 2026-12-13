import { describe, expect, test } from "bun:test"
import type { AddressStats } from "@/lib/mempool"
import { runGapScan, type StatsFetcher } from "./gap-scan"
import { standardsForKey } from "./hd"
import { deriveAddress } from "./hd"

const BIP84_XPUB = "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V"

function stats(address: string, txCount: number): AddressStats {
  return {
    address,
    chain_stats: { tx_count: txCount, funded_txo_sum: txCount * 10_000, spent_txo_sum: 0 },
    mempool_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 },
  }
}

function fetcherFor(used: (address: string) => boolean): { fetch: StatsFetcher; calls: string[] } {
  const calls: string[] = []
  const fetch: StatsFetcher = async (addresses) => {
    calls.push(...addresses)
    return Object.fromEntries(addresses.map((a) => [a, stats(a, used(a) ? 1 : 0)]))
  }
  return { fetch, calls }
}

describe("runGapScan", () => {
  test("keeps used addresses, stops after the gap, returns the next receive", async () => {
    const standard = "p2wpkh"
    const usedAt = new Set([0, 5])
    const target = new Set(
      [...usedAt].map((index) => deriveAddress(BIP84_XPUB, standard, 0, index)),
    )
    const { fetch } = fetcherFor((a) => target.has(a))

    const result = await runGapScan(BIP84_XPUB, "xpub", fetch, { gapLimit: 5, maxAddresses: 40 })
    expect(result?.standard).toBe(standard)
    expect(result?.activeAddresses.map((a) => a.index)).toEqual([0, 5])
    expect(result?.nextReceiveAddress).toBe(deriveAddress(BIP84_XPUB, standard, 0, 6))
    expect(result?.scannedStandards).toEqual(["p2wpkh"])
  })

  test("falls through to p2pkh when BIP-84 shows no history", async () => {
    const target = deriveAddress(BIP84_XPUB, "p2pkh", 0, 0)
    const { fetch } = fetcherFor((a) => a === target)

    const result = await runGapScan(BIP84_XPUB, "xpub", fetch, { gapLimit: 5, maxAddresses: 40 })
    expect(result?.standard).toBe("p2pkh")
    expect(result?.activeAddresses[0].address).toBe(target)
    expect(result?.scannedStandards).toEqual(["p2wpkh", "p2pkh"])
  })

  test("scans the change chain once the receive chain is active", async () => {
    const receive = deriveAddress(BIP84_XPUB, "p2wpkh", 0, 0)
    const change = deriveAddress(BIP84_XPUB, "p2wpkh", 1, 2)
    const { fetch } = fetcherFor((a) => a === receive || a === change)

    const result = await runGapScan(BIP84_XPUB, "xpub", fetch, { gapLimit: 5, maxAddresses: 40 })
    expect(result?.activeAddresses).toEqual([
      { address: receive, chain: 0, index: 0 },
      { address: change, chain: 1, index: 2 },
    ])
  })

  test("an empty wallet returns no active addresses after every probe", async () => {
    const { fetch } = fetcherFor(() => false)
    const result = await runGapScan(BIP84_XPUB, "xpub", fetch, { gapLimit: 3, maxAddresses: 12 })
    expect(result?.activeAddresses).toEqual([])
    expect(result?.scannedStandards).toEqual(standardsForKey("xpub"))
  })

  test("zpub probes BIP-84 only", async () => {
    const { fetch } = fetcherFor(() => false)
    const result = await runGapScan(BIP84_XPUB, "zpub", fetch, { gapLimit: 3, maxAddresses: 12 })
    expect(result?.scannedStandards).toEqual(["p2wpkh"])
  })

  test("a descriptor's standard is the only one probed", async () => {
    const target = deriveAddress(BIP84_XPUB, "p2tr", 0, 0)
    const { fetch } = fetcherFor((a) => a === target)
    const result = await runGapScan(BIP84_XPUB, "xpub", fetch, { gapLimit: 5, maxAddresses: 40, standard: "p2tr" })
    expect(result?.scannedStandards).toEqual(["p2tr"])
    expect(result?.standard).toBe("p2tr")
    expect(result?.activeAddresses[0].address).toBe(target)
  })
})
