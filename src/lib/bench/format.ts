// Display formatters for the bench. One home so the hero, the ledger and the
// grid can never disagree about a sign again: zero is never a "win", tiny
// values keep their sign, and non-finite stats read as unavailable, not 0.

export function formatUsd(v: number): string {
  if (!Number.isFinite(v)) return "—"
  const dp = v !== 0 && Math.abs(v) < 100 ? 2 : 0
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
  }).format(v)
}

/** Dollars with an explicit sign, for gaps: a zero must not read as a gain. */
export function formatSignedUsd(v: number): string {
  if (!Number.isFinite(v)) return formatUsd(v)
  if (Math.abs(v) < 0.005) return formatUsd(0)
  const abs = formatUsd(Math.abs(v))
  return v > 0 ? `+${abs}` : `-${abs}`
}

export function formatSats(v: number): string {
  if (!Number.isFinite(v)) return "—"
  if (v <= 0) return "0 sats"
  if (v < 1) return "<1 sat"
  return `${Math.round(v).toLocaleString("en-US")} sats`
}

/** Signed percent that never prints "+0.00%" or "-0.00%". */
export function formatSignedPct(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "—"
  const threshold = digits <= 1 ? 0.05 : 0.005
  if (Math.abs(v) < threshold) return `0.${"0".repeat(digits)}%`
  const sign = v > 0 ? "+" : "-"
  return `${sign}${Math.abs(v).toFixed(digits)}%`
}

/** Axis labels for sats: a full figure is unreadable as tick text. */
export function formatCompactSats(v: number): string {
  if (!Number.isFinite(v)) return "—"
  if (v === 0) return "0"
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v)
}
/** Drawdown is a negative fraction; float noise near zero must read 0.0%. */
export function formatMdd(v: number): string {
  if (!Number.isFinite(v)) return "—"
  const pct = v * 100
  if (Math.abs(pct) < 0.05) return "0.0%"
  return `${pct.toFixed(1)}%`
}
