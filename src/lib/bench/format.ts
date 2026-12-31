// Display formatters for the bench. Named wrappers over the one cached seam in
// chart-format so the hero, the ledger and the grid can never disagree about a
// sign again: zero is never a "win", tiny values keep their sign, and
// non-finite stats read as unavailable, not 0.

import { formatCurrency, formatNumber, formatPercent, formatSignedPercent } from "@/lib/chart-format"

export { formatSats } from "@/lib/chart-format"

export function formatUsd(v: number): string {
  if (!Number.isFinite(v)) return "—"
  const dp = v !== 0 && Math.abs(v) < 100 ? 2 : 0
  return formatCurrency(v, { currency: "USD", maximumFractionDigits: dp })
}

/** Dollars with an explicit sign, for gaps: a zero must not read as a gain. */
export function formatSignedUsd(v: number): string {
  if (!Number.isFinite(v)) return formatUsd(v)
  if (Math.abs(v) < 0.005) return formatUsd(0)
  const abs = formatUsd(Math.abs(v))
  return v > 0 ? `+${abs}` : `-${abs}`
}

/** Signed percent that never prints "+0.00%" or "-0.00%". */
export function formatSignedPct(v: number, digits = 2): string {
  return formatSignedPercent(v, digits)
}

/** Axis labels for sats: a full figure is unreadable as tick text. */
export function formatCompactSats(v: number): string {
  if (!Number.isFinite(v)) return "—"
  return formatNumber(v, { notation: "compact", maximumFractionDigits: 1 })
}

/** BTC quantity at sat precision (up to 8 decimals), trailing zeros trimmed. */
export function formatBtc(v: number): string {
  if (!Number.isFinite(v)) return "—"
  return `${formatNumber(v, { maximumFractionDigits: 8 })} BTC`
}

/** Drawdown is a negative fraction; float noise near zero must read 0.0%. */
export function formatMdd(v: number): string {
  if (!Number.isFinite(v)) return "—"
  const digits = 1
  const value = Math.abs(v * 100) < 0.05 ? 0 : v * 100
  return formatPercent(value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
