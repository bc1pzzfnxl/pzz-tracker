// Portfolio math: balances, valuation in any published currency, allocation shares.
// Pure functions only — feeds come from the Worker routes, formatting stays here.

import type { AddressStats, Spot, SpotCurrency } from "@/lib/mempool"
import { addressBalance } from "@/lib/mempool"
import { APP_LOCALE } from "@/lib/locale"

export const SATS_PER_BTC = 100_000_000

export type SourceInput = {
  descriptor: string
  label?: string
  stats?: AddressStats
  /** An xpub resolves to many addresses; its totals are summed before this module. */
  resolved?: boolean
}

export type SourceTotal = {
  descriptor: string
  label?: string
  confirmedSats: number
  pendingSats: number
}

export type PortfolioTotals = {
  confirmedSats: number
  pendingSats: number
  bySource: SourceTotal[]
}

export function sumSources(inputs: SourceInput[]): PortfolioTotals {
  const bySource = inputs.map((input) => {
    const { confirmedSats, pendingSats } = input.stats ? addressBalance(input.stats) : { confirmedSats: 0, pendingSats: 0 }
    return { descriptor: input.descriptor, label: input.label, confirmedSats, pendingSats }
  })
  return {
    confirmedSats: bySource.reduce((sum, s) => sum + s.confirmedSats, 0),
    pendingSats: bySource.reduce((sum, s) => sum + s.pendingSats, 0),
    bySource,
  }
}

export function btcFromSats(sats: number): number {
  return sats / SATS_PER_BTC
}

export function priceFor(spot: Spot, currency: SpotCurrency): number {
  return spot[currency]
}

export function satsToFiat(sats: number, pricePerBtc: number): number {
  return (sats / SATS_PER_BTC) * pricePerBtc
}

export type AllocationRow = { descriptor: string; label?: string; sats: number; share: number }

/** Per-Source share of the confirmed total, 0–100 with one decimal. */
export function allocation(totals: PortfolioTotals): AllocationRow[] {
  return totals.bySource.map((source) => ({
    descriptor: source.descriptor,
    label: source.label,
    sats: source.confirmedSats,
    share: totals.confirmedSats > 0 ? Math.round((source.confirmedSats / totals.confirmedSats) * 1000) / 10 : 0,
  }))
}

export function formatFiat(value: number, currency: SpotCurrency, locale = APP_LOCALE): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatBtc(sats: number, locale = APP_LOCALE): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 8, maximumFractionDigits: 8 }).format(btcFromSats(sats))
}

export function formatSats(sats: number, locale = APP_LOCALE): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(sats)
}
