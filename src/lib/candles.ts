// The candle shape every layer shares: the market route parses Spot OHLC into
// it, the failure path synthesises bodies into it, and the spot tile draws it.

/** One OHLC candle. `time` is when it starts, in ms since the epoch. */
export type Candle = {
  time: number
  open: number
  high: number
  low: number
  close: number
  /** What was traded in it. */
  volume: number
}
