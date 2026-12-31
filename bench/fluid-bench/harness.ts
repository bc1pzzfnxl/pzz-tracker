// Browser harness for the fluid-Bench-slider wish proof.
//
// Measurement notes (pre-lock audit):
// - Local `astro preview` / proxy paths can stall module chunks for ~13 s in
//   this environment. The proof serves the built production assets from Bun
//   on 127.0.0.1 and launches Chromium with --no-proxy-server instead.
// - Headless rAF runs at ~30 fps here, so "dropped frames" is not a reliable
//   metric. The headline metric is Event Timing processing time
//   (processingEnd - processingStart) for keyboard steps on a Bench slider,
//   which is independent of vsync.
// - Engine compute is ~1.8 ms per run and ~3.7 ms for four default profiles;
//   the event cost is React/SVG chart work, not the backtest math.
// - One untimed warmup page is followed by fresh navigations for each timed
//   run; the median is taken over every keydown sample, and the IQR is printed.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { extname, join, resolve } from "node:path"

export const ROOT = resolve(import.meta.dir, "../..")
export const PROOF_DIR = import.meta.dir
export const STEPS = 12
export const GAP_MS = 90
export const RUNS = 7

export interface StepResult {
  procs: number[]
  count: number
  long: number[]
}

export interface Snapshot {
  text: string
  sliders: Array<{ label: string | null; now: string | null; text: string | null; disabled: string | null }>
  pressed: Array<{ text: string; pressed: string | null }>
  imgs: string[]
}

interface CdpPending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

class Cdp {
  private ws: WebSocket
  private next = 1
  private pending = new Map<number, CdpPending>()

  private constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String((event as MessageEvent).data)) as {
        id?: number
        result?: unknown
        error?: { message?: string }
      }
      if (msg.id == null) {
        if (process.env.WISH_DEBUG) console.error("CDP event", JSON.stringify(msg).slice(0, 400))
        return
      }
      const pending = this.pending.get(msg.id)
      if (!pending) return
      this.pending.delete(msg.id)
      if (msg.error) pending.reject(new Error(msg.error.message ?? "CDP error"))
      else pending.resolve(msg.result)
    })
  }

  static async connect(url: string): Promise<Cdp> {
    const ws = new WebSocket(url)
    await new Promise<void>((resolveOpen, rejectOpen) => {
      ws.addEventListener("open", () => resolveOpen(), { once: true })
      ws.addEventListener("error", () => rejectOpen(new Error("Could not open CDP socket")), { once: true })
    })
    return new Cdp(ws)
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    return new Promise((resolveSend, rejectSend) => {
      const id = this.next++
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  close(): void {
    this.ws.close()
  }
}

export function findChrome(): string {
  const playwrightDirs = [
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "ms-playwright") : "",
    join(process.env.HOME ?? process.env.USERPROFILE ?? "", ".cache", "ms-playwright"),
  ].filter((dir) => dir && existsSync(dir))
  for (const dir of playwrightDirs) {
    const versions = readdirSync(dir)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))
    for (const version of versions) {
      for (const rel of [
        "chrome-win64/chrome.exe",
        "chrome-linux/chrome",
        "chrome-linux64/chrome",
        "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      ]) {
        const hit = join(dir, version, rel)
        if (existsSync(hit)) return hit
      }
    }
  }
  const candidates = [
    process.env.WISH_CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/imput/Helium/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean) as string[]
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  for (const name of ["google-chrome", "chromium", "chromium-browser", "chrome", "msedge"]) {
    const hit = Bun.which(name)
    if (hit) return hit
  }
  throw new Error("No Chrome/Chromium found. Set WISH_CHROME to a browser executable.")
}

export function killTree(proc: { pid: number; kill: (signal?: number | NodeJS.Signals) => void }): void {
  if (process.platform === "win32") {
    Bun.spawnSync(["taskkill", "/PID", String(proc.pid), "/T", "/F"], { stdout: "ignore", stderr: "ignore" })
  } else {
    proc.kill()
  }
}

async function freePort(): Promise<number> {
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") })
  const port = server.port
  server.stop(true)
  return port
}

export async function runBuild(): Promise<void> {
  const res = Bun.spawnSync([process.execPath, "run", "build"], {
    cwd: ROOT,
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    stdout: "pipe",
    stderr: "pipe",
  })
  if (res.exitCode !== 0) {
    throw new Error(`build failed:\n${res.stdout.toString()}\n${res.stderr.toString()}`)
  }
}

export async function captureProductionHtml(): Promise<string> {
  const port = await freePort()
  const proc = Bun.spawn([process.execPath, "run", "preview", "--", "--port", String(port)], {
    cwd: ROOT,
    stdout: "ignore",
    stderr: "ignore",
  })
  try {
    const deadline = Date.now() + 45_000
    let lastError: unknown = null
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://localhost:${port}/`)
        if (res.ok) return await res.text()
        lastError = new Error(`preview answered ${res.status}`)
      } catch (error) {
        lastError = error
      }
      await Bun.sleep(250)
    }
    throw new Error(`preview did not answer on ${port}: ${String(lastError)}`)
  } finally {
    killTree(proc)
  }
}

export interface RunningApp {
  url: string
  stop: () => void
}

export function startStaticApp(html: string): RunningApp {
  const assetsDir = join(ROOT, ".cloudflare/output/v1/workers/default/assets")
  const candles = readFileSync(join(PROOF_DIR, "candles.json"))
  const types: Record<string, string> = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml",
    ".json": "application/json",
  }
  const assetsRoot = resolve(assetsDir)
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      const url = new URL(req.url)
      if (url.pathname === "/") {
        return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } })
      }
      if (url.pathname === "/api/v1/bench/candles") {
        return new Response(candles, { headers: { "content-type": "application/json" } })
      }
      if (url.pathname.startsWith("/api/")) {
        return new Response(JSON.stringify({ error: "not served by the proof" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        })
      }
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "")
      const file = resolve(assetsRoot, rel)
      if (file.startsWith(assetsRoot) && existsSync(file) && statSync(file).isFile()) {
        return new Response(Bun.file(file), {
          headers: { "content-type": types[extname(file)] ?? "application/octet-stream" },
        })
      }
      return new Response("not found", { status: 404 })
    },
  })
  return {
    url: `http://127.0.0.1:${server.port}/`,
    stop: () => server.stop(true),
  }
}

export interface Browser {
  cdp: Cdp
  close: () => void
}

const INIT_OBSERVERS = `(() => {
  try {
    localStorage.setItem("pzz-vault-v1", JSON.stringify({
      version: 1, currency: "USD",
      sources: [{ id: "s1", descriptor: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", kind: "address", label: "Main", enabled: true, addedAt: 1 }]
    }));
  } catch {}
  window.__wishErrors = [];
  window.addEventListener("error", (event) => window.__wishErrors.push(String(event.message || event.error)));
  window.addEventListener("unhandledrejection", (event) => window.__wishErrors.push("unhandledrejection: " + String(event.reason)));
  window.__wishEvents = [];
  window.__wishLong = [];
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__wishEvents.push({
          name: entry.name,
          start: entry.startTime,
          processingStart: entry.processingStart,
          processingEnd: entry.processingEnd,
          duration: entry.duration,
        });
      }
    }).observe({ type: "event", buffered: true, durationThreshold: 0 });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__wishLong.push(entry.duration);
    }).observe({ type: "longtask", buffered: true });
  } catch {}
})()`

export async function launchBrowser(): Promise<Browser> {
  const chrome = findChrome()
  const userDir = mkdtempSync(join(tmpdir(), "wish-fluid-chrome-"))
  const proc = Bun.spawn(
    [
      chrome,
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--no-proxy-server",
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--disable-back-forward-cache",
      "--disable-component-update",
      "--disable-component-extensions-with-background-pages",
      "--disable-default-apps",
      "--disable-sync",
      "--disable-extensions",
      "--disable-hang-monitor",
      "--enable-automation",
      "--password-store=basic",
      "--use-mock-keychain",
      "--disable-features=Translate,BackForwardCache",
      "--window-size=1440,1100",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "pipe" },
  )
  let stderr = ""
  let browserWs = ""
  let resolveWs: ((url: string) => void) | null = null
  const wsReady = new Promise<string>((resolveReady) => {
    resolveWs = resolveReady
  })
  const reader = proc.stderr.getReader()
  const pump = (async () => {
    const decoder = new TextDecoder()
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        stderr += decoder.decode(value)
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (match && !browserWs) {
          browserWs = match[1]
          resolveWs?.(browserWs)
        }
      }
    } catch {
      // The stream closes when the browser exits.
    }
  })()
  const timeout = new Promise<never>((_, rejectTimeout) =>
    setTimeout(() => rejectTimeout(new Error(`Chrome did not start:\n${stderr}`)), 20_000),
  )
  const wsUrl = await Promise.race([wsReady, timeout])
  const port = new URL(wsUrl).port
  let target = ""
  for (let attempt = 0; attempt < 80 && !target; attempt++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Array<{
        type: string
        webSocketDebuggerUrl?: string
      }>
      target = list.find((item) => item.type === "page" && item.webSocketDebuggerUrl)?.webSocketDebuggerUrl ?? ""
    } catch {}
    if (!target) await Bun.sleep(100)
  }
  if (!target) {
    killTree(proc)
    throw new Error("Chrome page target did not appear")
  }
  const cdp = await Cdp.connect(target)
  await cdp.send("Page.enable")
  await cdp.send("Runtime.enable")
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: INIT_OBSERVERS })
  let closed = false
  return {
    cdp,
    close: () => {
      if (closed) return
      closed = true
      try {
        cdp.close()
      } catch {}
      killTree(proc)
      void pump.catch(() => {})
      try {
        rmSync(userDir, { recursive: true, force: true })
      } catch {}
    },
  }
}

export async function evaluate<T>(cdp: Cdp, expression: string): Promise<T> {
  const result = (await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })) as {
    result?: { value?: T }
    exceptionDetails?: { text?: string; exception?: { description?: string } }
  }
  if (result.exceptionDetails) {
    throw new Error(
      `evaluate failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? expression}`,
    )
  }
  return result.result?.value as T
}

export async function setViewport(cdp: Cdp, width: number, height: number): Promise<void> {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false })
}

export async function waitFor(cdp: Cdp, expression: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      if (await evaluate<boolean>(cdp, expression)) return
    } catch {}
    await Bun.sleep(50)
  }
  throw new Error(`Timed out waiting for: ${expression}`)
}

export async function openBench(cdp: Cdp, url: string): Promise<void> {
  await evaluate(cdp, `window.__wishStale = true; true`).catch(() => {})
  await cdp.send("Page.navigate", { url })
  await waitFor(
    cdp,
    `location.href === ${JSON.stringify(url)} &&
      window.__wishStale === undefined &&
      document.querySelector("#boot-skeleton") === null &&
      document.querySelectorAll("header button").length >= 2`,
    30_000,
  )
  const clicked = await evaluate<boolean>(
    cdp,
    `(() => {
      const button = Array.from(document.querySelectorAll("header button")).find((b) => b.textContent.trim() === "Benchmark");
      if (!button) return false;
      button.click();
      return true;
    })()`,
  )
  if (!clicked) throw new Error("Benchmark nav button not found")
  await waitFor(
    cdp,
    `(() => {
      const pane = document.querySelector('[data-pane="bench"]');
      return !!pane &&
        !pane.hasAttribute("hidden") &&
        pane.getBoundingClientRect().width > 0 &&
        pane.innerText.includes("Rule lab") &&
        pane.querySelectorAll('[role="img"]').length >= 2;
    })()`,
    30_000,
  )
  await Bun.sleep(700)
}

export async function clickBenchButton(cdp: Cdp, text: string): Promise<void> {
  const clicked = await evaluate<boolean>(
    cdp,
    `(() => {
      const pane = document.querySelector('[data-pane="bench"]');
      if (!pane) return false;
      const button = Array.from(pane.querySelectorAll("button")).find((b) => (b.textContent || "").includes(${JSON.stringify(text)}));
      if (!button) return false;
      button.click();
      return true;
    })()`,
  )
  if (!clicked) throw new Error(`Bench button not found: ${text}`)
}

export async function focusSlider(cdp: Cdp, label: string): Promise<void> {
  const focused = await evaluate<boolean>(
    cdp,
    `(() => {
      const slider = document.querySelector('[data-pane="bench"] [role="slider"][aria-label="${label}"]');
      if (!slider) return false;
      slider.focus();
      return document.activeElement === slider;
    })()`,
  )
  if (!focused) throw new Error(`Slider not found or not focusable: ${label}`)
  await Bun.sleep(250)
}

export async function pressArrow(cdp: Cdp, gapMs = GAP_MS): Promise<void> {
  const key = {
    key: "ArrowRight",
    code: "ArrowRight",
    windowsVirtualKeyCode: 39,
    nativeVirtualKeyCode: 39,
  }
  await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key })
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...key })
  await Bun.sleep(gapMs)
}

export async function resetObservers(cdp: Cdp): Promise<void> {
  await evaluate<boolean>(cdp, `window.__wishEvents.length = 0; window.__wishLong.length = 0; true`)
}

export async function readSteps(cdp: Cdp): Promise<StepResult> {
  const raw = await evaluate<{ procs: number[]; count: number; long: number[] }>(
    cdp,
    `(() => {
      const keys = window.__wishEvents.filter((entry) => entry.name === "keydown");
      return {
        procs: keys.map((entry) => entry.processingEnd - entry.processingStart),
        count: keys.length,
        long: window.__wishLong.slice(),
      };
    })()`,
  )
  return {
    procs: raw.procs.map((n) => Number(n)),
    count: raw.count,
    long: raw.long.map((n) => Number(n)),
  }
}

export async function runSliderSteps(
  cdp: Cdp,
  label: string,
  steps: number,
  gapMs = GAP_MS,
): Promise<StepResult> {
  await focusSlider(cdp, label)
  await resetObservers(cdp)
  for (let i = 0; i < steps; i++) await pressArrow(cdp, gapMs)
  await Bun.sleep(450)
  return readSteps(cdp)
}

export async function takeSnapshot(cdp: Cdp): Promise<Snapshot> {
  return evaluate<Snapshot>(
    cdp,
    `(() => {
      const pane = document.querySelector('[data-pane="bench"]');
      const norm = (value) =>
        value
          .replace(/\\s+/g, " ")
          .trim()
          .replace(/\\b(fetched|loaded) [A-Z][a-z]{2} \\d{1,2}, \\d{4}, \\d{2}:\\d{2} UTC/g, "$1 <timestamp> UTC");
      return {
        text: norm(pane.innerText),
        sliders: Array.from(pane.querySelectorAll('[role="slider"]')).map((el) => ({
          label: el.getAttribute("aria-label"),
          now: el.getAttribute("aria-valuenow"),
          text: el.getAttribute("aria-valuetext"),
          disabled: el.getAttribute("aria-disabled"),
        })),
        pressed: Array.from(pane.querySelectorAll("button[aria-pressed]")).map((b) => ({
          text: norm(b.textContent || ""),
          pressed: b.getAttribute("aria-pressed"),
        })),
        imgs: Array.from(pane.querySelectorAll('[role="img"]')).map((el) => el.getAttribute("aria-label")),
      };
    })()`,
  )
}

export async function captureSnapshots(
  cdp: Cdp,
  url: string,
): Promise<{ main: Snapshot; heldOut: Snapshot }> {
  await setViewport(cdp, 1440, 1100)
  await openBench(cdp, url)
  const mainSteps = await runSliderSteps(cdp, "Weekly buy", 12)
  if (mainSteps.count !== 12) throw new Error(`main snapshot expected 12 keydown events, got ${mainSteps.count}`)
  await Bun.sleep(1200)
  const main = await takeSnapshot(cdp)

  await setViewport(cdp, 768, 900)
  await openBench(cdp, url)
  await clickBenchButton(cdp, "RSI Dip Accumulator")
  await waitFor(cdp, `(document.querySelector("#setup-title")?.textContent || "").includes("RSI Dip Accumulator")`)
  await Bun.sleep(600)
  const heldSteps = await runSliderSteps(cdp, "RSI Period", 5)
  if (heldSteps.count !== 5) throw new Error(`held-out snapshot expected 5 keydown events, got ${heldSteps.count}`)
  await Bun.sleep(1200)
  const heldOut = await takeSnapshot(cdp)
  await setViewport(cdp, 1440, 1100)
  return { main, heldOut }
}

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]
}
