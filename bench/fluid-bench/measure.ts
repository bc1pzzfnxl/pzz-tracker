// Fluid Bench slider proof: builds production, checks equivalence, then
// measures Event Timing processing time for keyboard steps on the Benchmark's
// "Weekly buy" slider. See harness.ts for measurement notes.

import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  ROOT,
  PROOF_DIR,
  RUNS,
  STEPS,
  captureProductionHtml,
  captureSnapshots,
  evaluate,
  launchBrowser,
  median,
  openBench,
  quantile,
  runBuild,
  runSliderSteps,
  startStaticApp,
  type Browser,
  type RunningApp,
} from "./harness"

function log(message: string): void {
  console.error(`[fluid-bench] ${message}`)
}

function runEquivalenceCommand(label: string, args: string[]): void {
  const res = Bun.spawnSync([process.execPath, ...args], {
    cwd: ROOT,
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    stdout: "pipe",
    stderr: "pipe",
  })
  if (res.exitCode !== 0) {
    throw new Error(
      `${label} failed:\n${res.stdout.toString().slice(-2000)}\n${res.stderr.toString().slice(-2000)}`,
    )
  }
  log(`${label}: ok`)
}

async function main(): Promise<void> {
  let app: RunningApp | null = null
  let browser: Browser | null = null
  let metric: number | null = null
  let spread: [number, number] = [Number.NaN, Number.NaN]
  let equivalence = false

  try {
    log("build")
    await runBuild()
    log("bun test")
    runEquivalenceCommand("bun test", ["test"])
    log("astro check")
    runEquivalenceCommand("astro check", ["run", "check"])

    const html = await captureProductionHtml()
    app = startStaticApp(html)
    browser = await launchBrowser()

    log("warmup")
    await openBench(browser.cdp, app.url)
    await runSliderSteps(browser.cdp, "Weekly buy", 4)

    const all: number[] = []
    const perRun: number[] = []
    for (let run = 0; run < RUNS; run++) {
      await openBench(browser.cdp, app.url)
      const step = await runSliderSteps(browser.cdp, "Weekly buy", STEPS)
      if (step.count !== STEPS) {
        throw new Error(`expected ${STEPS} keydown events on run ${run + 1}, got ${step.count}`)
      }
      perRun.push(median(step.procs))
      all.push(...step.procs)
      log(
        `run ${run + 1}: median ${median(step.procs).toFixed(1)}ms max ${Math.max(...step.procs).toFixed(1)}ms long ${step.long.reduce((a, b) => a + b, 0).toFixed(0)}ms`,
      )
    }
    metric = median(all)
    spread = [quantile(all, 0.25), quantile(all, 0.75)]
    log(
      `metric median ${metric.toFixed(2)}ms IQR ${spread[0].toFixed(2)}-${spread[1].toFixed(2)}ms per-run median ${median(perRun).toFixed(2)}ms (${perRun.map((value) => value.toFixed(1)).join(", ")})`,
    )

    log("snapshots")
    const snapshots = await captureSnapshots(browser.cdp, app.url)
    const expected = JSON.parse(readFileSync(join(PROOF_DIR, "baseline.json"), "utf8")) as unknown
    const matches = JSON.stringify(snapshots) === JSON.stringify(expected)
    if (!matches) log("snapshot mismatch: visible Benchmark output changed")
    const pageErrors = await evaluate<string[]>(browser.cdp, `window.__wishErrors || []`)
    if (pageErrors.length > 0) log(`page errors: ${pageErrors.join(" | ")}`)
    equivalence = matches && pageErrors.length === 0
  } catch (error) {
    log(`error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
    equivalence = false
  } finally {
    try {
      browser?.close()
    } catch {}
    try {
      app?.stop()
    } catch {}
  }

  const metricText = metric == null ? "NA" : `${metric.toFixed(2)}ms`
  const spreadText =
    Number.isFinite(spread[0]) && Number.isFinite(spread[1])
      ? `${spread[0].toFixed(2)}-${spread[1].toFixed(2)}ms`
      : "NA"
  console.log(`metric=${metricText} spread=${spreadText} equivalence=${equivalence ? "PASS" : "FAIL"}`)
  if (!equivalence) process.exitCode = 1
}

void main()
