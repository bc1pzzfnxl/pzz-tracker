import { afterEach, describe, expect, test } from "bun:test"
import { cacheKey, withEdgeCache } from "./edge-cache"

class FakeCache {
  store = new Map<string, Response>()
  async match(request: Request): Promise<Response | undefined> {
    return this.store.get(request.url)?.clone()
  }
  async put(request: Request, response: Response): Promise<void> {
    this.store.set(request.url, response.clone())
  }
}

const originalCaches = (globalThis as { caches?: unknown }).caches

afterEach(() => {
  ;(globalThis as { caches?: unknown }).caches = originalCaches
})

describe("cacheKey", () => {
  test("drops the refresh escape hatch and keeps the other params", () => {
    const key = cacheKey(new Request("https://app.test/api/v1/bench/candles?days=2920&refresh=1"))
    expect(key.method).toBe("GET")
    expect(key.url).toBe("https://app.test/api/v1/bench/candles?days=2920")
  })

  test("keeps a plain GET request untouched", () => {
    const request = new Request("https://app.test/api/v1/bench/candles?days=2920")
    expect(cacheKey(request)).toBe(request)
  })
})

describe("withEdgeCache", () => {
  test("serves a stored response on the next request and tags it", async () => {
    const cache = new FakeCache()
    ;(globalThis as { caches?: unknown }).caches = { default: cache }
    let calls = 0
    const run = async () => {
      calls++
      return Response.json({ n: calls })
    }
    const url = "https://app.test/api/v1/bench/candles?days=2920"
    const first = await withEdgeCache(new Request(url), run, 3600)
    expect(first.headers.get("x-pzz-cache")).toBe("miss")
    expect(await first.json()).toEqual({ n: 1 })
    const second = await withEdgeCache(new Request(url), run, 3600)
    expect(second.headers.get("x-pzz-cache")).toBe("hit")
    expect(await second.json()).toEqual({ n: 1 })
    expect(calls).toBe(1)
  })

  test("bypass skips the read and overwrites the canonical entry", async () => {
    const cache = new FakeCache()
    ;(globalThis as { caches?: unknown }).caches = { default: cache }
    let calls = 0
    const run = async () => {
      calls++
      return Response.json({ n: calls })
    }
    const base = "https://app.test/api/v1/bench/candles?days=2920"
    await withEdgeCache(new Request(base), run, 3600)
    const refreshed = await withEdgeCache(new Request(`${base}&refresh=1`), run, 3600, { bypass: true })
    expect(refreshed.headers.get("x-pzz-cache")).toBe("bypass")
    expect(await refreshed.json()).toEqual({ n: 2 })
    // The canonical URL now serves the refreshed payload.
    const next = await withEdgeCache(new Request(base), run, 3600)
    expect(next.headers.get("x-pzz-cache")).toBe("hit")
    expect(await next.json()).toEqual({ n: 2 })
    expect(calls).toBe(2)
  })

  test("a cached hit judged stale runs upstream again and overwrites the canonical entry", async () => {
    const cache = new FakeCache()
    ;(globalThis as { caches?: unknown }).caches = { default: cache }
    let calls = 0
    const run = async () => {
      calls++
      return Response.json({ n: calls }, { headers: { "x-pzz-fetched-at": String(calls) } })
    }
    const url = "https://app.test/api/v1/bench/candles?days=2920"
    const isFresh = (res: Response) => res.headers.get("x-pzz-fetched-at") === "2"
    const first = await withEdgeCache(new Request(url), run, 3600, { isFresh })
    expect(first.headers.get("x-pzz-cache")).toBe("miss")
    expect(await first.json()).toEqual({ n: 1 })
    // The stored entry is stale by the predicate: the next request rebuilds it.
    const second = await withEdgeCache(new Request(url), run, 3600, { isFresh })
    expect(second.headers.get("x-pzz-cache")).toBe("miss")
    expect(await second.json()).toEqual({ n: 2 })
    const third = await withEdgeCache(new Request(url), run, 3600, { isFresh })
    expect(third.headers.get("x-pzz-cache")).toBe("hit")
    expect(await third.json()).toEqual({ n: 2 })
    expect(calls).toBe(2)
  })

  test("runs directly when no edge cache exists", async () => {
    ;(globalThis as { caches?: unknown }).caches = undefined
    const res = await withEdgeCache(new Request("https://app.test/x"), async () => Response.json({ ok: true }), 3600)
    expect(res.headers.get("x-pzz-cache")).toBeNull()
    expect(await res.json()).toEqual({ ok: true })
  })
})
