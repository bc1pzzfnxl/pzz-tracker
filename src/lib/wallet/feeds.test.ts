import { describe, expect, test } from "bun:test"
import type { AddressStats, Spot } from "@/lib/mempool"
import type { MempoolTx } from "@/lib/btc/activity"
import type { Utxo } from "@/lib/btc/pnl"
import type { Candle } from "@/lib/candles"
import type { VaultSource, VaultState } from "@/lib/vault"
import type { ActiveAddress } from "@/lib/btc/gap-scan"
import {
  DAY_MS,
  FEED_CONCURRENCY,
  HISTORY_MAX_PAGES,
  REFRESH_ERROR_MESSAGE,
  SPOT_CANDLE_SPECS,
  aggregateSource,
  computePortfolio,
  costOverrides,
  createRefreshController,
  deriveFeesStatus,
  derivePartialStatus,
  feedCoverageFor,
  loadAddressHistory,
  loadSpotCandles,
  selectFeedAddresses,
  startRefresh,
  type Fees,
  type RefreshUpdate,
  type WalletFetchers,
} from "./feeds"

const DAY = DAY_MS
const NOW = 1_000 * DAY

const spot: Spot = {
  time: NOW,
  USD: 100_000,
  EUR: 80_000,
  GBP: 70_000,
  CAD: 130_000,
  CHF: 90_000,
  AUD: 150_000,
  JPY: 15_000_000,
}

function stats(address: string, confirmed: number, pending = 0): AddressStats {
  return {
    address,
    chain_stats: { tx_count: 2, funded_txo_sum: confirmed, spent_txo_sum: 0 },
    mempool_stats: { tx_count: 1, funded_txo_sum: pending, spent_txo_sum: 0 },
  }
}

function addressSource(descriptor: string, enabled = true): VaultSource {
  return { id: `addr-${descriptor}`, descriptor, kind: "address", label: descriptor, enabled, addedAt: 0 }
}

function extkeySource(
  descriptor: string,
  addresses: string[],
  enabled = true,
): VaultSource {
  const receipts: ActiveAddress[] = addresses.map((address, index) => ({ address, chain: 0, index }))
  return {
    id: `ext-${descriptor}`,
    descriptor,
    kind: "extkey",
    label: descriptor,
    enabled,
    addedAt: 0,
    receipts,
  }
}

function vault(sources: VaultSource[], currency: VaultState["currency"] = "USD"): VaultState {
  return { version: 1, currency, sources }
}

describe("selectFeedAddresses", () => {
  test("enabled explicit addresses and extkey receipts together, in vault order, de-duplicated", () => {
    const state = vault([
      addressSource("a1"),
      addressSource("a2"),
      addressSource("off", false),
      extkeySource("xpub1", ["r1", "r2", "r3"]),
      extkeySource("xpub2", ["a2", "r4"], false),
    ])
    expect(selectFeedAddresses(state)).toEqual(["a1", "a2", "r1", "r2", "r3"])
  })

  test("keeps all extkey receipts with no 12-address cap", () => {
    const receipts = Array.from({ length: 15 }, (_, index) => `r${index}`)
    const state = vault([addressSource("a1"), addressSource("a2"), extkeySource("xpub", receipts)])
    expect(selectFeedAddresses(state)).toEqual(["a1", "a2", ...receipts])
  })

  test("keeps all explicit addresses alone with no 12-address cap", () => {
    const plain = Array.from({ length: 14 }, (_, index) => `a${index}`)
    const state = vault([...plain.map((address) => addressSource(address)), extkeySource("xpub", ["r1"])])
    expect(selectFeedAddresses(state)).toEqual([...plain, "r1"])
  })

  test("de-duplicates across explicit addresses and extkey receipts", () => {
    const state = vault([addressSource("a1"), extkeySource("xpub", ["a1", "r1", "r2"])])
    expect(selectFeedAddresses(state)).toEqual(["a1", "r1", "r2"])
  })

  test("coverage counts queried vs all enabled watched addresses", () => {
    const receipts = Array.from({ length: 15 }, (_, index) => `r${index}`)
    const state = vault([addressSource("a1"), extkeySource("xpub", receipts), addressSource("off", false)])
    expect(feedCoverageFor(state)).toEqual({ used: 16, total: 16 })
  })
})

function tx(txid: string, daysAgo: number, address = "a1"): MempoolTx {
  return {
    txid,
    status: { confirmed: true, block_time: (NOW - daysAgo * DAY) / 1000 },
    vin: [],
    vout: [{ scriptpubkey_address: address, value: 1_000 }],
  }
}

describe("loadAddressHistory", () => {
  test("pages with the oldest confirmed cursor until an empty page", async () => {
    const calls: Array<{ address: string; after: string | undefined }> = []
    const page1 = [tx("new", 10), tx("old", 50)]
    const page2 = [tx("older", 450)]
    const result = await loadAddressHistory("a1", new AbortController().signal, async (address, after) => {
      calls.push({ address, after })
      if (after === undefined) return page1
      if (after === "old") return page2
      return []
    })
    expect(result).toEqual({ txs: [...page1, ...page2], failed: false })
    expect(calls).toEqual([
      { address: "a1", after: undefined },
      { address: "a1", after: "old" },
      { address: "a1", after: "older" },
    ])
  })

  test("pages full history past 400 days with no date cutoff", async () => {
    const page1 = [tx("recent", 10), tx("old", 500)]
    const page2 = [tx("ancient", 3000)]
    let calls = 0
    const result = await loadAddressHistory("a1", new AbortController().signal, async (_address, after) => {
      calls++
      if (after === undefined) return page1
      if (after === "old") return page2
      return []
    })
    expect(result).toEqual({ txs: [...page1, ...page2], failed: false })
    expect(calls).toBe(3)
  })

  test("keeps paging well beyond the old four-page default and stops at the safety cap", async () => {
    let calls = 0
    const result = await loadAddressHistory("a1", new AbortController().signal, async (_address, _after) => {
      calls++
      return [tx(`t${calls}`, 5 + calls)]
    })
    expect(HISTORY_MAX_PAGES).toBe(500)
    expect(calls).toBe(HISTORY_MAX_PAGES)
    expect(result.failed).toBe(false)
    expect(result.txs).toHaveLength(HISTORY_MAX_PAGES)
  })

  test("honours an injected maxPages cap", async () => {
    let calls = 0
    const result = await loadAddressHistory("a1", new AbortController().signal, async (_address, after) => {
      calls++
      return [tx(after === undefined ? "p0" : `p${calls}`, 5 - calls)]
    }, { maxPages: 4 })
    expect(calls).toBe(4)
    expect(result.failed).toBe(false)
    expect(result.txs).toHaveLength(4)
  })

  test("stops when the cursor repeats", async () => {
    let calls = 0
    const result = await loadAddressHistory("a1", new AbortController().signal, async (_address, after) => {
      calls++
      return [tx(after ?? "same", 5)]
    })
    expect(calls).toBe(2)
    expect(result.txs).toHaveLength(2)
  })

  test("stops when a page has no confirmed transaction to use as a cursor", async () => {
    let calls = 0
    const pending: MempoolTx = {
      txid: "pending",
      status: { confirmed: false },
      vin: [],
      vout: [{ scriptpubkey_address: "a1", value: 1_000 }],
    }
    const result = await loadAddressHistory("a1", new AbortController().signal, async () => {
      calls++
      return [pending]
    })
    expect(calls).toBe(1)
    expect(result).toEqual({ txs: [pending], failed: false })
  })

  test("a later page failure is a partial read, not a failed history", async () => {
    const first = [tx("new", 10), tx("old", 200)]
    let calls = 0
    const result = await loadAddressHistory("a1", new AbortController().signal, async () => {
      calls++
      if (calls === 1) return first
      throw new Error("network")
    })
    expect(result).toEqual({ txs: first, failed: false })
    expect(calls).toBe(2)
  })

  test("a first page failure marks the history failed and stops", async () => {
    let calls = 0
    const result = await loadAddressHistory("a1", new AbortController().signal, async () => {
      calls++
      throw new Error("network")
    })
    expect(result).toEqual({ txs: [], failed: true })
    expect(calls).toBe(1)
  })
})

describe("feed status derivation", () => {
  const fees: Fees = { fastest: 10, halfHour: 8, hour: 5, mempoolCount: null }

  test("fees are ready with a quote, failed without one when addresses exist, ready when empty", () => {
    expect(deriveFeesStatus(fees, 2)).toBe("ready")
    expect(deriveFeesStatus(null, 2)).toBe("failed")
    expect(deriveFeesStatus(null, 0)).toBe("ready")
  })

  test("partial feeds fail only when every address failed, and are ready with no addresses", () => {
    expect(derivePartialStatus([true, true], 2)).toBe("failed")
    expect(derivePartialStatus([true, false], 2)).toBe("ready")
    expect(derivePartialStatus([false], 1)).toBe("ready")
    expect(derivePartialStatus([], 0)).toBe("ready")
    expect(derivePartialStatus([true], 0)).toBe("ready")
  })
})

describe("source aggregation and portfolio totals", () => {
  test("sums an extkey's receipts into one stats row, ignoring missing addresses", () => {
    const source = extkeySource("xpub", ["r1", "r2", "r3"])
    const aggregated = aggregateSource(source, {
      r1: stats("r1", 100_000, 10_000),
      r2: stats("r2", 50_000, 5_000),
    })
    expect(aggregated).toEqual({
      address: "xpub",
      chain_stats: { tx_count: 4, funded_txo_sum: 150_000, spent_txo_sum: 0 },
      mempool_stats: { tx_count: 2, funded_txo_sum: 15_000, spent_txo_sum: 0 },
    })
  })

  test("returns undefined when no receipt has stats yet, and reads addresses directly", () => {
    expect(aggregateSource(extkeySource("xpub", ["r1"]), {})).toBeUndefined()
    expect(aggregateSource(addressSource("a1"), { a1: stats("a1", 42) })).toEqual(stats("a1", 42))
  })

  test("computePortfolio aggregates enabled sources for totals and allocation", () => {
    const state = vault([
      addressSource("a1"),
      extkeySource("xpub", ["r1", "r2"]),
      addressSource("paused", false),
    ])
    const summary = computePortfolio(state, {
      a1: stats("a1", 100_000),
      r1: stats("r1", 50_000),
      r2: stats("r2", 50_000),
      paused: stats("paused", 999_999),
    })
    expect(summary.totals.confirmedSats).toBe(200_000)
    expect(summary.allocationRows.map((row) => row.descriptor)).toEqual(["a1", "xpub"])
    expect(summary.allocationRows.map((row) => row.share)).toEqual([50, 50])
  })

  test("aggregateSource accepts an explicit owned-address subset", () => {
    const source = extkeySource("xpub", ["r1", "r2"])
    const aggregated = aggregateSource(source, { r1: stats("r1", 100), r2: stats("r2", 50) }, ["r2"])
    expect(aggregated).toEqual(stats("xpub", 50))
  })

  test("computePortfolio counts overlapping xpub and address once, first enabled source winning", () => {
    const state = vault([
      extkeySource("xpub", ["r1", "r2"]),
      addressSource("r1"),
      addressSource("a1"),
    ])
    const summary = computePortfolio(state, {
      r1: stats("r1", 100_000, 1_000),
      r2: stats("r2", 50_000),
      a1: stats("a1", 25_000),
    })
    expect(summary.totals.confirmedSats).toBe(175_000)
    expect(summary.totals.pendingSats).toBe(1_000)
    expect(summary.totals.bySource.map((row) => [row.descriptor, row.confirmedSats])).toEqual([
      ["xpub", 150_000],
      ["r1", 0],
      ["a1", 25_000],
    ])
  })

  test("computePortfolio lets the first enabled source claim an address over a later one", () => {
    const state = vault([
      addressSource("r1"),
      extkeySource("xpub", ["r1", "r2"]),
    ])
    const summary = computePortfolio(state, {
      r1: stats("r1", 100_000),
      r2: stats("r2", 50_000),
    })
    expect(summary.totals.confirmedSats).toBe(150_000)
    expect(summary.totals.bySource.map((row) => [row.descriptor, row.confirmedSats])).toEqual([
      ["r1", 100_000],
      ["xpub", 50_000],
    ])
  })
})

function utxoAt(address: string, value: number, vout = 0): Utxo {
  return {
    txid: `u-${address}`,
    vout,
    value,
    status: { confirmed: true, block_time: 10 },
    address,
  }
}

describe("costOverrides", () => {
  test("converts a manual cost basis from its stored currency to the display currency", () => {
    const source: VaultSource = {
      ...addressSource("a1"),
      invested: { currency: "EUR", fiat: 800 },
    }
    const overrides = costOverrides([source], spot, "USD", [utxoAt("a1", 50_000)])
    expect(overrides).toEqual({ a1: 1_000 })
  })

  test("keeps the stored amount when spot is missing", () => {
    const source: VaultSource = {
      ...addressSource("a1"),
      invested: { currency: "EUR", fiat: 800 },
    }
    expect(costOverrides([source], null, "USD", [utxoAt("a1", 50_000)])).toEqual({ a1: 800 })
  })

  test("prorates an extkey's invested amount across its addresses by UTXO value without multiplying it", () => {
    const active: VaultSource = {
      ...extkeySource("xpub", ["r1", "r2"]),
      invested: { currency: "USD", fiat: 500 },
    }
    const paused: VaultSource = {
      ...addressSource("paused", false),
      invested: { currency: "USD", fiat: 900 },
    }
    const overrides = costOverrides(
      [active, paused],
      spot,
      "USD",
      [utxoAt("r1", 1_000), utxoAt("r2", 3_000), utxoAt("paused", 50_000)],
    )
    expect(overrides).toEqual({ r1: 125, r2: 375 })
    expect(Object.values(overrides).reduce((sum, value) => sum + value, 0)).toBe(500)
  })
})

describe("spot candles", () => {
  const candle = (time: number): Candle => ({ time, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 })

  test("specs cover the five periods with the expected granularity and limits", () => {
    expect(SPOT_CANDLE_SPECS).toEqual([
      { value: "1D", granularity: 3600, limit: 24, windowMs: DAY },
      { value: "1W", granularity: 21600, limit: 28, windowMs: 7 * DAY },
      { value: "1M", granularity: 86400, limit: 30, windowMs: 30 * DAY },
      { value: "1Y", granularity: 86400, limit: 365, windowMs: 365 * DAY },
      { value: "ALL", granularity: 86400, limit: 5000, windowMs: 20 * 365 * DAY },
    ])
  })

  test("loads every period for the requested currency and passes the abort signal", async () => {
    const calls: Array<{ currency: string; granularity: number; limit: number; signal: AbortSignal }> = []
    const signal = new AbortController().signal
    const result = await loadSpotCandles("USD", signal, async (currency, granularity, limit, callSignal) => {
      calls.push({ currency, granularity, limit, signal: callSignal })
      return { candles: [candle(limit)] }
    })
    expect(calls.map((call) => [call.currency, call.granularity, call.limit])).toEqual([
      ["USD", 3600, 24],
      ["USD", 21600, 28],
      ["USD", 86400, 30],
      ["USD", 86400, 365],
      ["USD", 86400, 5000],
    ])
    expect(calls.every((call) => call.signal === signal)).toBe(true)
    expect(Object.keys(result).sort()).toEqual(["1D", "1M", "1W", "1Y", "ALL"])
    expect(result["1D"][0].time).toBe(24)
    expect(result["ALL"][0].time).toBe(5000)
  })

  test("drops failed periods and keeps the rest", async () => {
    const result = await loadSpotCandles("EUR", new AbortController().signal, async (_currency, _granularity, limit) => {
      if (limit === 28) throw new Error("down")
      return { candles: [candle(limit)] }
    })
    expect(Object.keys(result).sort()).toEqual(["1D", "1M", "1Y", "ALL"])
  })

  test("an aborted load publishes nothing even when fetches resolve late", async () => {
    const abort = new AbortController()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const pending = loadSpotCandles("USD", abort.signal, async () => {
      await gate
      return { candles: [candle(1)] }
    })
    abort.abort()
    release()
    expect(await pending).toEqual({})
  })

  test("a currency switch loads the new currency separately", async () => {
    const usd = await loadSpotCandles("USD", new AbortController().signal, async () => ({ candles: [candle(1)] }))
    const eur = await loadSpotCandles("EUR", new AbortController().signal, async (_currency, _granularity, limit) => ({
      candles: [candle(limit)],
    }))
    expect(usd["1D"][0].time).toBe(1)
    expect(eur["1D"][0].time).toBe(24)
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function fakeFetchers(overrides: Partial<WalletFetchers> = {}): WalletFetchers {
  return {
    fetchSpot: async () => spot,
    fetchAddressStats: async (addresses) => Object.fromEntries(addresses.map((address) => [address, stats(address, 100)])),
    fetchHistory: async () => ({ series: [[0, 100]] }),
    fetchFees: async () => ({ fastest: 10, halfHour: 8, hour: 5, mempoolCount: 100 }),
    fetchAddressUtxos: async () => [],
    fetchAddressTxs: async () => [],
    ...overrides,
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("startRefresh", () => {
  test("runs balances first, then feeds, with ready statuses", async () => {
    const state = vault([addressSource("a1")])
    const updates: RefreshUpdate[] = []
    const utxo: Utxo = { txid: "u1", vout: 0, value: 5_000, status: { confirmed: true, block_time: 10 } }
    const historyTx = tx("t1", 1, "a1")
    await startRefresh({
      vault: state,
      fetchers: fakeFetchers({
        fetchAddressUtxos: async () => [utxo],
        fetchAddressTxs: async () => [historyTx],
      }),
      onUpdate: (update) => updates.push(update),
      currentStatus: "idle",
    }).promise
    expect(updates.map((update) => update.type)).toEqual([
      "status",
      "spot",
      "stats",
      "history",
      "status",
      "fees",
      "utxos",
      "activity",
    ])
    expect(updates[0]).toEqual({ type: "status", status: "loading", error: null })
    expect(updates[4]).toEqual({ type: "status", status: "ready", error: null })
    expect(updates[5]).toEqual({
      type: "fees",
      fees: { fastest: 10, halfHour: 8, hour: 5, mempoolCount: 100 },
      status: "ready",
    })
    expect(updates[6]).toEqual({ type: "utxos", utxos: [{ ...utxo, address: "a1" }], status: "ready" })
    const activity = updates[7]
    expect(activity.type).toBe("activity")
    if (activity.type === "activity") {
      expect(activity.status).toBe("ready")
      expect(activity.activity.map((entry) => entry.txid)).toEqual(["t1"])
    }
  })

  test("keeps ready status while refreshing an already-ready wallet", async () => {
    const updates: RefreshUpdate[] = []
    await startRefresh({
      vault: vault([]),
      fetchers: fakeFetchers(),
      onUpdate: (update) => updates.push(update),
      currentStatus: "ready",
    }).promise
    expect(updates[0]).toEqual({ type: "status", status: "ready", error: null })
  })

  test("no addresses: fees, UTXOs and activity are ready even with null fees", async () => {
    const updates: RefreshUpdate[] = []
    await startRefresh({
      vault: vault([]),
      fetchers: fakeFetchers({ fetchFees: async () => null }),
      onUpdate: (update) => updates.push(update),
    }).promise
    const byType = new Map(updates.map((update) => [update.type, update]))
    expect(byType.get("fees")).toEqual({ type: "fees", fees: null, status: "ready" })
    expect(byType.get("utxos")).toEqual({ type: "utxos", utxos: [], status: "ready" })
    expect(byType.get("activity")).toEqual({ type: "activity", activity: [], status: "ready" })
  })

  test("every address failing marks fees, UTXOs and activity failed", async () => {
    const state = vault([addressSource("a1"), addressSource("a2")])
    const updates: RefreshUpdate[] = []
    await startRefresh({
      vault: state,
      fetchers: fakeFetchers({
        fetchFees: async () => null,
        fetchAddressUtxos: async () => {
          throw new Error("down")
        },
        fetchAddressTxs: async () => {
          throw new Error("down")
        },
      }),
      onUpdate: (update) => updates.push(update),
    }).promise
    const byType = new Map(updates.map((update) => [update.type, update]))
    expect(byType.get("fees")).toEqual({ type: "fees", fees: null, status: "failed" })
    expect(byType.get("utxos")).toEqual({ type: "utxos", utxos: [], status: "failed" })
    expect(byType.get("activity")).toEqual({ type: "activity", activity: [], status: "failed" })
  })

  test("one successful address keeps UTXO and activity feeds ready with partial data", async () => {
    const state = vault([addressSource("a1"), addressSource("a2")])
    const utxo: Utxo = { txid: "u1", vout: 0, value: 5_000, status: { confirmed: true, block_time: 10 } }
    const updates: RefreshUpdate[] = []
    await startRefresh({
      vault: state,
      fetchers: fakeFetchers({
        fetchFees: async () => null,
        fetchAddressUtxos: async (address) => {
          if (address === "a1") throw new Error("down")
          return [utxo]
        },
        fetchAddressTxs: async (address) => {
          if (address === "a1") throw new Error("down")
          return [tx("t1", 1, address)]
        },
      }),
      onUpdate: (update) => updates.push(update),
    }).promise
    const byType = new Map(updates.map((update) => [update.type, update]))
    expect(byType.get("utxos")).toEqual({ type: "utxos", utxos: [{ ...utxo, address: "a2" }], status: "ready" })
    const activity = byType.get("activity")
    expect(activity?.type).toBe("activity")
    if (activity?.type === "activity") {
      expect(activity.status).toBe("ready")
      expect(activity.activity).toHaveLength(1)
    }
  })

  test("a spot failure reports an error status and stops early", async () => {
    const updates: RefreshUpdate[] = []
    let feedCalls = 0
    await startRefresh({
      vault: vault([addressSource("a1")]),
      fetchers: fakeFetchers({
        fetchSpot: async () => {
          throw new Error("offline")
        },
        fetchFees: async () => {
          feedCalls++
          return null
        },
      }),
      onUpdate: (update) => updates.push(update),
    }).promise
    expect(updates.at(-1)).toEqual({ type: "status", status: "error", error: REFRESH_ERROR_MESSAGE })
    expect(feedCalls).toBe(0)
  })

  test("queries every watched address past 12 and keeps partial feeds ready with all results ordered", async () => {
    const receipts = Array.from({ length: 14 }, (_, index) => `r${index}`)
    const state = vault([addressSource("a1"), extkeySource("xpub", receipts)])
    const seenUtxos: string[] = []
    const seenTxs: string[] = []
    const updates: RefreshUpdate[] = []
    await startRefresh({
      vault: state,
      fetchers: fakeFetchers({
        fetchAddressUtxos: async (address) => {
          seenUtxos.push(address)
          if (address === "a1") throw new Error("down")
          return [{ txid: `u-${address}`, vout: 0, value: 1_000, status: { confirmed: true, block_time: 10 } }]
        },
        fetchAddressTxs: async (address, after) => {
          if (after) return []
          seenTxs.push(address)
          if (address === "a1") throw new Error("down")
          return [tx(`t-${address}`, 1, address)]
        },
      }),
      onUpdate: (update) => updates.push(update),
    }).promise
    expect([...seenUtxos].sort()).toEqual(["a1", ...receipts].sort())
    expect([...seenTxs].sort()).toEqual(["a1", ...receipts].sort())
    const byType = new Map(updates.map((update) => [update.type, update]))
    const utxos = byType.get("utxos")
    expect(utxos?.type).toBe("utxos")
    if (utxos?.type === "utxos") {
      expect(utxos.status).toBe("ready")
      expect(utxos.utxos.map((entry) => entry.address)).toEqual(receipts)
    }
    const activity = byType.get("activity")
    expect(activity?.type).toBe("activity")
    if (activity?.type === "activity") {
      expect(activity.status).toBe("ready")
      expect(activity.activity).toHaveLength(receipts.length)
    }
  })

  test("bounds feed address concurrency while preserving result order", async () => {
    const addresses = Array.from({ length: 15 }, (_, index) => `a${String(index).padStart(2, "0")}`)
    let inFlight = 0
    let peak = 0
    const updates: RefreshUpdate[] = []
    await startRefresh({
      vault: vault(addresses.map((address) => addressSource(address))),
      fetchers: fakeFetchers({
        fetchAddressUtxos: async (address) => {
          inFlight++
          peak = Math.max(peak, inFlight)
          await settle()
          inFlight--
          return [{ txid: `u-${address}`, vout: 0, value: 1_000, status: { confirmed: true, block_time: 10 } }]
        },
        fetchAddressTxs: async () => {
          await settle()
          return []
        },
      }),
      onUpdate: (update) => updates.push(update),
    }).promise
    expect(peak).toBeLessThanOrEqual(FEED_CONCURRENCY)
    expect(peak).toBeGreaterThan(1)
    const utxos = updates.find((update) => update.type === "utxos")
    expect(utxos?.type).toBe("utxos")
    if (utxos?.type === "utxos") {
      expect(utxos.utxos.map((entry) => entry.address)).toEqual(addresses)
    }
  })

  test("keeps the feed signal alive past the core timeout budget", async () => {
    const feedAborts: boolean[] = []
    let coreSignal: AbortSignal | undefined
    let feedSignal: AbortSignal | undefined
    await startRefresh({
      vault: vault([addressSource("a1")]),
      timeoutMs: 5,
      feedTimeoutMs: 5_000,
      fetchers: fakeFetchers({
        fetchSpot: async (signal) => {
          coreSignal = signal
          return spot
        },
        fetchFees: async (signal) => {
          feedSignal = signal
          await new Promise((resolve) => setTimeout(resolve, 25))
          feedAborts.push(signal.aborted)
          return null
        },
      }),
      onUpdate: () => {},
    }).promise
    expect(feedSignal).toBeDefined()
    expect(coreSignal).not.toBe(feedSignal)
    expect(feedAborts).toEqual([false])
  })
})

describe("refresh cancellation and overlap", () => {
  test("cancelling a run drops late spot resolution and writes no state", async () => {
    const gate = deferred<Spot>()
    let signal: AbortSignal | undefined
    const updates: RefreshUpdate[] = []
    const handle = startRefresh({
      vault: vault([addressSource("a1")]),
      fetchers: fakeFetchers({
        fetchSpot: (callSignal) => {
          signal = callSignal
          return gate.promise
        },
      }),
      onUpdate: (update) => updates.push(update),
    })
    const countAtCancel = updates.length
    handle.cancel()
    expect(signal?.aborted).toBe(true)
    gate.resolve(spot)
    await handle.promise
    expect(updates).toHaveLength(countAtCancel)
    expect(updates.some((update) => update.type === "spot")).toBe(false)
  })

  test("cancelling mid-run drops late stats and never reaches ready", async () => {
    const gate = deferred<Record<string, AddressStats | undefined>>()
    const updates: RefreshUpdate[] = []
    const handle = startRefresh({
      vault: vault([addressSource("a1")]),
      fetchers: fakeFetchers({
        fetchAddressStats: () => gate.promise,
      }),
      onUpdate: (update) => updates.push(update),
    })
    await settle()
    expect(updates.map((update) => update.type)).toEqual(["status", "spot"])
    handle.cancel()
    const countAtCancel = updates.length
    gate.resolve({ a1: stats("a1", 10) })
    await handle.promise
    expect(updates).toHaveLength(countAtCancel)
    expect(updates.some((update) => update.type === "status" && update.status === "ready")).toBe(false)
  })

  test("a late error after cancel does not overwrite status", async () => {
    const gate = deferred<Spot>()
    const updates: RefreshUpdate[] = []
    const handle = startRefresh({
      vault: vault([]),
      fetchers: fakeFetchers({ fetchSpot: () => gate.promise }),
      onUpdate: (update) => updates.push(update),
    })
    handle.cancel()
    gate.reject(new Error("late"))
    await handle.promise
    expect(updates.some((update) => update.type === "status" && update.status === "error")).toBe(false)
  })

  test("controller aborts the previous run so refreshes never overlap", async () => {
    const firstSpot = deferred<Spot>()
    const lateSpot: Spot = { ...spot, USD: 1 }
    const freshSpot: Spot = { ...spot, USD: 2 }
    const signals: AbortSignal[] = []
    const updates: RefreshUpdate[] = []
    let run = 0
    const controller = createRefreshController((update) => updates.push(update))
    const first = controller.start({
      vault: vault([]),
      fetchers: fakeFetchers({
        fetchSpot: (signal) => {
          signals.push(signal)
          run++
          return run === 1 ? firstSpot.promise : Promise.resolve(freshSpot)
        },
      }),
    })
    expect(controller.active).toBe(true)
    const second = controller.start({
      vault: vault([]),
      fetchers: fakeFetchers({
        fetchSpot: (signal) => {
          signals.push(signal)
          run++
          return run === 1 ? firstSpot.promise : Promise.resolve(freshSpot)
        },
      }),
    })
    expect(signals[0].aborted).toBe(true)
    expect(signals[1].aborted).toBe(false)
    firstSpot.resolve(lateSpot)
    await Promise.all([first.promise, second.promise])
    await settle()
    expect(updates.some((update) => update.type === "spot" && update.spot.USD === 1)).toBe(false)
    expect(updates.some((update) => update.type === "spot" && update.spot.USD === 2)).toBe(true)
    expect(controller.active).toBe(false)
  })

  test("controller cancel cancels the active run and clears active", async () => {
    const gate = deferred<Spot>()
    const updates: RefreshUpdate[] = []
    const controller = createRefreshController((update) => updates.push(update))
    const handle = controller.start({
      vault: vault([]),
      fetchers: fakeFetchers({ fetchSpot: () => gate.promise }),
    })
    controller.cancel()
    expect(controller.active).toBe(false)
    const count = updates.length
    gate.resolve(spot)
    await handle.promise
    expect(updates).toHaveLength(count)
  })
})
