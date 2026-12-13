// Vectorized indicators, 1:1 port of pzz-bench `indicators.go` conventions:
// every series is aligned with the input, NaN before warmup.

export function sma(values: number[], window: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN)
  if (window < 1) return out
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= window) sum -= values[i - window]
    if (i >= window - 1) out[i] = sum / window
  }
  return out
}

export function ema(values: number[], period: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN)
  if (values.length < period || period < 1) return out
  const k = 2 / (period + 1)
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period
  out[period - 1] = prev
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k)
    out[i] = prev
  }
  return out
}

export function maxDrawdown(equity: number[]): number {
  let peak = -Infinity
  let mdd = 0
  for (const v of equity) {
    if (!Number.isFinite(v)) continue
    if (v > peak) peak = v
    if (peak > 0 && Number.isFinite(peak)) mdd = Math.min(mdd, (v - peak) / peak)
  }
  return mdd
}

function rsiFromAvg(avgGain: number, avgLoss: number): number {  if (avgLoss <= 0) return avgGain <= 0 ? 50 : 100
  return 100 - 100 / (1 + avgGain / avgLoss)
}

/** Wilder's RSI: SMMA smoothing, first value at index `period`. */
export function rsi(closes: number[], period: number): number[] {
  const n = closes.length
  const out: number[] = new Array(n).fill(NaN)
  if (period <= 0 || n <= period) return out
  let avgGain = 0
  let avgLoss = 0
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1]
    if (d >= 0) avgGain += d
    else avgLoss -= d
  }
  avgGain /= period
  avgLoss /= period
  out[period] = rsiFromAvg(avgGain, avgLoss)
  for (let i = period + 1; i < n; i++) {
    const d = closes[i] - closes[i - 1]
    const gain = d >= 0 ? d : 0
    const loss = d >= 0 ? 0 : -d
    avgGain = (avgGain * (period - 1) + gain) / period
    avgLoss = (avgLoss * (period - 1) + loss) / period
    out[i] = rsiFromAvg(avgGain, avgLoss)
  }
  return out
}

export interface MacdSeries {
  macd: number[]
  signal: number[]
  hist: number[]
}

/**
 * MACD with the Go seeding contract: signal is an EMA over the valid MACD
 * segment, seeded by the simple average of its first `signalPeriod` values.
 */
export function macd(closes: number[], fastPeriod: number, slowPeriod: number, signalPeriod: number): MacdSeries {
  const n = closes.length
  const md: number[] = new Array(n).fill(NaN)
  const sig: number[] = new Array(n).fill(NaN)
  const hist: number[] = new Array(n).fill(NaN)
  const fast = ema(closes, fastPeriod)
  const slow = ema(closes, slowPeriod)
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(fast[i]) && !Number.isNaN(slow[i])) md[i] = fast[i] - slow[i]
  }
  let first = -1
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(md[i])) {
      first = i
      break
    }
  }
  if (first >= 0 && n - first >= signalPeriod) {
    let seed = 0
    for (let i = 0; i < signalPeriod; i++) seed += md[first + i]
    seed /= signalPeriod
    sig[first + signalPeriod - 1] = seed
    const alpha = 2 / (signalPeriod + 1)
    for (let i = first + signalPeriod; i < n; i++) {
      sig[i] = sig[i - 1] + alpha * (md[i] - sig[i - 1])
    }
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(md[i]) && !Number.isNaN(sig[i])) hist[i] = md[i] - sig[i]
  }
  return { macd: md, signal: sig, hist }
}
