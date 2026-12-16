"use client"

// Wallet state for the single page: the Vault, the live feeds, and every derived
// number the tiles show. Providers stay dumb components; all math lives in lib/.

import * as React from "react"
import type { AddressStats, Spot, SpotCurrency } from "@/lib/mempool"
import {
  fetchAddressStats,
  fetchAddressTxs,
  fetchAddressUtxos,
  fetchHistory,
  fetchSpot,
} from "@/lib/api"
import { ACTIVITY_MAX_PAGES, activityFromTxs, mergeActivity, needsOlderPage, pageCursor, type ActivityEntry, type MempoolTx } from "@/lib/btc/activity"
import { validateDescriptor } from "@/lib/btc/descriptor"
import { formatCount, plural } from "@/lib/locale"
import { runGapScan } from "@/lib/btc/gap-scan"
import { saveHdCache } from "@/lib/btc/scan-cache"
import { computePnl, priceLookup, type PnlResult, type Utxo } from "@/lib/btc/pnl"
import {
  allocation,
  priceFor,
  satsToFiat,
  sumSources,
  type AllocationRow,
  type PortfolioTotals,
  type SourceInput,
} from "@/lib/btc/portfolio"
import {
  addressesOf,
  loadVault,
  newSourceId,
  removeSource,
  saveVault,
  setCurrency as setVaultCurrency,
  setInvested as setSourceInvested,
  shortLabel,
  toggleSource,
  upsertSource,
  watchedAddresses,
  type Invested,
  type VaultSource,
  type VaultState,
} from "@/lib/vault"

export type Fees = { fastest: number; halfHour: number; hour: number; mempoolCount: number | null }

const DAY = 86_400_000
/** How far back activity is paged: a bit over a year, so Flows can cover 365 days. */
const ACTIVITY_WINDOW_MS = 400 * DAY

/**
 * An address's history, paged until the window is covered (or the per-address
 * page cap), so a year of Flows costs a handful of edge-cached calls instead of
 * unbounded pagination on a busy wallet. `failed` is only set when the first
 * page produced nothing at all: a later page failing is a partial read.
 */
async function addressHistory(address: string, signal: AbortSignal): Promise<{ txs: MempoolTx[]; failed: boolean }> {
  const cutoff = Date.now() - ACTIVITY_WINDOW_MS
  const txs: MempoolTx[] = []
  let failed = false
  let after: string | undefined
  for (let page = 0; page < ACTIVITY_MAX_PAGES; page++) {
    const batch = await fetchAddressTxs<MempoolTx[]>(address, after, signal).catch(() => null)
    if (batch === null) {
      if (txs.length === 0) failed = true
      break
    }
    txs.push(...batch)
    if (!needsOlderPage(batch, cutoff, page + 1, ACTIVITY_MAX_PAGES)) break
    const cursor = pageCursor(batch)
    if (!cursor || cursor === after) break
    after = cursor
  }
  return { txs, failed }
}

export type WalletApi = {
  vault: VaultState
  currency: SpotCurrency
  spot: Spot | null
  totals: PortfolioTotals
  allocationRows: AllocationRow[]
  pnl: PnlResult
  activity: ActivityEntry[]
  /** Whether the transaction feed answered: loading on first paint, failed when every address request failed. */
  activityStatus: "loading" | "ready" | "failed"
  utxos: Utxo[]
  /** Same contract as activityStatus, for the UTXO feed. */
  utxoStatus: "loading" | "ready" | "failed"
  fees: Fees | null
  /** Null fees means loading on first paint, unavailable after a failed fetch. */
  feesStatus: "loading" | "ready" | "failed"
  /** Bounded feeds: how many watched addresses are actually queried (max 12). */
  feedCoverage: { used: number; total: number }
  history: Array<[number, number]>
  status: "idle" | "loading" | "ready" | "error"
  scanning: string | null
  error: string | null
  addSource: (raw: string) => Promise<{ ok: true } | { ok: false; error: string }>
  forgetSource: (id: string) => void
  flipSource: (id: string) => void
  setInvested: (id: string, invested: Invested | null) => void
  pickCurrency: (currency: SpotCurrency) => void
  refresh: () => void
}

/** Exported so a loading sample can render the real tiles against fixed data. */
export const WalletContext = React.createContext<WalletApi | null>(null)

export function useWallet(): WalletApi {
  const ctx = React.useContext(WalletContext)
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>")
  return ctx
}

/** Sum an extkey's scanned addresses (or an address's own stats) into one row. */
function aggregate(source: VaultSource, stats: Record<string, AddressStats | undefined>): AddressStats | undefined {
  const addresses =
    source.kind === "address" ? [source.descriptor] : (source.receipts ?? []).map((receipt) => receipt.address)
  let found = false
  const chain = { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 }
  const mempool = { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 }
  for (const address of addresses) {
    const entry = stats[address]
    if (!entry) continue
    found = true
    chain.tx_count += entry.chain_stats.tx_count
    chain.funded_txo_sum += entry.chain_stats.funded_txo_sum
    chain.spent_txo_sum += entry.chain_stats.spent_txo_sum
    mempool.tx_count += entry.mempool_stats.tx_count
    mempool.funded_txo_sum += entry.mempool_stats.funded_txo_sum
    mempool.spent_txo_sum += entry.mempool_stats.spent_txo_sum
  }
  return found ? { address: source.descriptor, chain_stats: chain, mempool_stats: mempool } : undefined
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [vault, setVault] = React.useState<VaultState>(() => loadVault())
  const [spot, setSpot] = React.useState<Spot | null>(null)
  const [stats, setStats] = React.useState<Record<string, AddressStats | undefined>>({})
  const [utxos, setUtxos] = React.useState<Utxo[]>([])
  const [activity, setActivity] = React.useState<ActivityEntry[]>([])
  const [activityStatus, setActivityStatus] = React.useState<WalletApi["activityStatus"]>("loading")
  const [utxoStatus, setUtxoStatus] = React.useState<WalletApi["utxoStatus"]>("loading")
  const [feesStatus, setFeesStatus] = React.useState<WalletApi["feesStatus"]>("loading")
  const [history, setHistory] = React.useState<Array<[number, number]>>([])
  const [fees, setFees] = React.useState<Fees | null>(null)
  const [status, setStatus] = React.useState<WalletApi["status"]>("idle")
  const [scanning, setScanning] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => saveVault(vault), [vault])

  const addresses = React.useMemo(() => watchedAddresses(vault), [vault])
  const addressKey = addresses.join(",")
  const currency = vault.currency

  // Feeds cover explicit addresses first, then the most recent extkey receipts:
  // an xpub can resolve to dozens and mempool/Esplora bursts should stay bounded.
  const feedAddresses = React.useMemo(() => {
    const plain = vault.sources
      .filter((source) => source.enabled && source.kind === "address")
      .map((source) => source.descriptor)
    const receipts = vault.sources
      .filter((source) => source.enabled && source.kind === "extkey")
      .flatMap((source) => (source.receipts ?? []).map((receipt) => receipt.address))
    const fromExtkeys = receipts.slice(-Math.max(0, 12 - plain.length))
    return [...new Set([...plain, ...fromExtkeys])].slice(0, 12)
  }, [vault.sources])

  const feedCoverage = React.useMemo(
    () => ({ used: feedAddresses.length, total: addresses.length }),
    [feedAddresses.length, addresses.length],
  )

  const refresh = React.useCallback(() => {
    let alive = true
    const run = async () => {
      if (typeof document !== "undefined" && document.hidden) return
      setStatus((current) => (current === "ready" ? "ready" : "loading"))
      setError(null)
      try {
        const signal = AbortSignal.timeout(15_000)
        const spotNow = await fetchSpot(signal)
        if (!alive) return
        setSpot(spotNow)

        let statsNow: Record<string, AddressStats | undefined> = {}
        if (addresses.length > 0) {
          statsNow = await fetchAddressStats(addresses)
          if (!alive) return
          setStats(statsNow)
        } else {
          setStats({})
        }

        // History joins the first paint: the tiles' entrance animations count from
        // zero, so they must mount with the real series already in state.
        const historyNow = await fetchHistory(currency, signal).catch(() => null)
        if (!alive) return
        if (historyNow && historyNow.series.length > 0) setHistory(historyNow.series)
        setStatus("ready")

        // Feeds and fees may be slow or fail: they never block the balances.
        const [feesNow, utxoLists, txLists] = await Promise.all([
          fetch("/api/v1/market/fees", { signal })
            .then((res) => (res.ok ? (res.json() as Promise<Fees>) : null))
            .catch(() => null),
          Promise.all(
            feedAddresses.map(async (address) => {
              const list = await fetchAddressUtxos<Utxo[]>(address, signal).catch(() => null)
              return { list: list ?? [], failed: list === null }
            }),
          ),
          Promise.all(feedAddresses.map((address) => addressHistory(address, signal))),
        ])
        if (!alive) return
        setFees(feesNow)
        setFeesStatus(feesNow ? "ready" : feedAddresses.length === 0 ? "ready" : "failed")
        setUtxos(utxoLists.flatMap((entry, index) => entry.list.map((utxo) => ({ ...utxo, address: feedAddresses[index] }))))
        setUtxoStatus(
          feedAddresses.length === 0 || utxoLists.some((entry) => !entry.failed) ? "ready" : "failed",
        )
        setActivity(mergeActivity(txLists.map((history, index) => activityFromTxs(feedAddresses[index], history.txs))))
        setActivityStatus(feedAddresses.length === 0 || txLists.some((history) => !history.failed) ? "ready" : "failed")
      } catch {
        if (!alive) return
        setError("Couldn't refresh the wallet. Check your connection and try again.")
        setStatus("error")
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [addressKey, currency, feedAddresses])

  // Keep the poll interval out of a feedback loop: the delay follows the latest
  // status through a ref, so refresh()'s own setStatus cannot restart the timer.
  const statusRef = React.useRef(status)
  React.useEffect(() => {
    statusRef.current = status
  }, [status])

  React.useEffect(() => {
    let cancelled = false
    let timer = 0
    const cancel = refresh()
    const loop = () => {
      if (cancelled) return
      const delay = statusRef.current === "error" ? 15_000 : 60_000
      timer = window.setTimeout(() => {
        void refresh()
        loop()
      }, delay)
    }
    loop()
    const onVisible = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      cancel()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [refresh])

  const addSource = React.useCallback(
    async (raw: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const descriptor = validateDescriptor(raw)
      if (descriptor.kind === "error") return { ok: false, error: descriptor.reason }
      if (descriptor.kind === "address") {
        const source: VaultSource = {
          id: newSourceId(),
          descriptor: descriptor.address,
          kind: "address",
          label: shortLabel(descriptor.address),
          enabled: true,
          addedAt: Date.now(),
          standard: descriptor.script,
        }
        setVault((state) => upsertSource(state, source))
        return { ok: true }
      }

      const isDescriptor = descriptor.kind === "descriptor"
      const standard = isDescriptor ? descriptor.standard : undefined
      setScanning(
        isDescriptor
          ? `Scanning the descriptor (${standard})…`
          : "Locking the extkey to its account type (BIP-84, 44, 49 or 86)…",
      )
      try {
        const scan = await runGapScan(
          descriptor.extkey,
          descriptor.key,
          (batch) => fetchAddressStats(batch),
          { standard },
          (checked, probed) =>
            setScanning(
              isDescriptor
                ? `Scanning the descriptor — ${formatCount(checked)} ${plural(checked, "address")} checked (${probed})…`
                : `Scanning the extkey — ${formatCount(checked)} ${plural(checked, "address")} checked (${probed})…`,
            ),
        )
        if (!scan || scan.activeAddresses.length === 0) {
          return {
            ok: false,
            error: isDescriptor
              ? `No activity found for this descriptor (${standard}).`
              : "No activity found for this extkey. It checked the BIP-84, 44, 49 and 86 account paths.",
          }
        }
        saveHdCache(descriptor.extkey, scan)
        const source: VaultSource = {
          id: newSourceId(),
          descriptor: descriptor.extkey,
          kind: "extkey",
          keyType: descriptor.key,
          label: `${isDescriptor ? standard : descriptor.key} ${shortLabel(descriptor.extkey)}`,
          enabled: true,
          addedAt: Date.now(),
          receipts: scan.activeAddresses,
          standard: scan.standard,
          nextReceiveAddress: scan.nextReceiveAddress,
          lastScannedAt: scan.lastScannedAt,
        }
        setVault((state) => upsertSource(state, source))
        return { ok: true }
      } catch {
        return { ok: false, error: "The scan could not finish. Check your connection and try again." }
      } finally {
        setScanning(null)
      }
    },
    [],
  )

  const forgetSource = React.useCallback((id: string) => setVault((state) => removeSource(state, id)), [])
  const flipSource = React.useCallback((id: string) => setVault((state) => toggleSource(state, id)), [])
  const setInvested = React.useCallback(
    (id: string, invested: Invested | null) => setVault((state) => setSourceInvested(state, id, invested)),
    [],
  )
  const pickCurrency = React.useCallback((next: SpotCurrency) => setVault((state) => setVaultCurrency(state, next)), [])

  const totals = React.useMemo<PortfolioTotals>(() => {
    const inputs: SourceInput[] = vault.sources
      .filter((source) => source.enabled)
      .map((source) => ({ descriptor: source.descriptor, label: source.label, stats: aggregate(source, stats) }))
    return sumSources(inputs)
  }, [vault.sources, stats])

  const allocationRows = React.useMemo(() => allocation(totals), [totals])

  // Manual cost basis per address, converted from the currency it was entered in
  // to the display currency at today's spot ratio (an FX approximation).
  const costOverrides = React.useMemo(() => {
    const out: Record<string, number> = {}
    const display = spot ? spot[currency] : null
    for (const source of vault.sources) {
      if (!source.enabled || !source.invested) continue
      const stored = spot ? spot[source.invested.currency] : null
      const rate = display && stored ? display / stored : 1
      for (const address of addressesOf(source)) out[address] = source.invested.fiat * rate
    }
    return out
  }, [vault.sources, spot, currency])

  const pnl = React.useMemo(() => {
    const price = spot ? priceFor(spot, currency) : 0
    return computePnl(utxos, priceLookup(history), price, costOverrides)
  }, [utxos, history, spot, currency, costOverrides])

  const value: WalletApi = {
    vault,
    currency,
    spot,
    totals,
    allocationRows,
    pnl,
    activity,
    activityStatus,
    utxos,
    utxoStatus,
    fees,
    feesStatus,
    feedCoverage,
    history,
    status,
    scanning,
    error,
    addSource,
    forgetSource,
    flipSource,
    setInvested,
    pickCurrency,
    refresh,
  }

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export { shortLabel }
export type { SpotCurrency }
