// Shared OHLC candle (ms UTC open). Kept separate so indicators,
// strategies and the engine import it without cycles.
export interface Ohlc {
  time: number
  open: number
  high: number
  low: number
  close: number
}
