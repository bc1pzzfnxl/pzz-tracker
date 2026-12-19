import { describe, expect, test } from "bun:test"
import type { Spot } from "@/lib/mempool"
import type { Utxo } from "@/lib/btc/pnl"
import type { ActiveAddress } from "@/lib/btc/gap-scan"
import type { VaultSource } from "@/lib/vault"
import {
  claimSourceAddresses,
  findOverlappingSource,
  prorateInvestedOverrides,
} from "./sources"

const spot: Spot = {
  time: 1_000,
  USD: 100_000,
  EUR: 80_000,
  GBP: 70_000,
  CAD: 130_000,
  CHF: 90_000,
  AUD: 150_000,
  JPY: 15_000_000,
}

function receipt(address: string, index: number): ActiveAddress {
  return { address, chain: 0, index }
}

function addressSource(id: string, address: string, extra: Partial<VaultSource> = {}): VaultSource {
  return {
    id,
    descriptor: address,
    kind: "address",
    label: id,
    enabled: true,
    addedAt: 1,
    ...extra,
  }
}

function xpubSource(
  id: string,
  descriptor: string,
  addresses: string[],
  extra: Partial<VaultSource> = {},
): VaultSource {
  return {
    id,
    descriptor,
    kind: "extkey",
    label: id,
    enabled: true,
    addedAt: 1,
    receipts: addresses.map((address, index) => receipt(address, index)),
    ...extra,
  }
}

function utxo(address: string, value: number, confirmed = true): Utxo {
  return {
    txid: `${address}-${value}`,
    vout: 0,
    value,
    status: { confirmed },
    address,
  }
}

describe("claimSourceAddresses", () => {
  test("distinct wallets both keep their addresses", () => {
    const sources = [
      addressSource("a", "addr-a"),
      xpubSource("b", "xpub-b", ["addr-b1", "addr-b2"]),
    ]
    const owners = claimSourceAddresses(sources)
    expect(owners.get("addr-a")).toBe("a")
    expect(owners.get("addr-b1")).toBe("b")
    expect(owners.get("addr-b2")).toBe("b")
    expect(owners.size).toBe(3)
  })

  test("first enabled source wins and paused sources are ignored", () => {
    const sources = [
      addressSource("paused", "addr-1", { enabled: false }),
      xpubSource("first", "xpub-1", ["addr-1", "addr-2"]),
      addressSource("second", "addr-1"),
      xpubSource("paused-xpub", "xpub-2", ["addr-3"], { enabled: false }),
    ]
    const owners = claimSourceAddresses(sources)
    expect(owners.get("addr-1")).toBe("first")
    expect(owners.get("addr-2")).toBe("first")
    expect(owners.has("addr-3")).toBe(false)
    expect(owners.size).toBe(2)
  })

  test("unique addresses only", () => {
    const sources = [
      xpubSource("dup", "xpub-dup", ["addr-1", "addr-1"]),
      xpubSource("other", "xpub-other", ["addr-1", "addr-2"]),
    ]
    const owners = claimSourceAddresses(sources)
    expect([...owners.keys()].sort()).toEqual(["addr-1", "addr-2"])
    expect(owners.get("addr-1")).toBe("dup")
    expect(owners.get("addr-2")).toBe("other")
  })
})

describe("findOverlappingSource", () => {
  test("ignores the same descriptor so re-adding upserts", () => {
    const sources = [xpubSource("a", "xpub-a", ["addr-1", "addr-2"])]
    expect(findOverlappingSource(sources, ["addr-2"], "xpub-a")).toBeNull()
    expect(findOverlappingSource(sources, ["addr-3"], "xpub-a")).toBeNull()
  })

  test("catches an address already inside an xpub's receipts", () => {
    const existing = xpubSource("a", "xpub-a", ["addr-1", "addr-2"])
    const sources = [existing]
    expect(findOverlappingSource(sources, ["addr-1"])).toBe(existing)
    expect(findOverlappingSource(sources, ["addr-9", "addr-2"])).toBe(existing)
    expect(findOverlappingSource(sources, ["addr-9"])).toBeNull()
  })

  test("returns a paused or distinct overlapping source", () => {
    const paused = xpubSource("paused", "xpub-paused", ["addr-1"], { enabled: false })
    const other = addressSource("other", "addr-1")
    expect(findOverlappingSource([paused], ["addr-1"])).toBe(paused)
    expect(findOverlappingSource([other], ["addr-1"], "xpub-new")).toBe(other)
  })
})

describe("prorateInvestedOverrides", () => {
  test("splits one xpub's invested amount across its addresses by confirmed sats", () => {
    const sources = [
      xpubSource("xpub", "xpub-1", ["addr-a", "addr-b"], {
        invested: { currency: "USD", fiat: 500 },
      }),
    ]
    const utxos = [utxo("addr-a", 30_000), utxo("addr-b", 70_000)]
    const overrides = prorateInvestedOverrides(sources, spot, "USD", utxos)
    expect(overrides["addr-a"]).toBeCloseTo(150, 10)
    expect(overrides["addr-b"]).toBeCloseTo(350, 10)
    const sum = Object.values(overrides).reduce((total, value) => total + value, 0)
    expect(sum).toBeCloseTo(500, 10)
  })

  test("two distinct single-address wallets each add their invested amount", () => {
    const sources = [
      addressSource("a", "addr-a", { invested: { currency: "USD", fiat: 300 } }),
      addressSource("b", "addr-b", { invested: { currency: "USD", fiat: 700 } }),
    ]
    const utxos = [utxo("addr-a", 10_000), utxo("addr-b", 20_000)]
    const overrides = prorateInvestedOverrides(sources, spot, "USD", utxos)
    expect(overrides["addr-a"]).toBeCloseTo(300, 10)
    expect(overrides["addr-b"]).toBeCloseTo(700, 10)
    const sum = Object.values(overrides).reduce((total, value) => total + value, 0)
    expect(sum).toBeCloseTo(1000, 10)
  })

  test("excludes pending UTXOs from the split", () => {
    const sources = [
      xpubSource("xpub", "xpub-1", ["addr-a", "addr-b"], {
        invested: { currency: "USD", fiat: 500 },
      }),
    ]
    const utxos = [utxo("addr-a", 30_000, true), utxo("addr-b", 70_000, false)]
    const overrides = prorateInvestedOverrides(sources, spot, "USD", utxos)
    expect(overrides).toEqual({ "addr-a": 500 })
  })

  test("converts EUR invested to USD via the spot ratio", () => {
    const sources = [
      addressSource("a", "addr-a", { invested: { currency: "EUR", fiat: 400 } }),
    ]
    const overrides = prorateInvestedOverrides(sources, spot, "USD", [utxo("addr-a", 1_000)])
    // 400 EUR * (100_000 USD / 80_000 EUR) = 500 USD
    expect(overrides["addr-a"]).toBeCloseTo(500, 10)
  })

  test("overlapping sources do not double-assign an address", () => {
    const sources = [
      addressSource("first", "addr-a", { invested: { currency: "USD", fiat: 100 } }),
      addressSource("second", "addr-a", { invested: { currency: "USD", fiat: 999 } }),
    ]
    const overrides = prorateInvestedOverrides(sources, spot, "USD", [utxo("addr-a", 10_000)])
    expect(Object.keys(overrides)).toEqual(["addr-a"])
    expect(overrides["addr-a"]).toBeCloseTo(100, 10)
  })

  test("no confirmed UTXOs yields no entries", () => {
    const sources = [
      xpubSource("xpub", "xpub-1", ["addr-a", "addr-b"], {
        invested: { currency: "USD", fiat: 500 },
      }),
    ]
    const utxos = [utxo("addr-a", 30_000, false)]
    expect(prorateInvestedOverrides(sources, spot, "USD", utxos)).toEqual({})
    expect(prorateInvestedOverrides(sources, spot, "USD", [])).toEqual({})
  })

  test("a zero invested amount still sets owned addresses with sats to zero", () => {
    const sources = [
      xpubSource("xpub", "xpub-1", ["addr-a", "addr-b"], {
        invested: { currency: "USD", fiat: 0 },
      }),
    ]
    const utxos = [utxo("addr-a", 30_000), utxo("addr-b", 70_000)]
    const overrides = prorateInvestedOverrides(sources, spot, "USD", utxos)
    expect(overrides).toEqual({ "addr-a": 0, "addr-b": 0 })
  })

  test("paused sources do not contribute overrides", () => {
    const sources = [
      addressSource("paused", "addr-a", {
        enabled: false,
        invested: { currency: "USD", fiat: 500 },
      }),
    ]
    expect(prorateInvestedOverrides(sources, spot, "USD", [utxo("addr-a", 1_000)])).toEqual({})
  })
})
