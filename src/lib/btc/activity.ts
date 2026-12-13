// Transaction feed math: one row per txid across every watched address, net of
// change, newest first with mempool rows flagged (veille §2 tile 2, §3).

export type MempoolTx = {
  txid: string
  status: { confirmed: boolean; block_time?: number }
  vin: Array<{ prevout?: { scriptpubkey_address?: string; value?: number } }>
  vout: Array<{ scriptpubkey_address?: string; value?: number }>
}

export type ActivityEntry = {
  txid: string
  direction: "in" | "out"
  netSats: number
  timeMs: number
  pending: boolean
}

/** Per-address net: outputs to it minus inputs from it (change cancels out). */
export function activityFromTxs(address: string, txs: MempoolTx[]): ActivityEntry[] {
  const entries: ActivityEntry[] = []
  for (const tx of txs) {
    let net = 0
    for (const out of tx.vout) if (out.scriptpubkey_address === address) net += out.value ?? 0
    for (const input of tx.vin) if (input.prevout?.scriptpubkey_address === address) net -= input.prevout.value ?? 0
    if (net === 0) continue
    entries.push({
      txid: tx.txid,
      direction: net > 0 ? "in" : "out",
      netSats: net,
      timeMs: tx.status.confirmed && tx.status.block_time ? tx.status.block_time * 1000 : Date.now(),
      pending: !tx.status.confirmed,
    })
  }
  return entries
}

/** Merge several addresses' feeds: sum each txid's net, then newest first, pending on top. */
export function mergeActivity(perAddress: ActivityEntry[][]): ActivityEntry[] {
  const merged = new Map<string, ActivityEntry>()
  for (const entries of perAddress) {
    for (const entry of entries) {
      const existing = merged.get(entry.txid)
      if (existing) {
        existing.netSats += entry.netSats
        existing.pending = existing.pending || entry.pending
        existing.timeMs = Math.max(existing.timeMs, entry.timeMs)
      } else {
        merged.set(entry.txid, { ...entry })
      }
    }
  }
  return [...merged.values()]
    .filter((entry) => entry.netSats !== 0)
    .map((entry) => ({ ...entry, direction: entry.netSats > 0 ? ("in" as const) : ("out" as const) }))
    .sort((a, b) => Number(b.pending) - Number(a.pending) || b.timeMs - a.timeMs)
}

/** One Esplora page holds at most 25 confirmed transactions. */
export const ACTIVITY_MAX_PAGES = 4

/**
 * Whether to page further into an address's history. A page is newest-first, so
 * its oldest confirmed transaction tells us how far back we got; we stop once it
 * predates the window (or the per-address cap is reached). Pages without a
 * confirmed transaction (all mempool) cannot be paged.
 */
export function needsOlderPage(page: MempoolTx[], cutoffMs: number, pagesFetched: number, maxPages = ACTIVITY_MAX_PAGES): boolean {
  if (page.length === 0 || pagesFetched >= maxPages) return false
  const times = page.filter((tx) => tx.status.confirmed && tx.status.block_time).map((tx) => (tx.status.block_time ?? 0) * 1000)
  if (times.length === 0) return false
  return Math.min(...times) > cutoffMs
}

/** The pagination cursor: the oldest confirmed txid of a page. */
export function pageCursor(page: MempoolTx[]): string | undefined {
  for (let i = page.length - 1; i >= 0; i--) if (page[i].status.confirmed) return page[i].txid
  return undefined
}
