// Market upstream adapter: one place for the origin literals, Coinbase pair
// table, ticker FX conversion and the pure payload parsers the market routes
// share. Shapes stay verified in research/2026-11-portfolio-tracker-veille.md
// §4; parsers take data in so tests need no network.

import { MEMPOOL_ORIGIN, type Spot, type SpotCurrency } from "../mempool"
import { assertValidSeries, DAY_MS } from "../bench/validate"

export { MEMPOOL_ORIGIN }
export const ESPLORA_ORIGIN = "https://blockstream.info"
export const BLOCKCHAIN_ORIGIN = "https://blockchain.info"
export const COINBASE_ORIGIN = "https://api.exchange.coinbase.com"
// The vision mirror: api.binance.com geo-blocks many egress IPs (Cloudflare
// included), which silently dropped the bench onto the mempool fallback.
export const BINANCE_ORIGIN = "https://data-api.binance.vision"

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export type Ticker = Record<string, { last?: number } | undefined>
export type PricePoint = { time: number } & Partial<Record<SpotCurrency, number>>
export type CoinbaseCandle = { time: number; open: number; high: number; low: number; close: number; volume: number }
export type FlatCandle = { time: number; open: number; high: number; low: number; close: number }

/** Coinbase Exchange candles (keyless). USD/EUR/GBP have their own pair; the
    other currencies convert the USD series at today's ticker rate. */
export const COINBASE_PAIRS: Partial<Record<SpotCurrency, string>> = {
  USD: "BTC-USD",
  EUR: "BTC-EUR",
  GBP: "BTC-GBP",
}

/** Today's ticker rate for a non-pair currency, quoted against BTC's USD price. */
export function tickerRatio(ticker: Ticker, currency: SpotCurrency): number {
  return (ticker[currency]?.last ?? 0) / (ticker.USD?.last || 1)
}

/** Coinbase rows are `[time, low, high, open, close, volume]`, newest first,
    time in seconds. `limit` keeps the newest rows before reversing to
    oldest-first with millisecond timestamps. */
export function parseCoinbaseCandles(rows: number[][], ratio: number, limit: number): CoinbaseCandle[] {
  return rows
    .slice(0, limit)
    .map(([time, low, high, open, close, volume]) => ({
      time: time * 1000,
      open: open * ratio,
      high: high * ratio,
      low: low * ratio,
      close: close * ratio,
      volume: volume ?? 0,
    }))
    .reverse()
}

/** Coinbase daily rows to `{ time, [currency]: close }` points oldest-first.
    Time stays in seconds, matching mempool's history payload. */
export function parseCoinbaseCloses(rows: number[][], currency: SpotCurrency, ratio: number): PricePoint[] {
  return rows
    .map(([time, , , , close]): PricePoint => ({ time, [currency]: close * ratio }))
    .sort((a, b) => a.time - b.time)
}

/** mempool's historical-price payload arrives either as the points array or
    wrapped in `{ prices }`; both shapes are accepted, anything else rejects. */
export function extractHistoricalPrices(payload: unknown): PricePoint[] {
  const prices = Array.isArray(payload) ? payload : (payload as { prices?: unknown } | null | undefined)?.prices
  if (!Array.isArray(prices)) throw new Error("upstream shape changed")
  return prices as PricePoint[]
}

/** Mempool's tail is HOURLY points, not daily candles: bucket by UTC day and
    keep each day's last close, then emit flat OHLC (never invented wicks).
    Only closed UTC days are returned (today's forming day is dropped) and the
    resulting daily series must be contiguous: a missing day throws instead of
    silently shifting the DCA calendar. */
export function mempoolDailyCandles(
  prices: Array<{ time: number; USD?: number }>,
  days: number,
  now = Date.now(),
): FlatCandle[] {
  const byDay = new Map<number, number>()
  for (const p of [...prices].sort((a, b) => a.time - b.time)) {
    if (typeof p.USD !== "number" || !Number.isFinite(p.USD) || p.USD <= 0) continue
    byDay.set(Math.floor((p.time * 1000) / DAY_MS), p.USD)
  }
  const rows = [...byDay.entries()]
    .filter(([day]) => (day + 1) * DAY_MS <= now)
    .sort((a, b) => a[0] - b[0])
    .slice(-days)
  if (rows.length < 30) throw new Error("too few mempool points")
  const candles = rows.map(([day, usd]) => ({ time: day * DAY_MS, open: usd, high: usd, low: usd, close: usd }))
  assertValidSeries(candles)
  return candles
}

/** blockchain.info ticker mapped onto the seven currencies `/prices` serves. */
export function parseTickerToSpot(ticker: Ticker, timeSeconds: number): Spot {
  const pick = (currency: SpotCurrency) => ticker[currency]?.last ?? 0
  return {
    time: timeSeconds,
    USD: pick("USD"),
    EUR: pick("EUR"),
    GBP: pick("GBP"),
    CAD: pick("CAD"),
    CHF: pick("CHF"),
    AUD: pick("AUD"),
    JPY: pick("JPY"),
  }
}

async function ratioFor(currency: SpotCurrency, fetchImpl: FetchLike): Promise<number> {
  if (COINBASE_PAIRS[currency]) return 1
  const tickerRes = await fetchImpl(`${BLOCKCHAIN_ORIGIN}/ticker`, { signal: AbortSignal.timeout(5000) })
  if (!tickerRes.ok) throw new Error(`ticker ${tickerRes.status}`)
  const ticker = (await tickerRes.json()) as Ticker
  return tickerRatio(ticker, currency)
}

async function coinbaseRows(
  pair: string,
  granularity: number,
  fetchImpl: FetchLike,
  start?: string,
  end?: string,
): Promise<number[][]> {
  // No range keeps the original single-request URL verbatim.
  const query =
    start === undefined && end === undefined
      ? `?granularity=${granularity}`
      : (() => {
          const params = new URLSearchParams({ granularity: String(granularity) })
          if (start !== undefined) params.set("start", start)
          if (end !== undefined) params.set("end", end)
          return `?${params.toString()}`
        })()
  const res = await fetchImpl(`${COINBASE_ORIGIN}/products/${pair}/candles${query}`, {
    signal: AbortSignal.timeout(8000),
    // Coinbase requires a User-Agent on ranged candle requests; without it the
    // ranged pages return 400 ("User-Agent header is required.").
    headers: { "User-Agent": "pzz-tracker/1.0" },
  })
  if (!res.ok) throw new Error(`coinbase candles ${res.status}`)
  return (await res.json()) as number[][]
}

// Coinbase rejects requests spanning more than 300 aggregations, so paging
// walks backward in 280-unit windows (18 pages cover the 5000-day cap).
const COINBASE_PAGE_UNITS = 280
const COINBASE_MAX_PAGES = 100
const COINBASE_SINGLE_REQUEST_LIMIT = 300
export const COINBASE_MAX_LIMIT = 5000

/** Page backward from now, deduping by candle time, newest-first raw rows. */
async function paginatedCoinbaseRows(
  pair: string,
  granularity: number,
  limit: number,
  fetchImpl: FetchLike,
): Promise<number[][]> {
  const chunkSeconds = COINBASE_PAGE_UNITS * granularity
  const byTime = new Map<number, number[]>()
  let endMs = Date.now()
  let oldestSeen = Number.POSITIVE_INFINITY
  for (let page = 0; page < COINBASE_MAX_PAGES && byTime.size < limit; page++) {
    const end = new Date(endMs).toISOString()
    const start = new Date(endMs - chunkSeconds * 1000).toISOString()
    const batch = await coinbaseRows(pair, granularity, fetchImpl, start, end)
    if (!Array.isArray(batch) || batch.length === 0) break
    let batchOldest = Number.POSITIVE_INFINITY
    let addedOlder = false
    for (const row of batch) {
      const time = row?.[0]
      if (typeof time !== "number" || !Number.isFinite(time)) continue
      if (time < oldestSeen) addedOlder = true
      if (time < batchOldest) batchOldest = time
      if (!byTime.has(time)) byTime.set(time, row)
    }
    // Empty or only overlapping timestamps: stop instead of looping forever.
    if (!addedOlder || batchOldest === Number.POSITIVE_INFINITY) break
    oldestSeen = Math.min(oldestSeen, batchOldest)
    endMs = batchOldest * 1000 - granularity * 1000
  }
  return [...byTime.values()].sort((a, b) => b[0] - a[0])
}

/** GET market/candles upstream: Coinbase primary only, normalized oldest-first.
    Limits up to 300 use one request; longer series page backward. */
export async function coinbaseCandles(
  currency: SpotCurrency,
  granularity: number,
  limit: number,
  fetchImpl: FetchLike = fetch,
): Promise<CoinbaseCandle[]> {
  const pair = COINBASE_PAIRS[currency] ?? "BTC-USD"
  const rows =
    limit <= COINBASE_SINGLE_REQUEST_LIMIT
      ? await coinbaseRows(pair, granularity, fetchImpl)
      : await paginatedCoinbaseRows(pair, granularity, limit, fetchImpl)
  const ratio = await ratioFor(currency, fetchImpl)
  const candles = parseCoinbaseCandles(rows, ratio, limit)
  if (candles.length === 0) throw new Error("empty candles")
  return candles
}

/** Coinbase daily closes, the fallback series for market/history. Paginated up
    to the 5000-day cap; time in seconds, oldest-first, ratio already applied. */
export async function coinbaseHistory(currency: SpotCurrency, fetchImpl: FetchLike = fetch): Promise<PricePoint[]> {
  const candles = await coinbaseCandles(currency, 86400, COINBASE_MAX_LIMIT, fetchImpl)
  const prices: PricePoint[] = candles.map(
    (candle): PricePoint => ({
      time: Math.floor(candle.time / 1000),
      [currency]: candle.close,
    }),
  )
  if (prices.length === 0) throw new Error("empty candles")
  return prices
}

/** Fetch and unwrap mempool's historical-price payload with a route-given timeout. */
export async function mempoolHistoricalPrices(timeoutMs: number, fetchImpl: FetchLike = fetch): Promise<PricePoint[]> {
  const upstream = await fetchImpl(`${MEMPOOL_ORIGIN}/api/v1/historical-price`, {
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!upstream.ok) throw new Error(`mempool history ${upstream.status}`)
  return extractHistoricalPrices(await upstream.json())
}

/** mempool.space spot prices, primary for `/api/v1/spot`. */
export async function mempoolSpot(fetchImpl: FetchLike = fetch): Promise<Spot> {
  const upstream = await fetchImpl(`${MEMPOOL_ORIGIN}/api/v1/prices`, { signal: AbortSignal.timeout(4000) })
  if (!upstream.ok) throw new Error(`mempool prices ${upstream.status}`)
  return (await upstream.json()) as Spot
}

/** blockchain.info ticker, the keyless spot fallback. */
export async function fetchBlockchainTicker(fetchImpl: FetchLike = fetch): Promise<Ticker> {
  const res = await fetchImpl(`${BLOCKCHAIN_ORIGIN}/ticker`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`blockchain ticker ${res.status}`)
  return (await res.json()) as Ticker
}

export async function blockchainSpot(fetchImpl: FetchLike = fetch): Promise<Spot> {
  const ticker = await fetchBlockchainTicker(fetchImpl)
  return parseTickerToSpot(ticker, Math.floor(Date.now() / 1000))
}

type BinanceKline = [number, string, string, string, string, string, number, string, number, string, string, string]

// ~8 years: the 200W average needs 1,399 days of warmup, so 4Y of simulation
// needs ~2,860 candles before the window itself is honest.
const BINANCE_BATCH = 1000

/** Daily BTC klines from Binance's vision mirror (real wicks), oldest-first.
    Only closed UTC days are returned: Binance includes today's forming candle
    up to `endTime`, so it is dropped. Every candle is validated (finite
    positive fields, coherent OHLC, unique strictly increasing daily steps);
    a corrupt or gapped response throws instead of being silently filtered. */
export async function binanceDailyCandles(
  days: number,
  fetchImpl: FetchLike = fetch,
  now = Date.now(),
): Promise<FlatCandle[]> {
  const end = now
  const out: BinanceKline[] = []
  let endTime = end
  // Ask for one extra day so dropping the forming day still returns `days`.
  const target = days + 1
  while (out.length < target) {
    const limit = Math.min(BINANCE_BATCH, target - out.length)
    const url = `${BINANCE_ORIGIN}/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=${limit}&endTime=${endTime}`
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(10000) })
    if (!res.ok) throw new Error(`binance klines ${res.status}`)
    const batch = (await res.json()) as BinanceKline[]
    if (batch.length === 0) break
    out.unshift(...batch)
    endTime = batch[0][0] - 1
    if (batch.length < limit) break
  }
  const mapped = out.map(([time, open, high, low, close]) => ({
    time,
    open: Number(open),
    high: Number(high),
    low: Number(low),
    close: Number(close),
  }))
  assertValidSeries(mapped)
  const candles = mapped.filter((c) => c.time + DAY_MS <= end).slice(-days)
  if (candles.length < 30) throw new Error("too few binance candles")
  return candles
}

type RecommendedFees = {
  fastestFee: number
  halfHourFee: number
  hourFee: number
  economyFee?: number
  minimumFee?: number
}

type FeeEstimates = Record<string, number>

export type FeeQuote = { fastest: number; halfHour: number; hour: number; mempoolCount: number | null }

function round(value: number): number {
  return Math.max(1, Math.round(value))
}

/** Esplora's fee-estimates are keyed by target confirmation blocks. */
function fromEstimates(estimates: FeeEstimates, mempoolCount: number | null): FeeQuote {
  return {
    fastest: round(estimates["1"] ?? estimates["2"] ?? 1),
    halfHour: round(estimates["3"] ?? estimates["2"] ?? 1),
    hour: round(estimates["6"] ?? estimates["3"] ?? 1),
    mempoolCount,
  }
}

/** mempool.space fee estimates, the primary for `/api/v1/market/fees`. */
export async function mempoolFees(fetchImpl: FetchLike = fetch): Promise<FeeQuote> {
  const [feesRes, mempoolRes] = await Promise.all([
    fetchImpl(`${MEMPOOL_ORIGIN}/api/v1/fees/recommended`, { signal: AbortSignal.timeout(3000) }),
    fetchImpl(`${MEMPOOL_ORIGIN}/api/mempool`, { signal: AbortSignal.timeout(3000) }),
  ])
  if (!feesRes.ok) throw new Error(`mempool fees ${feesRes.status}`)
  const fees = (await feesRes.json()) as RecommendedFees
  const mempool = mempoolRes.ok ? ((await mempoolRes.json()) as { count: number }) : undefined
  return {
    fastest: fees.fastestFee,
    halfHour: fees.halfHourFee,
    hour: fees.hourFee,
    mempoolCount: mempool?.count ?? null,
  }
}

/** Blockstream Esplora fee estimates, the fallback for `/api/v1/market/fees`. */
export async function esploraFees(fetchImpl: FetchLike = fetch): Promise<FeeQuote> {
  const [estimatesRes, mempoolRes] = await Promise.all([
    fetchImpl(`${ESPLORA_ORIGIN}/api/fee-estimates`, { signal: AbortSignal.timeout(6000) }),
    fetchImpl(`${ESPLORA_ORIGIN}/api/mempool`, { signal: AbortSignal.timeout(6000) }),
  ])
  if (!estimatesRes.ok) throw new Error("estimates unavailable")
  const estimates = (await estimatesRes.json()) as FeeEstimates
  const mempool = mempoolRes.ok ? ((await mempoolRes.json()) as { count: number }) : undefined
  return fromEstimates(estimates, mempool?.count ?? null)
}
