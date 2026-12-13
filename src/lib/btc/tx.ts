// Transaction drill-down math: fee, virtual size, confirmations and which
// inputs/outputs belong to the watched set. Pure presentation math, no fetching.

export type TxInput = {
  txid?: string
  vout?: number
  is_coinbase?: boolean
  prevout?: { scriptpubkey_address?: string; value?: number }
}

export type TxOutput = { scriptpubkey_address?: string; value?: number }

/** The Esplora / mempool.space `/tx/:txid` payload, narrowed to what we read. */
export type TxDetail = {
  txid: string
  size: number
  weight: number
  fee?: number
  status: { confirmed: boolean; block_height?: number; block_time?: number }
  vin: TxInput[]
  vout: TxOutput[]
}

export type TxParty = {
  /** The output index (vout) or input index (vin). */
  index: number
  address: string | null
  sats: number
  ours: boolean
}

export type TxSummary = {
  txid: string
  pending: boolean
  /** Block time in ms, or null while in the mempool. */
  timeMs: number | null
  /** 0 while pending, null when the tip height is unknown. */
  confirmations: number | null
  vsize: number
  feeSats: number | null
  satPerVb: number | null
  inputs: TxParty[]
  outputs: TxParty[]
  /** Net sats to the watched set: outputs to us minus inputs from us. */
  netSats: number
}

/**
 * Everything the transaction drawer shows. `fee` comes from the explorer when
 * present; otherwise it is inputs minus outputs, which is only meaningful for
 * non-coinbase transactions with fully known prevouts.
 */
export function summarizeTx(tx: TxDetail, watched: Iterable<string>, tipHeight: number | null): TxSummary {
  const ours = new Set(watched)
  const inputs: TxParty[] = tx.vin.map((input, index) => ({
    index,
    address: input.prevout?.scriptpubkey_address ?? null,
    sats: input.prevout?.value ?? 0,
    ours: input.prevout?.scriptpubkey_address != null && ours.has(input.prevout.scriptpubkey_address),
  }))
  const outputs: TxParty[] = tx.vout.map((output, index) => ({
    index,
    address: output.scriptpubkey_address ?? null,
    sats: output.value ?? 0,
    ours: output.scriptpubkey_address != null && ours.has(output.scriptpubkey_address),
  }))

  const coinbase = tx.vin.some((input) => input.is_coinbase || input.prevout == null)
  const knownPrevouts = tx.vin.every((input) => input.prevout?.value != null)
  const feeSats =
    tx.fee != null ? tx.fee : coinbase || !knownPrevouts ? null : inputs.reduce((sum, i) => sum + i.sats, 0) - outputs.reduce((sum, o) => sum + o.sats, 0)
  const vsize = tx.weight > 0 ? Math.ceil(tx.weight / 4) : tx.size
  const blockHeight = tx.status.block_height
  return {
    txid: tx.txid,
    pending: !tx.status.confirmed,
    timeMs: tx.status.block_time != null ? tx.status.block_time * 1000 : null,
    confirmations: !tx.status.confirmed ? 0 : blockHeight != null && tipHeight != null ? Math.max(0, tipHeight - blockHeight + 1) : null,
    vsize,
    feeSats,
    satPerVb: feeSats != null && vsize > 0 ? feeSats / vsize : null,
    inputs,
    outputs,
    netSats: outputs.filter((o) => o.ours).reduce((sum, o) => sum + o.sats, 0) - inputs.filter((i) => i.ours).reduce((sum, i) => sum + i.sats, 0),
  }
}
