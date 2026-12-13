import { describe, expect, test } from "bun:test"
import { summarizeTx, type TxDetail } from "./tx"

const MINE = "bc1qmine0000000000000000000000000000000000"
const THEIRS = "bc1qtheirs000000000000000000000000000000000"

function tx(overrides: Partial<TxDetail> = {}): TxDetail {
  return {
    txid: "a".repeat(64),
    size: 222,
    weight: 560,
    status: { confirmed: true, block_height: 899_990, block_time: 1_760_000_000 },
    vin: [{ prevout: { scriptpubkey_address: THEIRS, value: 2_100_000 } }],
    vout: [
      { scriptpubkey_address: MINE, value: 1_950_000 },
      { scriptpubkey_address: THEIRS, value: 100_000 },
    ],
    ...overrides,
  }
}

describe("summarizeTx", () => {
  test("uses the explorer's fee and derives sat/vB from the weight", () => {
    const summary = summarizeTx(tx({ fee: 14_000 }), [MINE], 900_000)
    expect(summary.feeSats).toBe(14_000)
    expect(summary.vsize).toBe(140)
    expect(summary.satPerVb).toBe(100)
  })

  test("falls back to inputs minus outputs when the fee is absent", () => {
    const summary = summarizeTx(tx(), [MINE], 900_000)
    expect(summary.feeSats).toBe(50_000)
    expect(summary.satPerVb).toBeCloseTo(50_000 / 140, 5)
  })

  test("rounds the virtual size up", () => {
    expect(summarizeTx(tx({ weight: 441 }), [], null).vsize).toBe(111)
  })

  test("a coinbase has no fee", () => {
    const summary = summarizeTx(
      tx({ vin: [{ is_coinbase: true }], vout: [{ scriptpubkey_address: MINE, value: 3_125_000_000 }] }),
      [MINE],
      900_000,
    )
    expect(summary.feeSats).toBeNull()
    expect(summary.satPerVb).toBeNull()
  })

  test("an unknown prevout value leaves the fee unknown", () => {
    const summary = summarizeTx(tx({ vin: [{ prevout: { scriptpubkey_address: THEIRS } }] }), [MINE], null)
    expect(summary.feeSats).toBeNull()
  })

  test("confirmations count the block itself, zero while pending", () => {
    expect(summarizeTx(tx(), [], 900_000).confirmations).toBe(11)
    expect(summarizeTx(tx({ status: { confirmed: false } }), [], 900_000).confirmations).toBe(0)
    expect(summarizeTx(tx(), [], null).confirmations).toBeNull()
  })

  test("marks our parties and sums only our outputs", () => {
    // Only the received output is ours; the counterparty's change is not.
    const summary = summarizeTx(tx(), [MINE], 900_000)
    expect(summary.outputs.map((o) => o.ours)).toEqual([true, false])
    expect(summary.inputs.map((i) => i.ours)).toEqual([false])
    expect(summary.netSats).toBe(1_950_000)
  })

  test("a spend from us nets negative, change cancels", () => {
    const spend = tx({
      vin: [{ prevout: { scriptpubkey_address: MINE, value: 2_100_000 } }],
      vout: [
        { scriptpubkey_address: THEIRS, value: 1_950_000 },
        { scriptpubkey_address: MINE, value: 100_000 },
      ],
    })
    const summary = summarizeTx(spend, [MINE], 900_000)
    expect(summary.netSats).toBe(100_000 - 2_100_000)
    expect(summary.outputs.map((o) => o.ours)).toEqual([false, true])
  })

  test("pending transactions have no block time", () => {
    const summary = summarizeTx(tx({ status: { confirmed: false } }), [MINE], 900_000)
    expect(summary.pending).toBe(true)
    expect(summary.timeMs).toBeNull()
  })
})
