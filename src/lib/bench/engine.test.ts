import { describe, expect, test } from "bun:test"
import { maxDrawdown, runBench, weeklyDeposits, type BenchConfig, type Ohlc } from "./engine"
import { ema, macd, rsi, sma } from "./indicators"
import { buildStrategy, defaultParams, describeStrategy, MacdTrend, Macro200W, MaCross, RsiDca, STRATEGIES } from "./strategies"

const cfg: BenchConfig = {
  initialCapital: 1000,
  weeklyDCA: 0,
  feeRate: 0.001,
  slippageRate: 0.0005,
  baseline: "PURE_DCA",
}

function flat(n: number, price: number, start = Date.UTC(2024, 0, 1)): Ohlc[] {
  return Array.from({ length: n }, (_, i) => ({
    time: start + i * 86_400_000,
    open: price,
    high: price,
    low: price,
    close: price,
  }))
}

describe("sma/ema (mirror Go seeding)", () => {
  test("sma averages the window", () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([NaN, 1.5, 2.5, 3.5])
  })
  test("ema seeds on the first simple average", () => {
    const out = ema([10, 10, 10, 10], 3)
    expect(out[2]).toBeCloseTo(10, 9)
    expect(out[3]).toBeCloseTo(10, 9)
  })
})

describe("rsi (Wilder, mirror Go)", () => {
  test("flat series is neutral 50", () => {
    const out = rsi(new Array(20).fill(100), 14)
    expect(out[14]).toBe(50)
    expect(out[19]).toBe(50)
  })
  test("pure gains pin to 100, pure losses to 0", () => {
    const up = Array.from({ length: 20 }, (_, i) => 100 + i)
    const down = Array.from({ length: 20 }, (_, i) => 100 - i)
    expect(rsi(up, 14)[19]).toBe(100)
    expect(rsi(down, 14)[19]).toBe(0)
  })
  test("NaN before the period", () => {
    const out = rsi(Array.from({ length: 20 }, (_, i) => 100 + (i % 3)), 14)
    expect(out.slice(0, 14).every(Number.isNaN)).toBe(true)
    expect(Number.isNaN(out[14])).toBe(false)
  })
})

describe("macd (mirror Go signal seeding)", () => {
  test("flat series converges to zero hist", () => {
    const closes = new Array(60).fill(100)
    const { macd: md, hist } = macd(closes, 12, 26, 9)
    expect(md.slice(0, 25).every(Number.isNaN)).toBe(true)
    expect(Math.abs(hist[59] ?? NaN)).toBeLessThan(1e-9)
  })
})

describe("runBench validation", () => {
  test("rejects junk configs", () => {
    const s = new MaCross("EMA", 2, 3, true)
    expect(() => runBench([], cfg, s)).toThrow()
    expect(() => runBench(flat(2, 100), cfg, s)).toThrow()
    expect(() => runBench(flat(10, 100), { ...cfg, initialCapital: 0 }, s)).toThrow()
    expect(() => buildStrategy("MA_CROSS", { fast: 5, slow: 5, matype: "EMA", exitToFiat: true })).toThrow()
  })
  test("warmup longer than history is a friendly error", () => {
    expect(() => runBench(flat(60, 100), cfg, new Macro200W(200, 3, 2.5))).toThrow(/needs at least/)
  })
})

describe("window alignment", () => {
  test("both portfolios start at the warmup boundary, so the baseline gets no free head start", () => {
    // 100 flat days: a slow=55 strategy is decidable at index 55, so both
    // portfolios are simulated over the remaining 45 candles.
    const res = runBench(flat(100, 100), cfg, new MaCross("EMA", 21, 55, true))
    expect(res.startIndex).toBe(55)
    expect(res.stats.days).toBe(45)
    expect(res.points).toHaveLength(45)
    // One deposit (initial capital) on both sides, no weekly DCA.
    expect(res.stats.invested).toBe(1000)
    expect(res.stats.satsBase).toBeGreaterThan(900_000_000)
  })

  test("a strategy whose warmup eats the whole window is refused, not silently zeroed", () => {
    expect(() => runBench(flat(1400, 100), cfg, new Macro200W(200, 3, 2.5))).toThrow(/needs at least 1429/)
  })

  test("200W and MA_CROSS are compared over the same window rule", () => {
    // 1600 candles: 200W keeps 199 days, MA_CROSS keeps 1544.
    const candles = flat(1600, 100)
    const w = runBench(candles, cfg, new Macro200W(200, 3, 2.5))
    const ma = runBench(candles, cfg, new MaCross("EMA", 21, 55, true))
    expect(w.stats.days).toBe(1600 - 1399)
    expect(ma.stats.days).toBe(1600 - 55)
  })
})

describe("contribution modes", () => {
  const monday = Date.UTC(2024, 0, 1) // a Monday

  test("accepts a weekly plan with no lump sum", () => {
    const s = () => new MaCross("EMA", 2, 3, true)
    const res = runBench(flat(70, 100, monday), { ...cfg, initialCapital: 0, weeklyDCA: 100 }, s())
    expect(res.stats.invested).toBeGreaterThan(0)
    expect(res.stats.invested).toBeLessThan(1000)
    expect(res.stats.satsBase).toBeGreaterThan(0)
  })

  test("refuses a plan that contributes nothing at all", () => {
    const s = new MaCross("EMA", 2, 3, true)
    expect(() => runBench(flat(70, 100, monday), { ...cfg, initialCapital: 0, weeklyDCA: 0 }, s)).toThrow(
      /contributes nothing/,
    )
  })

  test("both counts the lump sum and every weekly top-up", () => {
    const candles = flat(70, 100, monday)
    const weekly = weeklyDeposits(candles, 3, 100)
    const res = runBench(candles, { ...cfg, initialCapital: 500, weeklyDCA: 100 }, new MaCross("EMA", 2, 3, true))
    expect(res.stats.invested).toBeCloseTo(500 + weekly.total, 6)
  })

  test("weeklyDeposits matches the boundaries the engine injects on", () => {
    const candles = flat(70, 100, monday)
    const count = weeklyDeposits(candles, 3, 100)
    const res = runBench(candles, { ...cfg, initialCapital: 0, weeklyDCA: 100 }, new MaCross("EMA", 2, 3, true))
    expect(count.total).toBe(res.stats.invested)
    expect(count.deposits).toBeGreaterThan(8)
  })
})

describe("drawdown", () => {
  test("is measured on the injection-adjusted NAV, not raw equity", () => {
    // Monday deposits make raw equity rise every week; NAV must still show the
    // peak-to-trough of the portfolio itself.
    const monday = Date.UTC(2024, 0, 1)
    const prices = [...new Array(40).fill(100), ...new Array(40).fill(50)]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: monday + i * 86_400_000,
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, { ...cfg, weeklyDCA: 100 }, new MaCross("EMA", 2, 3, true))
    // Baseline holds through the 50% crash: NAV drawdown near -50%, not ~0.
    expect(res.stats.mddBase).toBeLessThan(-0.4)
  })
})

describe("baseline", () => {
  test("invests the initial capital at the first simulated open", () => {
    const res = runBench(flat(60, 100), cfg, new MaCross("EMA", 2, 3, true))
    expect(res.stats.satsBase).toBeGreaterThan(900_000_000)
    expect(res.points).toHaveLength(60 - res.startIndex)
  })
  test("weekly DCA stacks more sats over two months of flat price", () => {
    const monday = Date.UTC(2024, 0, 1) // a Monday
    const s = () => new MaCross("EMA", 2, 3, true)
    const noDCA = runBench(flat(70, 100, monday), { ...cfg, weeklyDCA: 0 }, s())
    const dca = runBench(flat(70, 100, monday), { ...cfg, weeklyDCA: 50 }, s())
    expect(dca.stats.satsBase).toBeGreaterThan(noDCA.stats.satsBase)
  })

  test("weekly DCA pays fees on the baseline side, counted separately from the strategy", () => {
    const monday = Date.UTC(2024, 0, 1)
    const candles = flat(70, 100, monday)
    const plan = { ...cfg, initialCapital: 500, weeklyDCA: 100 }
    const res = runBench(candles, plan, new MaCross("EMA", 2, 3, true))
    const weekly = weeklyDeposits(candles, res.startIndex, plan.weeklyDCA)
    // Every baseline buy pays feeRate on the cash it invests: the lump sum at
    // the window open, then each weekly top-up.
    expect(res.stats.baselineBuys).toBe(1 + weekly.deposits)
    expect(res.stats.baselineFees).toBeCloseTo((plan.initialCapital + weekly.total) * plan.feeRate, 6)
    expect(res.stats.baselineFees).toBeGreaterThan(0)
    expect(res.stats.strategyFees).toBeGreaterThanOrEqual(0)
    // Final equity is net of those fees and the slippage premium.
    expect(res.stats.finalBase).toBeCloseTo(
      ((plan.initialCapital + weekly.total) * (1 - plan.feeRate)) / (1 + plan.slippageRate),
      4,
    )
  })

  test("a weekly-only plan counts only the weekly buys, not a zero-cash initial fill", () => {
    const monday = Date.UTC(2024, 0, 1)
    const candles = flat(70, 100, monday)
    const plan = { ...cfg, initialCapital: 0, weeklyDCA: 100 }
    const res = runBench(candles, plan, new MaCross("EMA", 2, 3, true))
    const weekly = weeklyDeposits(candles, res.startIndex, plan.weeklyDCA)
    expect(res.stats.baselineBuys).toBe(weekly.deposits)
    expect(res.stats.baselineFees).toBeCloseTo(weekly.total * plan.feeRate, 6)
    expect(res.stats.baselineBuys).toBeGreaterThan(1)
  })
})

describe("zero look-ahead (mirror TestZeroLookaheadFill)", () => {
  test("a bullish cross fills at the NEXT open", () => {
    const prices = [100, 100, 100, 100, 50, 200, ...new Array(34).fill(200)]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, { ...cfg, weeklyDCA: 0 }, new MaCross("EMA", 2, 3, true))
    const buy = res.trades.find((t) => t.side === "BUY")
    expect(buy).toBeDefined()
    expect(buy!.price).toBeCloseTo(200 * 1.0005, 6)
  })
})

describe("trade markers", () => {
  test("every trade shares its fill candle's timestamp with a simulated point", () => {
    const prices = [
      ...Array.from({ length: 40 }, (_, i) => 200 - i * 2),
      ...Array.from({ length: 40 }, (_, i) => 120 + i * 3),
      ...Array.from({ length: 40 }, (_, i) => 240 - i * 2),
    ]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, cfg, new MacdTrend(5, 10, 3, false))
    expect(res.trades.length).toBeGreaterThan(0)
    const times = new Set(res.points.map((p) => p.t))
    for (const trade of res.trades) expect(times.has(trade.time)).toBe(true)
    // One pending signal per candle, so no two trades share a point.
    expect(new Set(res.trades.map((t) => t.time)).size).toBe(res.trades.length)
  })

  test("fills carry exact unrounded BTC quantity, gross USD, fee and net USD", () => {
    const prices = [
      ...Array.from({ length: 30 }, (_, i) => 100 + i * 4),
      ...Array.from({ length: 15 }, (_, i) => 216 - i * 12),
      ...new Array(40).fill(48),
    ]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, cfg, new MaCross("EMA", 2, 3, true))
    const buys = res.trades.filter((trade) => trade.side === "BUY")
    const sells = res.trades.filter((trade) => trade.side === "SELL")
    expect(buys.length).toBeGreaterThan(0)
    expect(sells.length).toBeGreaterThan(0)

    const buy = buys[0]!
    // BUY reuses fillBuy's exact output: btc = (cash − fee) / fill price.
    expect(buy.btc).toBeCloseTo((buy.netUsd - buy.feeUsd) / buy.price, 12)
    expect(buy.feeUsd).toBeCloseTo(buy.netUsd * cfg.feeRate, 12)
    expect(buy.grossUsd).toBeCloseTo(buy.btc * buy.price, 12)
    expect(buy.netUsd).toBeCloseTo(buy.grossUsd + buy.feeUsd, 12)

    const sell = sells[0]!
    expect(sell.btc).toBeGreaterThan(0)
    expect(sell.grossUsd).toBeCloseTo(sell.btc * sell.price, 12)
    expect(sell.feeUsd).toBeCloseTo(sell.grossUsd * cfg.feeRate, 12)
    expect(sell.netUsd).toBeCloseTo(sell.grossUsd - sell.feeUsd, 12)

    const feeSum = res.trades.reduce((sum, trade) => sum + trade.feeUsd, 0)
    expect(feeSum).toBeCloseTo(res.stats.strategyFees, 12)
  })
})

describe("RSI_DCA", () => {
  test("buys the dip when RSI goes oversold", () => {
    // Steady bleed: RSI(14) sinks below 30.
    const candles: Ohlc[] = Array.from({ length: 90 }, (_, i) => {
      const p = Math.max(20, 100 - i * 0.9)
      return { time: Date.UTC(2024, 0, 1 + i), open: p, high: p, low: p, close: p }
    })
    const res = runBench(candles, { ...cfg, weeklyDCA: 0 }, new RsiDca(14, 30, 75, 0.25, 1, 0))
    expect(res.trades.some((t) => t.side === "BUY" && t.tag.includes("dip"))).toBe(true)
  })
})

describe("MACD_TREND", () => {
  test("trades both directions on a v-shaped series", () => {
    const prices = [...Array.from({ length: 40 }, (_, i) => 200 - i * 2), ...Array.from({ length: 40 }, (_, i) => 120 + i * 3)]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, { ...cfg, weeklyDCA: 0 }, new MacdTrend(12, 26, 9, false))
    expect(res.trades.length).toBeGreaterThan(0)
  })
})

describe("MACRO_200W (small window)", () => {
  test("deploys when price sits at or below the average", () => {
    // 60 flat days then a dip: ratio < 1 with weeks=2 (window 14).
    const prices = [...new Array(60).fill(100), ...new Array(40).fill(85)]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, { ...cfg, weeklyDCA: 0 }, new Macro200W(2, 3, 2.5))
    expect(res.trades.some((t) => t.side === "BUY")).toBe(true)
  })
})

describe("determinism", () => {
  test("same candles twice give the same curves", () => {
    const candles = flat(60, 50).map((c, i) => {
      const close = 50 + (i % 7)
      return { ...c, close, high: Math.max(c.open, close), low: Math.min(c.open, close) }
    })
    const a = runBench(candles, cfg, new MaCross("EMA", 2, 3, true))
    const b = runBench(candles, cfg, new MaCross("EMA", 2, 3, true))
    expect(a.stats).toEqual(b.stats)
    expect(a.points.map((p) => p.stratEquity)).toEqual(b.points.map((p) => p.stratEquity))
  })
})

describe("registry validation (mirrors the Go guards)", () => {
  test("rejects parameters that would silently produce a dead run", () => {
    expect(() => buildStrategy("RSI_DCA", { period: 0, oversold: 30, overbought: 75, baseBuy: 25, dipBuy: 100, takeProfit: 0 })).toThrow()
    expect(() => buildStrategy("RSI_DCA", { period: 14, oversold: 80, overbought: 70, baseBuy: 25, dipBuy: 100, takeProfit: 0 })).toThrow()
    expect(() => buildStrategy("MACD_TREND", { fast: 12, slow: 26, signal: 0, zeroLine: true })).toThrow()
    expect(() => buildStrategy("MACRO_200W", { weeks: 0, ratio: 2.5 })).toThrow()
    expect(() => buildStrategy("MACRO_200W", { weeks: 200, ratio: 1 })).toThrow()
    expect(() => buildStrategy("MA_CROSS", { matype: "EMA", fast: 1, slow: 55, exitToFiat: true })).toThrow()
  })
  test("valid defaults still build and run", () => {
    for (const d of STRATEGIES) {
      const s = buildStrategy(d.id, defaultParams(d))
      expect(s.name.length).toBeGreaterThan(0)
    }
  })
  test("the Macro multiplier no longer pretends to size orders", () => {
    const axes = describeStrategy("MACRO_200W").axes
    expect(axes).toEqual(["ratio", "weeks"])
  })
})

describe("audit regressions (execution)", () => {
  const monday = Date.UTC(2024, 0, 1)

  test("EXEC-01: RSI_DCA treats the initial capital as an injection (lump sum buys)", () => {
    // Oscillating price keeps RSI mid-range: no dip, only the base buy can fire.
    const candles: Ohlc[] = Array.from({ length: 120 }, (_, i) => {
      const p = 100 + (i % 2 === 0 ? 1 : -0.8)
      return { time: monday + i * 86_400_000, open: p, high: p, low: p, close: p }
    })
    const res = runBench(candles, { ...cfg, weeklyDCA: 0, baseline: "LUMP_SUM" }, new RsiDca(14, 30, 75, 0.25, 1, 0))
    expect(res.trades.length).toBeGreaterThan(0)
    expect(res.stats.satsStrat).toBeGreaterThan(0)
  })

  test("EXEC-02: Macro overvalued ratio actually changes behaviour", () => {
    const prices = [
      ...Array.from({ length: 1390 }, (_, i) => 20_000 + (30_000 * i) / 1390),
      ...new Array(110).fill(60_000),
    ]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: monday + i * 86_400_000,
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const wide = runBench(candles, { ...cfg, weeklyDCA: 50 }, new Macro200W(200, 3, 2.5))
    const tight = runBench(candles, { ...cfg, weeklyDCA: 50 }, new Macro200W(200, 3, 1.2))
    expect(wide.trades.length).toBeGreaterThan(0)
    expect(tight.stats.satsStrat).not.toBe(wide.stats.satsStrat)
  })

  test("EXEC-04: MA_CROSS seeds its position when the window opens mid-uptrend", () => {
    const candles: Ohlc[] = Array.from({ length: 200 }, (_, i) => {
      const p = 100 * Math.pow(1.005, i)
      return { time: monday + i * 86_400_000, open: p, high: p, low: p, close: p }
    })
    const res = runBench(candles, { ...cfg, weeklyDCA: 50 }, new MaCross("EMA", 21, 55, true))
    expect(res.trades.length).toBeGreaterThan(0)
    expect(res.stats.satsStrat).toBeGreaterThan(0)
  })

  test("EXEC-06: flat price after a jump reports no drawdown", () => {
    const prices = [...new Array(5).fill(100), ...new Array(75).fill(200)]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: monday + i * 86_400_000,
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(
      candles,
      { initialCapital: 1000, weeklyDCA: 200, feeRate: 0, slippageRate: 0, baseline: "PURE_DCA" },
      new MaCross("EMA", 2, 3, true),
    )
    expect(Math.abs(res.stats.mddBase)).toBeLessThan(0.02)
  })

  test("EXEC-03/05: a fixed startIndex gives every parameter set the same window and invested total", () => {
    const candles = flat(365, 100, monday)
    const cfgW = { ...cfg, weeklyDCA: 50, startIndex: 100 }
    const a = runBench(candles, cfgW, new MaCross("EMA", 10, 25, true))
    const b = runBench(candles, cfgW, new MaCross("EMA", 10, 200, true))
    expect(a.startIndex).toBe(100)
    expect(b.startIndex).toBe(100)
    expect(a.stats.days).toBe(b.stats.days)
    expect(a.stats.invested).toBe(b.stats.invested)
    expect(a.stats.satsBase).toBe(b.stats.satsBase)
    // Week-boundary crossing follows the calendar, not the weekday of the first candle.
    const fromWednesday = flat(365, 100, Date.UTC(2024, 0, 3))
    const c = runBench(fromWednesday, cfgW, new MaCross("EMA", 10, 25, true))
    expect(c.stats.invested).toBeGreaterThan(1000)
    // A feed missing Mondays is now refused instead of silently shifting the calendar.
    const noMondays = candles.filter((c) => new Date(c.time).getUTCDay() !== 1)
    expect(() => runBench(noMondays, cfgW, new MaCross("EMA", 10, 25, true))).toThrow(/missing daily candle/)
  })
})

describe("metrics guards (audit MET-01/10/16/17)", () => {
  test("a corrupt candle fails loudly instead of becoming a plausible zero", () => {
    const bad = flat(60, 100)
    bad[30] = { ...bad[30]!, close: NaN }
    expect(() => runBench(bad, cfg, new MaCross("EMA", 2, 3, true))).toThrow(/bad candle at index 30/)
    const zero = flat(60, 100)
    zero[10] = { ...zero[10]!, close: 0 }
    expect(() => runBench(zero, cfg, new MaCross("EMA", 2, 3, true))).toThrow(/bad candle/)
  })

  test("incoherent wicks, duplicates, out-of-order rows and missing days fail loudly", () => {
    const candle = () => new MaCross("EMA", 2, 3, true)

    const badHigh = flat(60, 100)
    badHigh[10] = { ...badHigh[10]!, high: 99 }
    expect(() => runBench(badHigh, cfg, candle())).toThrow(/bad candle at index 10/)

    const badLow = flat(60, 100)
    badLow[10] = { ...badLow[10]!, low: 101 }
    expect(() => runBench(badLow, cfg, candle())).toThrow(/bad candle at index 10/)

    const duplicate = flat(60, 100)
    duplicate[20] = { ...duplicate[20]!, time: duplicate[19]!.time }
    expect(() => runBench(duplicate, cfg, candle())).toThrow(/duplicate candle timestamp at index 20/)

    const unordered = flat(60, 100)
    unordered[20] = { ...unordered[20]!, time: unordered[18]!.time }
    expect(() => runBench(unordered, cfg, candle())).toThrow(/out-of-order candle at index 20/)

    const gap = flat(60, 100)
    for (let i = 20; i < gap.length; i++) {
      gap[i] = { ...gap[i]!, time: gap[i]!.time + 86_400_000 }
    }
    expect(() => runBench(gap, cfg, candle())).toThrow(/missing daily candle before index 20/)
  })

  test("a non-integer or negative startIndex is rejected", () => {
    const candles = flat(60, 100)
    expect(() => runBench(candles, { ...cfg, startIndex: NaN }, new MaCross("EMA", 2, 3, true))).toThrow()
    expect(() => runBench(candles, { ...cfg, startIndex: -5 }, new MaCross("EMA", 2, 3, true))).toThrow()
    expect(() => runBench(candles, { ...cfg, windowDays: 0 }, new MaCross("EMA", 2, 3, true))).toThrow()
  })

  test("undefined alpha is NaN, not a green zero", () => {
    const huge = flat(60, 2e11)
    const res = runBench(huge, { ...cfg, initialCapital: 250 }, new MaCross("EMA", 2, 3, true))
    expect(res.stats.satsBase).toBe(0)
    expect(Number.isNaN(res.stats.satsAlpha)).toBe(true)
  })

  test("fees, warmup provenance and final equity are asserted", () => {
    const prices = [100, 100, 100, 100, 50, 200, ...new Array(54).fill(200)]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, { ...cfg, startIndex: 3 }, new MaCross("EMA", 2, 3, true))
    expect(res.stats.warmup).toBe(3)
    expect(res.stats.indicatorWarmup).toBe(3)
    expect(res.stats.strategyFees).toBeGreaterThan(0)
    expect(res.stats.finalBase).toBeCloseTo(((1000 - 1000 * cfg.feeRate) / (100 * (1 + cfg.slippageRate))) * 200, 6)
    expect(res.stats.trades).toBe(res.trades.length)
  })

  test("a run ending in cash reads -100% sats alpha with a finite equity alpha", () => {
    // Rise, then a hard fall: the cross-under sells everything and flat prices
    // never trigger a rebuy, so the run ends holding cash only.
    const prices = [
      ...Array.from({ length: 30 }, (_, i) => 100 + i * 4),
      ...Array.from({ length: 15 }, (_, i) => 216 - i * 12),
      ...new Array(40).fill(48),
    ]
    const candles: Ohlc[] = prices.map((p, i) => ({
      time: Date.UTC(2024, 0, 1 + i),
      open: p,
      high: p,
      low: p,
      close: p,
    }))
    const res = runBench(candles, cfg, new MaCross("EMA", 2, 3, true))
    expect(res.points.at(-1)?.stratSats).toBe(0)
    expect(res.stats.satsAlpha).toBeCloseTo(-100, 6)
    // The dollar verdict is the honest one here — the card headlines it instead.
    expect(Number.isFinite(res.stats.equityAlpha)).toBe(true)
    expect(res.stats.equityAlpha).toBeGreaterThan(-100)
  })

  test("maxDrawdown skips non-finite points instead of poisoning or masking", () => {
    expect(maxDrawdown([1, NaN, 0.5])).toBeCloseTo(-0.5, 9)
    expect(maxDrawdown([NaN, 1, 0.5])).toBeCloseTo(-0.5, 9)
    expect(maxDrawdown([])).toBe(0)
  })
})

describe("maxDrawdown", () => {
  test("measures peak-to-trough", () => {
    expect(maxDrawdown([100, 150, 75, 150])).toBeCloseTo(-0.5, 9)
  })
})
