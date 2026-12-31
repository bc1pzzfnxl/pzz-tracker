import { describe, expect, test } from "bun:test"
import { ENGINE_VERSION, runBench, type BenchConfig, type Ohlc } from "./engine"
import { buildRunManifest, formatRunManifest, hashCandles, manifestFileName } from "./manifest"
import { MaCross } from "./strategies"

const cfg: BenchConfig = {
  initialCapital: 1000,
  weeklyDCA: 50,
  feeRate: 0.001,
  slippageRate: 0.0005,
  baseline: "PURE_DCA",
}

function candles(count: number, start = Date.UTC(2024, 0, 1)): Ohlc[] {
  return Array.from({ length: count }, (_, i) => {
    const p = 100 + Math.sin(i / 5) * 8 + i * 0.05
    return {
      time: start + i * 86_400_000,
      open: p,
      high: p + 1,
      low: p - 1,
      close: p,
    }
  })
}

async function manifestFor(list: Ohlc[], generatedAt = Date.UTC(2026, 11, 31, 12, 0)) {
  const result = runBench(list, cfg, new MaCross("EMA", 21, 55, true))
  return buildRunManifest({
    strategyId: "MA_CROSS",
    strategyName: "Dual MA Crossover",
    params: { matype: "EMA", fast: 21, slow: 55, exitToFiat: true },
    selectedRange: {
      start: new Date(list[10]!.time).toISOString().slice(0, 10),
      end: new Date(list.at(-1)!.time).toISOString().slice(0, 10),
    },
    money: cfg,
    result,
    provenance: {
      source: "binance",
      fetchedAt: Date.UTC(2026, 11, 31, 11, 30),
      cache: "hit",
      candleCount: list.length,
    },
    candles: list,
    generatedAt,
  })
}

describe("run manifest", () => {
  test("captures strategy, assumptions, effective window, metrics and provenance", async () => {
    const list = candles(140)
    const manifest = await manifestFor(list)
    expect(manifest.manifestVersion).toBe(1)
    expect(manifest.engineVersion).toBe(ENGINE_VERSION)
    expect(manifest.generatedAt).toBe("2026-12-31T12:00:00.000Z")
    expect(manifest.strategy).toEqual({
      id: "MA_CROSS",
      name: "Dual MA Crossover",
      params: { matype: "EMA", fast: 21, slow: 55, exitToFiat: true },
    })
    expect(manifest.assumptions.feeBps).toBe(10)
    expect(manifest.assumptions.slippageBps).toBe(5)
    expect(manifest.money).toEqual({ initialCapital: 1000, weeklyDCA: 50, baseline: "PURE_DCA" })
    expect(manifest.window.selected.start).toBe("2024-01-11")
    expect(manifest.window.effective?.end).toBe("2024-05-19")
    expect(manifest.window.days).toBeGreaterThan(30)
    expect(manifest.window.warmupSkipped).toBe(45)
    expect(manifest.window.indicatorWarmup).toBe(55)
    expect(manifest.data.source).toBe("binance")
    expect(manifest.data.cache).toBe("hit")
    expect(manifest.data.candleCount).toBe(140)
    expect(manifest.data.lastCandle?.date).toBe("2024-05-19")
    expect(manifest.data.fetchedAtIso).toBe("2026-12-31T11:30:00.000Z")
    expect(manifest.data.snapshotHash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(manifest.result.invested).toBeGreaterThan(0)
  })

  test("hash is deterministic and changes with the candle series", async () => {
    const list = candles(60)
    const first = await hashCandles(list)
    const second = await hashCandles(list)
    expect(first).toBe(second)
    const changed = list.map((c, i) => (i === 40 ? { ...c, close: c.close + 1 } : c))
    expect(await hashCandles(changed)).not.toBe(first)
  })

  test("exported JSON is indented and file name is stable", async () => {
    const manifest = await manifestFor(candles(140))
    const text = formatRunManifest(manifest)
    expect(text.endsWith("\n")).toBe(true)
    expect(JSON.parse(text)).toEqual(manifest)
    expect(manifestFileName(manifest)).toBe(
      `pzz-bench-ma_cross-${manifest.window.selected.start}_${manifest.window.selected.end}.json`,
    )
  })

  test("carries no wallet, vault or key material", async () => {
    const manifest = await manifestFor(candles(140))
    const json = JSON.stringify(manifest)
    expect(json).not.toMatch(/vault|descriptor|xpub|address|private key|seed/i)
    expect(Object.keys(manifest).sort()).toEqual([
      "assumptions",
      "data",
      "engineVersion",
      "generatedAt",
      "manifestVersion",
      "money",
      "result",
      "strategy",
      "window",
    ])
  })
})
