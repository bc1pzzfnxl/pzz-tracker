// Window options honest about the series actually loaded. The candle route is
// bounded to 2,920 days, so a hardcoded "4Y" used to validate a two-year window
// whenever the feed returned less history (mempool fallback, edge cache hit).

export const WINDOW_YEARS = [1, 2, 4] as const
export type WindowYears = (typeof WINDOW_YEARS)[number]

/** A year needs its 365 candles plus 30 to simulate anything at all. */
export function windowOptions(candleCount: number): WindowYears[] {
  const offered = WINDOW_YEARS.filter((years) => candleCount >= years * 365 + 30)
  // Always offer one option: the caller renders a disabled explanation when the
  // series is too short for even a year.
  return offered.length > 0 ? offered : [1]
}

/** First candle index of the window, in the full series. */
export function windowStartIndex(candleCount: number, years: number): number {
  return Math.max(0, candleCount - Math.round(years * 365))
}

/** The window the bench opens on: two years when the series allows it, because
 *  a four-year blur hides the shape of the race. */
export function defaultWindow(candleCount: number): WindowYears {
  const offered = windowOptions(candleCount)
  if (offered.includes(2)) return 2
  return offered[offered.length - 1] ?? 1
}

/** Whether a strategy can actually simulate in this window: at least 30 days
 *  after BOTH the window start and its warmup boundary, whichever is later.
 *  Warmup candles before the window are fine — that is what the loaded series
 *  is for — so the old `window >= warmup + 30` check wrongly hid the 200W
 *  profile (1,399 days of warmup) in every window under 4 years. */
export function fitsWindow(candleCount: number, years: number, warmup: number): boolean {
  return candleCount - Math.max(windowStartIndex(candleCount, years), warmup) >= 30
}

/** The shortest offered window that fits this warmup, or null when no offered
 *  window can serve it (the series itself is too short). */
export function minWindowYears(candleCount: number, warmup: number): WindowYears | null {
  return windowOptions(candleCount).find((years) => fitsWindow(candleCount, years, warmup)) ?? null
}
