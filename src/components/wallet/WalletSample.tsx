"use client"

// Fixed sample data for the wallet loading states. Skullet measures these
// renders into skeletons, so each sample runs the real tiles and charts against
// a plausible wallet instead of duplicating their layout by hand.

import * as React from "react"

import { BitcoinMark } from "./Tiles"
import { SpotCandles, type SpotPeriod } from "./charts/spot-candles"
import { WalletContext, type WalletApi } from "./WalletProvider"
import type { ActivityEntry } from "@/lib/btc/activity"
import { computePnl, priceLookup, type Utxo } from "@/lib/btc/pnl"
import { allocation, sumSources } from "@/lib/btc/portfolio"
import { candlesFor } from "@/lib/present"
import { APP_LOCALE } from "@/lib/locale"
import type { VaultSource } from "@/lib/vault"
import type { AddressStats } from "@/lib/mempool"

const DAY = 86_400_000
const NOW = Date.now()

/** 400 daily closes, so every range and the PnL window have points. */
const history: Array<[number, number]> = Array.from({ length: 400 }, (_, index) => {
  const time = NOW - (399 - index) * DAY
  const progress = index / 399
  const price = 42_000 + progress * 53_000 + Math.sin(index / 9) * 4_500 + Math.sin(index / 23) * 2_800
  return [time, Math.round(price * 100) / 100]
})
const price = history[history.length - 1][1]

const sources = [
  { id: "sample-cold", descriptor: "bc1qsamplecold0000000000000000000000000000", label: "Cold storage", sats: 13_000_000 },
  { id: "sample-main", descriptor: "bc1qsamplemain0000000000000000000000000000", label: "Main", sats: 4_200_000 },
  { id: "sample-earn", descriptor: "bc1qsampleearn0000000000000000000000000000", label: "Earnings", sats: 1_300_000 },
]

const statsByAddress: Record<string, AddressStats> = Object.fromEntries(
  sources.map((source) => [
    source.descriptor,
    {
      address: source.descriptor,
      chain_stats: { tx_count: 3, funded_txo_sum: source.sats, spent_txo_sum: 0 },
      mempool_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 },
    },
  ]),
)

const totals = sumSources(
  sources.map((source) => ({ descriptor: source.descriptor, label: source.label, stats: statsByAddress[source.descriptor] })),
)
const allocationRows = allocation(totals)

const secondsAgo = (days: number) => Math.floor((NOW - days * DAY) / 1000)
const utxos: Utxo[] = [
  { txid: "a".repeat(64), vout: 0, value: 8_000_000, status: { confirmed: true, block_time: secondsAgo(300) }, address: sources[0].descriptor },
  { txid: "b".repeat(64), vout: 1, value: 5_000_000, status: { confirmed: true, block_time: secondsAgo(180) }, address: sources[0].descriptor },
  { txid: "c".repeat(64), vout: 0, value: 4_200_000, status: { confirmed: true, block_time: secondsAgo(120) }, address: sources[1].descriptor },
  { txid: "d".repeat(64), vout: 1, value: 800_000, status: { confirmed: true, block_time: secondsAgo(45) }, address: sources[2].descriptor },
  { txid: "e".repeat(64), vout: 0, value: 500_000, status: { confirmed: true, block_time: secondsAgo(12) }, address: sources[2].descriptor },
]
const pnl = computePnl(utxos, priceLookup(history), price)

const activity: ActivityEntry[] = [
  { txid: "1".repeat(64), direction: "in", netSats: 500_000, timeMs: NOW - 2 * DAY, pending: false },
  { txid: "2".repeat(64), direction: "out", netSats: -120_000, timeMs: NOW - 9 * DAY, pending: false },
  { txid: "3".repeat(64), direction: "in", netSats: 800_000, timeMs: NOW - 21 * DAY, pending: false },
  { txid: "4".repeat(64), direction: "in", netSats: 1_200_000, timeMs: NOW - 48 * DAY, pending: false },
  { txid: "5".repeat(64), direction: "out", netSats: -90_000, timeMs: NOW - 75 * DAY, pending: false },
  { txid: "6".repeat(64), direction: "in", netSats: 2_500_000, timeMs: NOW - 140 * DAY, pending: false },
]

const vaultSources: VaultSource[] = sources.map((source, index) => ({
  id: source.id,
  descriptor: source.descriptor,
  kind: "address",
  label: source.label,
  enabled: true,
  addedAt: NOW - index * DAY,
}))

const NOOP = () => {}

const SAMPLE_WALLET: WalletApi = {
  vault: { version: 1, currency: "USD", sources: vaultSources },
  currency: "USD",
  portfolio: { totals, allocationRows, pnl },
  feeds: {
    spot: {
      time: NOW,
      USD: price,
      EUR: Math.round(price * 92) / 100,
      GBP: Math.round(price * 79) / 100,
      CAD: Math.round(price * 136) / 100,
      CHF: Math.round(price * 88) / 100,
      AUD: Math.round(price * 152) / 100,
      JPY: Math.round(price * 150),
    },
    fees: { fastest: 12, halfHour: 8, hour: 5, mempoolCount: 42_000 },
    feesStatus: "ready",
    utxos,
    utxoStatus: "ready",
    activity,
    activityStatus: "ready",
    history,
    spotCandles: {},
    feedCoverage: { used: vaultSources.length, total: vaultSources.length },
    status: "ready",
    error: null,
  },
  actions: {
    addSource: async () => ({ ok: true }),
    forgetSource: NOOP,
    restoreSource: NOOP,
    renameSource: NOOP,
    flipSource: NOOP,
    setInvested: NOOP,
    pickCurrency: NOOP,
    refresh: NOOP,
  },
  scanning: null,
}

/** Renders `children` against the fixed sample wallet instead of live state. */
export function SampleWallet({ children }: { children: React.ReactNode }) {
  return <WalletContext.Provider value={SAMPLE_WALLET}>{children}</WalletContext.Provider>
}

const periods: SpotPeriod[] = [
  { value: "1D", label: "1D", candles: candlesFor(history, DAY) },
  { value: "1W", label: "1W", candles: candlesFor(history, 7 * DAY) },
  { value: "1M", label: "1M", candles: candlesFor(history, 30 * DAY) },
  { value: "1Y", label: "1Y", candles: candlesFor(history, 365 * DAY) },
  { value: "ALL", label: "All", candles: candlesFor(history, 20 * 365 * DAY) },
]

/**
 * The spot tile's sample. It draws the same chart directly instead of through
 * `SpotTile`, so the hidden sample never fires the candle feed.
 */
export function SampleSpotTile() {
  return (
    <SpotCandles
      className="h-full"
      title="Bitcoin"
      icon={<BitcoinMark />}
      symbol="BTC"
      periods={periods}
      period="1M"
      markers={[]}
      stats={[{ label: "Spot", value: price, change: 420, changeLabel: "24 h change", color: "var(--data)" }]}
      currency="USD"
      locale={APP_LOCALE}
    />
  )
}
