import { describe, expect, test } from "bun:test"
import { runBench, type Ohlc } from "./engine"
import {
  alignPoints,
  axisValues,
  buildField,
  classifyProfile,
  contributionFor,
  defaultProfileRuns,
  evaluateGrid,
  gridAxes,
  resultEndsInCash,
  runSelection,
  sidebarProfiles,
  startIndexFor,
  type RunInputs,
} from "./run"
import { buildStrategy, defaultParams, describeStrategy } from "./strategies"
import { dayKey, windowBounds, windowStartIndex } from "./windows"

const money = {
  initialCapital: 1000,
  weeklyDCA: 0,
  feeRate: 0.001,
  slippageRate: 0.0005,
  baseline: "LUMP_SUM" as const,
}

function candles(count: number, price: (i: number) => number, start = Date.UTC(2024, 0, 1)): Ohlc[] {
  return Array.from({ length: count }, (_, i) => {
    const p = price(i)
    return { time: start + i * 86_400_000, open: p, high: p, low: p, close: p }
  })
}

const wave = (i: number) => 100 + 20 * Math.sin(i / 7) + i * 0.05

function rangeFor(list: Ohlc[], years = 1) {
  const first = Math.max(0, list.length - Math.round(years * 365))
  return { start: dayKey(list[first]!.time), end: dayKey(list[list.length - 1]!.time) }
}

function inputs(list: Ohlc[], years = 1): RunInputs {
  return { candles: list, range: rangeFor(list, years), money }
}

function okResult(selection: ReturnType<typeof runSelection>) {
  if (!selection.result?.ok) throw new Error("expected a successful run")
  return selection.result.value
}

describe("run policy", () => {
  test("selected run ok: ProfileRun matches the engine result and its flags", () => {
    const data = candles(800, wave)
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const strategy = buildStrategy(desc.id, values)
    const selection = runSelection(input, desc, values, strategy)
    const result = okResult(selection)
    const profile = selection.profile
    expect(profile).not.toBeNull()
    expect(profile!.available).toBe(true)
    expect(profile!.curve).toEqual(result.points.map((point) => point.stratEquity))
    expect(profile!.satsAlpha).toBe(result.stats.satsAlpha)
    expect(profile!.equityAlpha).toBe(result.stats.equityAlpha)
    expect(Number.isFinite(profile!.satsAlpha!)).toBe(true)
    expect(Number.isFinite(profile!.equityAlpha!)).toBe(true)
    expect(profile!.trades).toBe(result.stats.trades)
    expect(profile!.trades).toBeGreaterThan(0)
    expect(profile!.endsInCash).toBe(resultEndsInCash(result))
    expect(profile!.endsInCash).toBe((result.points.at(-1)?.stratSats ?? 0) === 0)
    expect(profile!.error).toBeNull()
    expect(profile!.reason).toBeNull()
    expect(result.startIndex).toBe(startIndexFor(data, input.range, strategy.warmup))
    expect(result.startIndex).toBeGreaterThanOrEqual(strategy.warmup)
  })

  test("endsInCash reads the final point, not a scrubbed frame", () => {
    const data = candles(85, (i) => (i < 30 ? 100 + i * 4 : i < 45 ? 216 - (i - 30) * 12 : 48))
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = { ...defaultParams(desc), fast: 2, slow: 3 }
    const strategy = buildStrategy(desc.id, values)
    const selection = runSelection(input, desc, values, strategy)
    const result = okResult(selection)
    expect(result.points.at(-1)?.stratSats).toBe(0)
    expect(selection.profile!.endsInCash).toBe(true)
    expect(resultEndsInCash(result)).toBe(true)
    const held = result.points.findIndex((point) => point.stratSats > 0)
    expect(held).toBeGreaterThanOrEqual(0)
    expect(resultEndsInCash({ points: result.points.slice(0, held + 1) })).toBe(false)
  })

  test("invalid params: build error row with invalidParams true and no run", () => {
    const data = candles(800, wave)
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = { ...defaultParams(desc), fast: 60, slow: 55 }
    const selection = runSelection(input, desc, values, undefined)
    expect(selection.result).toBeNull()
    const profile = selection.profile
    expect(profile).not.toBeNull()
    expect(profile!.available).toBe(false)
    expect(profile!.invalidParams).toBe(true)
    expect(profile!.error).toBe("Fast MA (60) must be shorter than slow MA (55).")
    expect(profile!.reason).toBeNull()
    expect(profile!.curve).toBeNull()

    const outcome = classifyProfile(input, desc, values)
    expect(outcome.result).toBeNull()
    expect(outcome.profile.available).toBe(false)
    expect(outcome.profile.invalidParams).toBe(true)
    expect(outcome.profile.error).toBe(profile!.error)
  })

  test("window too short: needs-window reason and engine shortfall message", () => {
    const data = candles(140, wave)
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = { ...defaultParams(desc), fast: 10, slow: 120 }
    const strategy = buildStrategy(desc.id, values)

    const outcome = classifyProfile(input, desc, values)
    expect(outcome.result).toBeNull()
    expect(outcome.profile.available).toBe(false)
    expect(outcome.profile.invalidParams).toBeFalsy()
    expect(outcome.profile.error).toBeNull()
    expect(outcome.profile.reason).toBe("Needs more history")
    expect(outcome.profile.curve).toBeNull()

    const selection = runSelection(input, desc, values, strategy)
    expect(selection.result?.ok).toBe(false)
    if (selection.result && !selection.result.ok) {
      expect(selection.result.error).toMatch(/needs at least/)
    }
    expect(selection.profile!.available).toBe(false)
    expect(selection.profile!.reason).toBe("Needs more history")
    expect(selection.profile!.error).toBeNull()
  })

  test("engine errors are classified as run errors, not invalid params", () => {
    const data = candles(800, wave)
    data[30] = { ...data[30]!, close: NaN }
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const outcome = classifyProfile(input, desc, values)
    expect(outcome.result).toBeNull()
    expect(outcome.profile.available).toBe(false)
    expect(outcome.profile.invalidParams).toBeFalsy()
    expect(outcome.profile.reason).toBeNull()
    expect(outcome.profile.error).toContain("bad candle at index 30")
  })

  test("default runs are reused by sidebar and envelope with no duplicate run", () => {
    // 1,800 candles in a 1Y window start at 1,435, past the 200W warmup (1,399),
    // so every profile shares the same window like the normal 2,920-candle feed.
    const data = candles(1800, wave)
    const input = inputs(data)
    const defaults = defaultProfileRuns(input)
    expect(defaults).toHaveLength(4)
    for (const outcome of defaults) {
      expect(outcome.result).not.toBeNull()
      expect(outcome.profile.available).toBe(true)
      const strategy = buildStrategy(outcome.profile.desc.id, defaultParams(outcome.profile.desc))
      expect(outcome.result!.startIndex).toBe(startIndexFor(data, input.range, strategy.warmup))
      expect(outcome.result!.startIndex).toBeGreaterThanOrEqual(strategy.warmup)
    }

    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const strategy = buildStrategy(desc.id, values)
    const selection = runSelection(input, desc, values, strategy)
    const result = okResult(selection)
    const profiles = sidebarProfiles(selection, desc.id, defaults)
    expect(profiles).toHaveLength(4)
    expect(profiles.find((p) => p.desc.id === desc.id)).toBe(selection.profile!)

    const field = buildField(desc.id, result, defaults)
    expect(field).not.toBeNull()
    expect(field!.runs).toHaveLength(4)
    expect(field!.runs[0].points).toBe(result.points)
    for (const run of field!.runs.slice(1)) {
      const outcome = defaults.find((d) => d.profile.desc.id === run.id)!
      // Same point array reference proves the band reused the sidebar's run.
      expect(run.points).toBe(outcome.result!.points)
      const row = profiles.find((p) => p.desc.id === run.id)!
      expect(row).toBe(outcome.profile)
      expect(row.curve).toEqual(outcome.result!.points.map((point) => point.stratEquity))
    }
    // On the normal feed every run shares the window, so aligned points line up
    // index for index with the same objects.
    field!.peloton.forEach((aligned, index) => {
      const run = field!.runs[index + 1]
      const row = profiles.find((p) => p.desc.id === run.id)!
      expect(aligned).toHaveLength(result.points.length)
      aligned.forEach((point, i) => {
        expect(point).toBe(run.points[i])
        expect(point?.stratEquity).toBe(row.curve![i]!)
      })
    })
  })

  test("a later-starting profile is aligned by date and missing days stay absent", () => {
    const data = candles(200, wave)
    const input = inputs(data)
    const desc = describeStrategy("RSI_DCA")
    const values = defaultParams(desc)
    const strategy = buildStrategy(desc.id, values)
    const selection = runSelection(input, desc, values, strategy)
    const result = okResult(selection)
    expect(result.startIndex).toBe(strategy.warmup)

    const defaults = defaultProfileRuns(input)
    const macd = defaults.find((d) => d.profile.desc.id === "MACD_TREND")!
    expect(macd.result).not.toBeNull()
    const macdWarmup = buildStrategy("MACD_TREND", defaultParams(macd.profile.desc)).warmup
    expect(macd.result!.startIndex).toBe(macdWarmup)
    expect(macdWarmup).toBeGreaterThan(result.startIndex)

    const field = buildField(desc.id, result, defaults)
    expect(field).not.toBeNull()
    expect(field!.runs.map((run) => run.id)).toEqual(["RSI_DCA", "MA_CROSS", "MACD_TREND"])
    const macdRunIndex = field!.runs.findIndex((run) => run.id === "MACD_TREND")
    const macdRow = field!.peloton[macdRunIndex - 1]
    const lead = macdWarmup - result.startIndex
    expect(macdRow).toHaveLength(result.points.length)
    expect(macdRow.slice(0, lead).every((point) => point === undefined)).toBe(true)
    expect(macdRow[lead]).toBe(macd.result!.points[0])
    expect(macdRow[lead]!.t).toBe(result.points[lead]!.t)
    expect(macdRow.at(-1)).toBe(macd.result!.points.at(-1))
    expect(macdRow.filter((point) => point !== undefined)).toHaveLength(macd.result!.points.length)

    // The aligned curve matches the sidebar row's curve, padded with gaps not zeros.
    const profiles = sidebarProfiles(selection, desc.id, defaults)
    const macdProfile = profiles.find((p) => p.desc.id === "MACD_TREND")!
    const alignedCurve = macdRow.map((point) => point?.stratEquity ?? null)
    expect(alignedCurve).toEqual([...new Array(lead).fill(null), ...macdProfile.curve!])
    expect(alignedCurve.slice(0, lead).every((value) => value === null)).toBe(true)
  })

  test("alignPoints skips missing dates instead of shifting points", () => {
    const selected = [
      { t: 1, stratEquity: 1, baseEquity: 1, stratSats: 1, baseSats: 1 },
      { t: 2, stratEquity: 2, baseEquity: 2, stratSats: 2, baseSats: 2 },
      { t: 3, stratEquity: 3, baseEquity: 3, stratSats: 3, baseSats: 3 },
    ]
    const other = [
      { t: 2, stratEquity: 20, baseEquity: 20, stratSats: 20, baseSats: 20 },
      { t: 3, stratEquity: 30, baseEquity: 30, stratSats: 30, baseSats: 30 },
    ]
    const aligned = alignPoints(selected, other)
    expect(aligned).toHaveLength(3)
    expect(aligned[0]).toBeUndefined()
    expect(aligned[1]).toBe(other[0])
    expect(aligned[2]).toBe(other[1])
  })

  test("grid axes and values: six steps per axis, NaN for invalid combinations", () => {
    const data = candles(800, wave)
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const axes = gridAxes(desc, values)
    expect(axes).not.toBeNull()
    expect(axes!.axName).toBe("fast")
    expect(axes!.ayName).toBe("slow")
    expect(axes!.axDisplay).toBe("Fast MA")
    expect(axes!.ayDisplay).toBe("Slow MA")
    expect(axes!.xs).toContain(21)
    expect(axes!.ys.some((y) => Math.abs(y - 55) <= 1)).toBe(true)
    expect(axes!.xs.length).toBeGreaterThan(1)
    expect(axes!.ys.length).toBeGreaterThan(1)

    const fastSpec = desc.specs.find((s) => s.name === "fast")!
    expect(axisValues(fastSpec, 21)).toEqual(axes!.xs)

    const grid = evaluateGrid(input, desc, values, "sats")
    expect(grid).toHaveLength(axes!.ys.length)
    for (const row of grid) expect(row).toHaveLength(axes!.xs.length)
    const flat = grid.flat()
    expect(flat.some((v) => Number.isNaN(v))).toBe(true)
    expect(flat.some((v) => Number.isFinite(v))).toBe(true)
    const centerX = axes!.xs.indexOf(21)
    const centerY = axes!.ys.reduce(
      (best, y, i) => (Math.abs(y - 55) < Math.abs(axes!.ys[best] - 55) ? i : best),
      0,
    )
    expect(Number.isFinite(grid[centerY][centerX])).toBe(true)
    // fast >= slow is an invalid combination and must read NaN, not 0.
    const invalidX = axes!.xs.findIndex((xv) => xv >= axes!.ys[0])
    expect(invalidX).toBeGreaterThanOrEqual(0)
    expect(Number.isNaN(grid[0][invalidX])).toBe(true)
  })

  test("grid cells start at the date range or their own warmup, never before it", () => {
    // Short feed: the range starts at 0, so each cell's own warmup is its start.
    const data = candles(120, wave)
    const input = inputs(data)
    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const axes = gridAxes(desc, values)!
    const grid = evaluateGrid(input, desc, values, "sats")
    const fast = axes.xs[0]
    const slow = axes.ys[0]
    expect(fast).toBeLessThan(slow)
    const strategy = desc.build({ ...values, fast, slow })
    const bounds = windowBounds(data, input.range)!
    const expected = runBench(data.slice(0, bounds.end + 1), { ...money, startIndex: windowStartIndex(bounds, strategy.warmup) }, strategy)
    expect(grid[0][0]).toBeCloseTo(expected.stats.satsAlpha, 9)
  })

  test("startIndexFor floors the selected start date at the strategy warmup", () => {
    const short = candles(200, wave)
    expect(startIndexFor(short, rangeFor(short, 1), 55)).toBe(55)

    const wide = candles(2920, wave)
    const twoYears = rangeFor(wide, 2)
    expect(startIndexFor(wide, twoYears, 55)).toBe(2920 - 730)
    expect(startIndexFor(wide, twoYears, 2500)).toBe(2500)

    const early = { start: dayKey(wide[40]!.time), end: dayKey(wide[120]!.time) }
    expect(startIndexFor(wide, early, 55)).toBe(55)
    expect(startIndexFor(wide, { start: "not-a-date", end: dayKey(wide[10]!.time) }, 55)).toBe(0)
  })

  test("an end date before the last candle stops every run there", () => {
    const data = candles(800, wave)
    const base = inputs(data, 2)
    const input: RunInputs = {
      ...base,
      range: { start: dayKey(data[200]!.time), end: dayKey(data[499]!.time) },
    }
    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const strategy = buildStrategy(desc.id, values)
    const result = okResult(runSelection(input, desc, values, strategy))
    expect(result.startIndex).toBe(200)
    expect(result.points.at(-1)?.t).toBe(data[499]!.time)
    expect(result.stats.days).toBe(300)
    for (const outcome of defaultProfileRuns(input)) {
      if (outcome.result) expect(outcome.result.points.at(-1)?.t).toBe(data[499]!.time)
    }
  })

  test("an invalid or non-overlapping date range fails explicitly", () => {
    const data = candles(200, wave)
    const input: RunInputs = {
      ...inputs(data),
      range: { start: dayKey(data[100]!.time), end: dayKey(data[50]!.time) },
    }
    const desc = describeStrategy("MA_CROSS")
    const values = defaultParams(desc)
    const selection = runSelection(input, desc, values, undefined)
    expect(selection.result?.ok).toBe(false)
    if (selection.result && !selection.result.ok) {
      expect(selection.result.error).toBe("Choose a date range within the loaded history.")
    }
    expect(selection.profile?.reason).toBe("Choose a valid date range")
  })

  test("contributionFor counts the engine's weekly boundaries from the start", () => {
    const data = candles(70, () => 100, Date.UTC(2024, 0, 1))
    const plan = { initialCapital: 500, weeklyDCA: 100 }
    const contributed = contributionFor(data, 3, plan)
    expect(contributed).not.toBeNull()
    expect(contributed!.initial).toBe(500)
    expect(contributed!.deposits).toBeGreaterThan(8)
    expect(contributed!.total).toBe(500 + contributed!.deposits * 100)
    expect(contributionFor([], 0, plan)).toBeNull()
  })
})
