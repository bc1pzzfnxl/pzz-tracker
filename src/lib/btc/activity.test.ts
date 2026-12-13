import { describe, expect, test } from "bun:test"
import { activityFromTxs, mergeActivity, needsOlderPage, pageCursor, type MempoolTx } from "./activity"

const ADDRESS = "bc1qmine"

const tx = (partial: Partial<MempoolTx>): MempoolTx => ({
  txid: "tx",
  status: { confirmed: true, block_time: 1_700_000_000 },
  vin: [],
  vout: [],
  ...partial,
})

describe("activityFromTxs", () => {
  test("received and sent nets, change ignored", () => {
    const received = activityFromTxs(ADDRESS, [
      tx({ txid: "in", vout: [{ scriptpubkey_address: ADDRESS, value: 50_000 }] }),
      tx({
        txid: "spend",
        vin: [{ prevout: { scriptpubkey_address: ADDRESS, value: 80_000 } }],
        vout: [
          { scriptpubkey_address: "bc1qother", value: 30_000 },
          { scriptpubkey_address: ADDRESS, value: 49_000 },
        ],
      }),
    ])
    expect(received.map((e) => [e.txid, e.direction, e.netSats])).toEqual([
      ["in", "in", 50_000],
      ["spend", "out", -31_000],
    ])
  })
  test("unrelated transactions are skipped", () => {
    expect(activityFromTxs(ADDRESS, [tx({ vout: [{ scriptpubkey_address: "bc1qother", value: 1 }] })])).toEqual([])
  })
  test("pending has no block time so it carries now", () => {
    const [entry] = activityFromTxs(ADDRESS, [
      tx({ status: { confirmed: false }, vout: [{ scriptpubkey_address: ADDRESS, value: 1 }] }),
    ])
    expect(entry.pending).toBe(true)
    expect(entry.timeMs).toBeGreaterThan(1_700_000_000_000)
  })
})

describe("mergeActivity", () => {
  test("sums a txid seen by several addresses and sorts pending then newest", () => {
    const confirmedOld = activityFromTxs(ADDRESS, [
      tx({ txid: "a", status: { confirmed: true, block_time: 1_600_000_000 }, vout: [{ scriptpubkey_address: ADDRESS, value: 10 }] }),
    ])
    const sameTxOtherAddress = activityFromTxs("bc1qsecond", [
      tx({ txid: "a", status: { confirmed: true, block_time: 1_600_000_000 }, vout: [{ scriptpubkey_address: "bc1qsecond", value: 5 }] }),
    ])
    const pending = activityFromTxs(ADDRESS, [
      tx({ txid: "b", status: { confirmed: false }, vout: [{ scriptpubkey_address: ADDRESS, value: 1 }] }),
    ])
    const merged = mergeActivity([confirmedOld, sameTxOtherAddress, pending])
    expect(merged.map((e) => e.txid)).toEqual(["b", "a"])
    expect(merged[1].netSats).toBe(15)
  })
  test("change-only transactions cancel out", () => {
    const changeOnly = activityFromTxs(ADDRESS, [
      tx({
        vin: [{ prevout: { scriptpubkey_address: ADDRESS, value: 20_000 } }],
        vout: [{ scriptpubkey_address: ADDRESS, value: 20_000 }],
      }),
    ])
    expect(mergeActivity([changeOnly])).toEqual([])
  })
})

describe("paging", () => {
  const at = (seconds: number) => tx({ status: { confirmed: true, block_time: seconds } })

  test("keeps paging while the page's oldest tx is inside the window", () => {
    const page = [at(2_000_000), at(1_900_000)]
    expect(needsOlderPage(page, 1_800_000_000, 1)).toBe(true)
  })

  test("stops once the page reaches back past the window", () => {
    const page = [at(2_000_000), at(1_700_000)]
    expect(needsOlderPage(page, 1_800_000_000, 1)).toBe(false)
  })

  test("stops at the page cap, on an empty page, or when nothing is confirmed", () => {
    const page = [at(2_000_000)]
    expect(needsOlderPage(page, 1_000_000, 4, 4)).toBe(false)
    expect(needsOlderPage([], 1_000_000, 1)).toBe(false)
    expect(needsOlderPage([tx({ status: { confirmed: false } })], 1_000_000, 1)).toBe(false)
  })

  test("the cursor is the oldest confirmed txid, mempool rows ignored", () => {
    const page = [tx({ txid: "new" }), at(1_900_000), tx({ txid: "pending", status: { confirmed: false } })]
    page[1].txid = "oldest"
    expect(pageCursor(page)).toBe("oldest")
    expect(pageCursor([tx({ status: { confirmed: false } })])).toBeUndefined()
  })
})
