"use client"

// Thin React glue around the wallet feed policy in lib/wallet: the Vault,
// cancellable refresh runs, spot candles and the context the tiles consume.
// Feed selection, paging, aggregation and loaders live in lib/wallet/feeds.

import * as React from "react"
import type { AddressStats, Spot, SpotCurrency } from "@/lib/mempool"
import { fetchAddressStats } from "@/lib/api"
import type { ActivityEntry } from "@/lib/btc/activity"
import type { Candle } from "@/lib/candles"
import { validateDescriptor } from "@/lib/btc/descriptor"
import { formatCount, plural } from "@/lib/locale"
import { runGapScan } from "@/lib/btc/gap-scan"
import { saveHdCache } from "@/lib/btc/scan-cache"
import type { PnlResult, Utxo } from "@/lib/btc/pnl"
import type { AllocationRow, PortfolioTotals } from "@/lib/btc/portfolio"
import {
  loadVault,
  newSourceId,
  removeSource,
  renameSource as renameVaultSource,
  restoreSource as restoreVaultSource,
  saveVault,
  setCurrency as setVaultCurrency,
  setInvested as setSourceInvested,
  shortLabel,
  toggleSource,
  upsertSource,
  type Invested,
  type VaultSource,
  type VaultState,
} from "@/lib/vault"
import {
  computePortfolio,
  computeWalletPnl,
  costOverrides,
  createRefreshController,
  feedCoverageFor,
  loadSpotCandles,
  selectFeedAddresses,
  type Fees,
  type FeedStatus,
  type RefreshUpdate,
  type WalletStatus,
} from "@/lib/wallet/feeds"
import { httpCandlesFetcher, httpWalletFetchers } from "@/lib/wallet/fetchers"
import { findOverlappingSource } from "@/lib/wallet/sources"

export type { Fees, FeedStatus, WalletStatus } from "@/lib/wallet/feeds"

export type WalletApi = {
  vault: VaultState
  currency: SpotCurrency
  portfolio: {
    totals: PortfolioTotals
    allocationRows: AllocationRow[]
    pnl: PnlResult
  }
  feeds: {
    spot: Spot | null
    fees: Fees | null
    /** Null fees means loading on first paint, unavailable after a failed fetch. */
    feesStatus: FeedStatus
    utxos: Utxo[]
    /** Same contract as activityStatus, for the UTXO feed. */
    utxoStatus: FeedStatus
    activity: ActivityEntry[]
    /** Whether the transaction feed answered: loading on first paint, failed when every address request failed. */
    activityStatus: FeedStatus
    history: Array<[number, number]>
    /** Real OHLC per spot period for the current currency; empty while loading or unsupported. */
    spotCandles: Record<string, Candle[]>
    /** Feeds: how many watched addresses are actually queried out of all enabled addresses. */
    feedCoverage: { used: number; total: number }
    status: WalletStatus
    error: string | null
  }
  actions: {
    /** `label` is the optional name typed in the add form; the generated label wins when it is blank. */
    addSource: (raw: string, label?: string) => Promise<{ ok: true } | { ok: false; error: string }>
    forgetSource: (id: string) => void
    restoreSource: (source: VaultSource, index: number) => void
    renameSource: (id: string, label: string) => void
    flipSource: (id: string) => void
    setInvested: (id: string, invested: Invested | null) => void
    pickCurrency: (currency: SpotCurrency) => void
    refresh: () => void
  }
  scanning: string | null
}

/** Exported so a loading sample can render the real tiles against fixed data. */
export const WalletContext = React.createContext<WalletApi | null>(null)

export function useWallet(): WalletApi {
  const ctx = React.useContext(WalletContext)
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>")
  return ctx
}

const NO_CANDLES: Record<string, Candle[]> = {}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [vault, setVault] = React.useState<VaultState>(() => loadVault())
  const [spot, setSpot] = React.useState<Spot | null>(null)
  const [stats, setStats] = React.useState<Record<string, AddressStats | undefined>>({})
  const [utxos, setUtxos] = React.useState<Utxo[]>([])
  const [activity, setActivity] = React.useState<ActivityEntry[]>([])
  const [activityStatus, setActivityStatus] = React.useState<FeedStatus>("loading")
  const [utxoStatus, setUtxoStatus] = React.useState<FeedStatus>("loading")
  const [feesStatus, setFeesStatus] = React.useState<FeedStatus>("loading")
  const [history, setHistory] = React.useState<Array<[number, number]>>([])
  const [fees, setFees] = React.useState<Fees | null>(null)
  const [spotCandleState, setSpotCandleState] = React.useState<{
    currency: SpotCurrency
    candles: Record<string, Candle[]>
  } | null>(null)
  const [status, setStatus] = React.useState<WalletStatus>("idle")
  const [scanning, setScanning] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => saveVault(vault), [vault])

  const applyUpdate = React.useCallback((update: RefreshUpdate) => {
    switch (update.type) {
      case "status":
        setStatus(update.status)
        setError(update.error)
        break
      case "spot":
        setSpot(update.spot)
        break
      case "stats":
        setStats(update.stats)
        break
      case "history":
        setHistory(update.history)
        break
      case "fees":
        setFees(update.fees)
        setFeesStatus(update.status)
        break
      case "utxos":
        setUtxos(update.utxos)
        setUtxoStatus(update.status)
        break
      case "activity":
        setActivity(update.activity)
        setActivityStatus(update.status)
        break
    }
  }, [])

  const [controller] = React.useState(() => createRefreshController(applyUpdate))

  const currency = vault.currency
  const feedAddresses = React.useMemo(() => selectFeedAddresses(vault), [vault])
  const feedCoverage = React.useMemo(
    () => feedCoverageFor(vault, feedAddresses),
    [vault, feedAddresses],
  )

  // Keep the poll interval out of a feedback loop: the delay follows the latest
  // status through a ref, so refresh()'s own setStatus cannot restart the timer.
  const statusRef = React.useRef(status)
  React.useEffect(() => {
    statusRef.current = status
  }, [status])

  const refresh = React.useCallback(() => {
    if (typeof document !== "undefined" && document.hidden) return
    controller.start({ vault, fetchers: httpWalletFetchers, currentStatus: statusRef.current })
  }, [controller, vault])

  React.useEffect(() => {
    let cancelled = false
    let timer = 0
    refresh()
    const loop = () => {
      if (cancelled) return
      const delay = statusRef.current === "error" ? 15_000 : 60_000
      timer = window.setTimeout(() => {
        if (cancelled) return
        // A slow refresh still owns the controller: don't cancel it on a poll tick.
        if (!controller.active) refresh()
        loop()
      }, delay)
    }
    loop()
    const onVisible = () => {
      if (!cancelled && !document.hidden) refresh()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      controller.cancel()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [controller, refresh])

  // Candle periods follow the display currency. State is keyed by currency and
  // cleared before each fetch, so old candles never render under new labels.
  const hasSpot = spot !== null
  React.useEffect(() => {
    setSpotCandleState(null)
    if (!hasSpot) return
    const abort = new AbortController()
    void loadSpotCandles(currency, abort.signal, httpCandlesFetcher).then((candles) => {
      if (!abort.signal.aborted) setSpotCandleState({ currency, candles })
    })
    return () => abort.abort()
  }, [currency, hasSpot])

  const spotCandles =
    spotCandleState && spotCandleState.currency === currency ? spotCandleState.candles : NO_CANDLES

  const addSource = React.useCallback(
    async (raw: string, label?: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const descriptor = validateDescriptor(raw)
      if (descriptor.kind === "error") return { ok: false, error: descriptor.reason }
      const customLabel = label?.trim().slice(0, 32)
      if (descriptor.kind === "address") {
        const overlap = findOverlappingSource(vault.sources, [descriptor.address], descriptor.address)
        if (overlap) return { ok: false, error: `This address is already tracked by ${overlap.label}.` }
        const source: VaultSource = {
          id: newSourceId(),
          descriptor: descriptor.address,
          kind: "address",
          label: customLabel || shortLabel(descriptor.address),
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
        const overlap = findOverlappingSource(
          vault.sources,
          scan.activeAddresses.map((address) => address.address),
          descriptor.extkey,
        )
        if (overlap) {
          return {
            ok: false,
            error: `This wallet overlaps ${overlap.label}. Remove one source or keep them separate.`,
          }
        }
        saveHdCache(descriptor.extkey, scan)
        const source: VaultSource = {
          id: newSourceId(),
          descriptor: descriptor.extkey,
          kind: "extkey",
          keyType: descriptor.key,
          label: customLabel || `${isDescriptor ? standard : descriptor.key} ${shortLabel(descriptor.extkey)}`,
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
    [vault],
  )

  const forgetSource = React.useCallback((id: string) => setVault((state) => removeSource(state, id)), [])
  const restoreSource = React.useCallback(
    (source: VaultSource, index: number) => setVault((state) => restoreVaultSource(state, source, index)),
    [],
  )
  const renameSource = React.useCallback(
    (id: string, label: string) => setVault((state) => renameVaultSource(state, id, label)),
    [],
  )
  const flipSource = React.useCallback((id: string) => setVault((state) => toggleSource(state, id)), [])
  const setInvested = React.useCallback(
    (id: string, invested: Invested | null) => setVault((state) => setSourceInvested(state, id, invested)),
    [],
  )
  const pickCurrency = React.useCallback((next: SpotCurrency) => setVault((state) => setVaultCurrency(state, next)), [])

  const portfolio = React.useMemo(() => {
    const summary = computePortfolio(vault, stats)
    const overrides = costOverrides(vault.sources, spot, currency, utxos)
    const pnl = computeWalletPnl(utxos, history, spot, currency, overrides)
    return { totals: summary.totals, allocationRows: summary.allocationRows, pnl }
  }, [vault, stats, spot, currency, utxos, history])

  const value: WalletApi = {
    vault,
    currency,
    portfolio,
    feeds: {
      spot,
      fees,
      feesStatus,
      utxos,
      utxoStatus,
      activity,
      activityStatus,
      history,
      spotCandles,
      feedCoverage,
      status,
      error,
    },
    actions: {
      addSource,
      forgetSource,
      restoreSource,
      renameSource,
      flipSource,
      setInvested,
      pickCurrency,
      refresh,
    },
    scanning,
  }

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export { shortLabel }
export type { SpotCurrency }
