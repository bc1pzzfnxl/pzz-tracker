// Shared candle-series invariants. The upstream parsers and the engine both
// run the same checks so a corrupt, duplicated or gapped series fails loudly
// instead of producing plausible-looking metrics.

import type { Ohlc } from "./engine-types"

export const DAY_MS = 86_400_000

/**
 * Validates one daily OHLC series in place (throws on the first failure):
 * finite positive fields, coherent wicks (`low <= min(open, close)` and
 * `max(open, close) <= high`), strictly increasing unique timestamps and
 * contiguous one-day steps with no missing day.
 */
export function assertValidSeries(candles: readonly Ohlc[]): void {
  let prev: Ohlc | undefined
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close) ||
      c.open <= 0 ||
      c.high <= 0 ||
      c.low <= 0 ||
      c.close <= 0 ||
      c.low > Math.min(c.open, c.close) ||
      c.high < Math.max(c.open, c.close)
    ) {
      throw new Error(`bad candle at index ${i}`)
    }
    if (prev) {
      if (c.time === prev.time) throw new Error(`duplicate candle timestamp at index ${i}`)
      if (c.time < prev.time) throw new Error(`out-of-order candle at index ${i}`)
      const step = c.time - prev.time
      if (step !== DAY_MS) {
        throw new Error(
          step > DAY_MS
            ? `missing daily candle before index ${i}`
            : `candles must be one per day at index ${i}`,
        )
      }
    }
    prev = c
  }
}
