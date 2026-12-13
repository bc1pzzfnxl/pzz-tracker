// mempool.space upstream access. Shapes are verified in
// research/2026-11-portfolio-tracker-veille.md §4. Network never enters tests:
// every helper takes the data in, and routes assemble it.

export const MEMPOOL_ORIGIN = "https://mempool.space"

/** The currencies `/api/v1/prices` publishes (verified live 2026-11-07). */
export const SPOT_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "CHF", "AUD", "JPY"] as const
export type SpotCurrency = (typeof SPOT_CURRENCIES)[number]

export type Spot = { time: number; USD: number; EUR: number; GBP: number; CAD: number; CHF: number; AUD: number; JPY: number }

export type AddressStats = {
  address: string
  chain_stats: { tx_count: number; funded_txo_sum: number; spent_txo_sum: number }
  mempool_stats: { tx_count: number; funded_txo_sum: number; spent_txo_sum: number }
}

/** bech32 (segwit v0 / v1) and base58 (p2pkh / p2sh) address shapes. Shape-only:
    checksums are validated client-side by ticket 02 before anything is sent. */
const ADDRESS_SHAPES = [/^bc1[a-z0-9]{25,80}$/, /^[13][1-9A-HJ-NP-Za-km-z]{25,39}$/]

export function isLikelyAddress(raw: string): boolean {
  const value = raw.trim()
  return ADDRESS_SHAPES.some((re) => re.test(value))
}

/** The mempool address payload already carries both stats blocks as it arrives. */
export function addressBalance(stats: AddressStats) {
  const confirmedSats = stats.chain_stats.funded_txo_sum - stats.chain_stats.spent_txo_sum
  const pendingSats = stats.mempool_stats.funded_txo_sum - stats.mempool_stats.spent_txo_sum
  return { confirmedSats, pendingSats }
}

/** `/api/v1/historical-price?currency=X` answers hourly points; trackers want a
    daily series with the tail kept hourly (see veille §4/§6 tile 4–5). mempool
    sends no-parameter history newest-first with `-1` placeholders for missing
    closes, so this sorts ascending and drops non-positive prices. */
export function downsampleHistory(
  prices: Array<{ time: number } & Partial<Record<SpotCurrency, number>>>,
  currency: SpotCurrency,
  hourlyTailDays: number,
): Array<[time: number, price: number]> {
  const cutoff = Date.now() - hourlyTailDays * 86_400_000
  const tail: Array<[number, number]> = []
  const days = new Map<number, { time: number; price: number }>()
  for (const point of prices) {
    const price = point[currency]
    if (price == null || price <= 0) continue
    const ms = point.time * 1000
    if (ms >= cutoff) {
      tail.push([ms, price])
      continue
    }
    // UTC-day bucket, keep each day's last close
    const day = Math.floor(point.time / 86_400)
    const existing = days.get(day)
    if (!existing || point.time > existing.time) days.set(day, { time: point.time, price })
  }
  const daily = [...days.values()]
    .sort((a, b) => a.time - b.time)
    .map(({ time, price }) => [time * 1000, price] as [number, number])
  tail.sort((a, b) => a[0] - b[0])
  return [...daily, ...tail]
}

export type HistoryPolicy = { hourlyTailDays: number; cacheSeconds: number }
export const HISTORY_POLICY: HistoryPolicy = { hourlyTailDays: 60, cacheSeconds: 600 }

/** Days of the tail kept hourly; older points are downsampled to daily closes. */
export const DOWN_SAMPLE_TAIL_DAYS = 60

/** Cache seconds per feed, straight from the veille table. */
export const TTL = {
  spot: 45,
  address: 30,
  txs: 45,
  utxos: 45,
  history: 600,
} as const
