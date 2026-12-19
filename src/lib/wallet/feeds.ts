// Wallet feed policy and async loaders: full address selection, paged
// activity history, the orchestrated refresh, per-source aggregation,
// cost-basis FX conversion and spot candle periods. Pure TypeScript with
// injected fetchers, so tests run without React or the network.

import type { Candle } from "@/lib/candles"
import type { AddressStats, Spot, SpotCurrency } from "@/lib/mempool"
import {
  activityFromTxs,
  mergeActivity,
  pageCursor,
  type ActivityEntry,
  type MempoolTx,
} from "@/lib/btc/activity"
import { computePnl, priceLookup, type PnlResult, type Utxo } from "@/lib/btc/pnl"
import {
  allocation,
  priceFor,
  sumSources,
  type AllocationRow,
  type PortfolioTotals,
  type SourceInput,
} from "@/lib/btc/portfolio"
import { addressesOf, watchedAddresses, type VaultSource, type VaultState } from "@/lib/vault"
import { claimSourceAddresses, prorateInvestedOverrides } from "@/lib/wallet/sources"

export type Fees = { fastest: number; halfHour: number; hour: number; mempoolCount: number | null }

export type FeedStatus = "loading" | "ready" | "failed"
export type WalletStatus = "idle" | "loading" | "ready" | "error"

export type FeedCoverage = { used: number; total: number }

export const DAY_MS = 86_400_000
/** Safety cap for full-history pagination, so a broken cursor can't loop forever. */
export const HISTORY_MAX_PAGES = 500
/** How many addresses' feed requests are in flight at once. */
export const FEED_CONCURRENCY = 6
/** Core requests (spot, stats, history) share this timeout budget. */
export const REFRESH_TIMEOUT_MS = 15_000
/** Fees, UTXOs and fully paginated activity get a longer budget. */
export const FEED_TIMEOUT_MS = 90_000
export const REFRESH_ERROR_MESSAGE =
  "Couldn't refresh the wallet. Check your connection and try again."

/**
 * All enabled watched addresses in deterministic vault/source order: explicit
 * addresses and extkey receipts together, de-duplicated.
 */
export function selectFeedAddresses(vault: VaultState): string[] {
  return watchedAddresses(vault)
}

/** How many watched addresses are actually queried out of all enabled addresses. */
export function feedCoverageFor(
  vault: VaultState,
  feedAddresses: readonly string[] = selectFeedAddresses(vault),
): FeedCoverage {
  return { used: feedAddresses.length, total: watchedAddresses(vault).length }
}

export type AddressHistory = { txs: MempoolTx[]; failed: boolean }
export type PageFetcher = (
  address: string,
  after: string | undefined,
  signal: AbortSignal,
) => Promise<MempoolTx[]>

export type AddressHistoryOptions = {
  /** Safety cap on pages fetched for one address; defaults to HISTORY_MAX_PAGES. */
  maxPages?: number
}

/**
 * An address's full history, paged until the page is empty, has no confirmed
 * cursor, or the cursor repeats (or the safety page cap is hit). `failed` is
 * only set when the first page produced nothing at all: a later page failing
 * is a partial read.
 */
export async function loadAddressHistory(
  address: string,
  signal: AbortSignal,
  fetchPage: PageFetcher,
  options: AddressHistoryOptions = {},
): Promise<AddressHistory> {
  const maxPages = options.maxPages ?? HISTORY_MAX_PAGES
  const txs: MempoolTx[] = []
  let failed = false
  let after: string | undefined
  for (let page = 0; page < maxPages; page++) {
    const batch = await fetchPage(address, after, signal).catch(() => null)
    if (batch === null) {
      if (txs.length === 0) failed = true
      break
    }
    if (batch.length === 0) break
    txs.push(...batch)
    const cursor = pageCursor(batch)
    if (!cursor || cursor === after) break
    after = cursor
  }
  return { txs, failed }
}

/** Null fees means loading on first paint, unavailable after a failed fetch. */
export function deriveFeesStatus(fees: Fees | null, addressCount: number): FeedStatus {
  return fees ? "ready" : addressCount === 0 ? "ready" : "failed"
}

/**
 * UTXO and activity feeds succeed when there is nothing to ask for, or when at
 * least one address answered. Only every address failing is a failed feed.
 */
export function derivePartialStatus(failures: readonly boolean[], addressCount: number): FeedStatus {
  return addressCount === 0 || failures.some((failed) => !failed) ? "ready" : "failed"
}

/** Sum an extkey's scanned addresses (or an address's own stats) into one row. */
export function aggregateSource(
  source: VaultSource,
  stats: Record<string, AddressStats | undefined>,
  addresses: readonly string[] = addressesOf(source),
): AddressStats | undefined {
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

export type PortfolioSummary = { totals: PortfolioTotals; allocationRows: AllocationRow[] }

/** Sum every enabled source's owned addresses (extkey receipts aggregated) into totals and shares. */
export function computePortfolio(
  vault: VaultState,
  stats: Record<string, AddressStats | undefined>,
): PortfolioSummary {
  const owners = claimSourceAddresses(vault.sources)
  const inputs: SourceInput[] = vault.sources
    .filter((source) => source.enabled)
    .map((source) => ({
      descriptor: source.descriptor,
      label: source.label,
      stats: aggregateSource(
        source,
        stats,
        addressesOf(source).filter((address) => owners.get(address) === source.id),
      ),
    }))
  const totals = sumSources(inputs)
  return { totals, allocationRows: allocation(totals) }
}

/**
 * Manual cost basis per address, converted from the currency it was entered in
 * to the display currency at today's spot ratio (an FX approximation) and
 * prorated across an extkey's addresses by their UTXO values. Falls back to
 * the stored amount when rates are missing.
 */
export function costOverrides(
  sources: readonly VaultSource[],
  spot: Spot | null,
  currency: SpotCurrency,
  utxos: readonly Utxo[],
): Record<string, number> {
  return prorateInvestedOverrides(sources, spot, currency, utxos)
}

export function computeWalletPnl(
  utxos: Utxo[],
  history: Array<[number, number]>,
  spot: Spot | null,
  currency: SpotCurrency,
  overrides: Record<string, number>,
): PnlResult {
  const price = spot ? priceFor(spot, currency) : 0
  return computePnl(utxos, priceLookup(history), price, overrides)
}

export type CandleSpec = { value: string; granularity: number; limit: number; windowMs: number }

/** Spot periods → Coinbase granularity (s) + candle count. ALL asks for the
    full daily history Coinbase serves (up to 5000 candles). */
export const SPOT_CANDLE_SPECS: readonly CandleSpec[] = [
  { value: "1D", granularity: 3600, limit: 24, windowMs: DAY_MS },
  { value: "1W", granularity: 21600, limit: 28, windowMs: 7 * DAY_MS },
  { value: "1M", granularity: 86400, limit: 30, windowMs: 30 * DAY_MS },
  { value: "1Y", granularity: 86400, limit: 365, windowMs: 365 * DAY_MS },
  { value: "ALL", granularity: 86400, limit: 5000, windowMs: 20 * 365 * DAY_MS },
]

export type CandlesFetcher = (
  currency: SpotCurrency,
  granularity: number,
  limit: number,
  signal: AbortSignal,
) => Promise<{ candles: Candle[] }>

/**
 * Real OHLC per period for one currency. Individual periods fail soft (the
 * tile falls back to body-only candles), and an aborted load resolves to an
 * empty map so a currency switch can never publish stale candles.
 */
export async function loadSpotCandles(
  currency: SpotCurrency,
  signal: AbortSignal,
  fetchCandles: CandlesFetcher,
  specs: readonly CandleSpec[] = SPOT_CANDLE_SPECS,
): Promise<Record<string, Candle[]>> {
  const entries = await Promise.all(
    specs.map((spec) =>
      fetchCandles(currency, spec.granularity, spec.limit, signal)
        .then((res) => [spec.value, res.candles] as const)
        .catch(() => null),
    ),
  )
  if (signal.aborted) return {}
  const out: Record<string, Candle[]> = {}
  for (const entry of entries) if (entry) out[entry[0]] = entry[1]
  return out
}

export type WalletFetchers = {
  fetchSpot: (signal: AbortSignal) => Promise<Spot>
  fetchAddressStats: (
    addresses: string[],
    signal?: AbortSignal,
  ) => Promise<Record<string, AddressStats | undefined>>
  fetchHistory: (
    currency: SpotCurrency,
    signal?: AbortSignal,
  ) => Promise<{ series: Array<[number, number]> }>
  fetchFees: (signal: AbortSignal) => Promise<Fees | null>
  fetchAddressUtxos: (address: string, signal: AbortSignal) => Promise<Utxo[]>
  fetchAddressTxs: PageFetcher
}

export type RefreshUpdate =
  | { type: "status"; status: WalletStatus; error: string | null }
  | { type: "spot"; spot: Spot }
  | { type: "stats"; stats: Record<string, AddressStats | undefined> }
  | { type: "history"; history: Array<[number, number]> }
  | { type: "fees"; fees: Fees | null; status: FeedStatus }
  | { type: "utxos"; utxos: Utxo[]; status: FeedStatus }
  | { type: "activity"; activity: ActivityEntry[]; status: FeedStatus }

export type RefreshInput = {
  vault: VaultState
  fetchers: WalletFetchers
  onUpdate: (update: RefreshUpdate) => void
  /** Current status before the run starts: ready stays ready while refreshing. */
  currentStatus?: WalletStatus
  timeoutMs?: number
  feedTimeoutMs?: number
}

export type RefreshHandle = {
  promise: Promise<void>
  cancel: () => void
}

/** Run workers over items with at most `limit` in flight, preserving result order. */
async function mapBounded<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++
      if (index >= items.length) return
      out[index] = await worker(items[index], index)
    }
  })
  await Promise.all(workers)
  return out
}

/**
 * One refresh run: balances first (spot, stats, history) so the tiles can
 * mount ready, then fees, UTXOs and activity in parallel. Core requests share
 * the short timeout budget; paginated feeds get a longer one. Every update is
 * gated on cancellation, so a late response after cancel never writes state.
 */
export function startRefresh(input: RefreshInput): RefreshHandle {
  const { vault, fetchers, onUpdate } = input
  const lifetime = new AbortController()
  let cancelled = false
  const emit = (update: RefreshUpdate) => {
    if (!cancelled) onUpdate(update)
  }
  const timeoutMs = input.timeoutMs ?? REFRESH_TIMEOUT_MS
  const feedTimeoutMs = input.feedTimeoutMs ?? FEED_TIMEOUT_MS
  const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(timeoutMs)])
  const feedSignal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(feedTimeoutMs)])
  const addresses = watchedAddresses(vault)
  const feedAddresses = selectFeedAddresses(vault)
  const currency = vault.currency

  const run = async () => {
    emit({
      type: "status",
      status: input.currentStatus === "ready" ? "ready" : "loading",
      error: null,
    })
    try {
      const spotNow = await fetchers.fetchSpot(signal)
      if (cancelled) return
      emit({ type: "spot", spot: spotNow })

      let statsNow: Record<string, AddressStats | undefined> = {}
      if (addresses.length > 0) {
        statsNow = await fetchers.fetchAddressStats(addresses, signal)
        if (cancelled) return
        emit({ type: "stats", stats: statsNow })
      } else {
        emit({ type: "stats", stats: {} })
      }

      // History joins the first paint: the tiles' entrance animations count from
      // zero, so they must mount with the real series already in state.
      const historyNow = await fetchers.fetchHistory(currency, signal).catch(() => null)
      if (cancelled) return
      if (historyNow && historyNow.series.length > 0) emit({ type: "history", history: historyNow.series })
      emit({ type: "status", status: "ready", error: null })

      // Feeds and fees may be slow or fail: they never block the balances.
      const [feesNow, utxoLists, txLists] = await Promise.all([
        fetchers.fetchFees(feedSignal).catch(() => null),
        mapBounded(feedAddresses, FEED_CONCURRENCY, async (address) => {
          const list = await fetchers.fetchAddressUtxos(address, feedSignal).catch(() => null)
          return { list: list ?? [], failed: list === null }
        }),
        mapBounded(feedAddresses, FEED_CONCURRENCY, (address) =>
          loadAddressHistory(address, feedSignal, fetchers.fetchAddressTxs),
        ),
      ])
      if (cancelled) return
      emit({ type: "fees", fees: feesNow, status: deriveFeesStatus(feesNow, feedAddresses.length) })
      emit({
        type: "utxos",
        utxos: utxoLists.flatMap((entry, index) =>
          entry.list.map((utxo) => ({ ...utxo, address: feedAddresses[index] })),
        ),
        status: derivePartialStatus(
          utxoLists.map((entry) => entry.failed),
          feedAddresses.length,
        ),
      })
      emit({
        type: "activity",
        activity: mergeActivity(
          txLists.map((history, index) => activityFromTxs(feedAddresses[index], history.txs)),
        ),
        status: derivePartialStatus(
          txLists.map((history) => history.failed),
          feedAddresses.length,
        ),
      })
    } catch {
      if (cancelled) return
      emit({ type: "status", status: "error", error: REFRESH_ERROR_MESSAGE })
    }
  }

  return {
    promise: run(),
    cancel: () => {
      cancelled = true
      lifetime.abort()
    },
  }
}

export type RefreshController = {
  /** Cancel any run in flight, then start a fresh one. Never overlaps. */
  start: (input: Omit<RefreshInput, "onUpdate">) => RefreshHandle
  cancel: () => void
  readonly active: boolean
}

/** Serialises refresh runs: a new run cancels the previous one first. */
export function createRefreshController(onUpdate: (update: RefreshUpdate) => void): RefreshController {
  let active: RefreshHandle | null = null
  const stop = () => {
    const current = active
    active = null
    current?.cancel()
  }
  return {
    start(input) {
      stop()
      const inner = startRefresh({ ...input, onUpdate })
      const handle: RefreshHandle = {
        promise: inner.promise,
        cancel: () => {
          if (active === handle) active = null
          inner.cancel()
        },
      }
      active = handle
      void inner.promise.finally(() => {
        if (active === handle) active = null
      })
      return handle
    },
    cancel: stop,
    get active() {
      return active !== null
    },
  }
}
