// Read-through edge cache over `caches.default` (Cloudflare Workers Cache API).
// All client traffic passes through these routes so requests against upstream stay
// well under mempool's free keyless allowance (ADR 0002 precedent, veille §4.4).
// POSTs are keyed as GETs at their URL, matching the bodyless data windows we use.

import { TTL } from "@/lib/mempool"

const EDGE = () => (globalThis as unknown as { caches?: { default: Cache } }).caches?.default

export interface EdgeCacheOptions {
  /** Skip reading the cache and overwrite the canonical entry with a fresh response. */
  bypass?: boolean
  /** Decide whether a cached hit is still fresh; a stale hit re-runs upstream and overwrites the entry. */
  isFresh?: (response: Response) => boolean
}

/** The cache key for a request: GET, with the refresh escape hatch removed so a
 *  refreshed payload replaces the canonical entry instead of living beside it. */
export function cacheKey(request: Request): Request {
  const url = new URL(request.url)
  if (!url.searchParams.has("refresh")) {
    return request.method === "GET" ? request : new Request(request.url, { method: "GET" })
  }
  url.searchParams.delete("refresh")
  return new Request(url.toString(), { method: "GET" })
}

async function cacheable(
  request: Request,
  run: () => Promise<Response>,
  cacheSeconds: number,
  options: EdgeCacheOptions = {},
): Promise<Response> {
  const cache = EDGE()
  if (!cache) return run()

  const key = cacheKey(request)
  if (!options.bypass) {
    const hit = await cache.match(key)
    if (hit && (!options.isFresh || options.isFresh(hit))) return stamp(hit, "hit")
  }

  const fresh = await run()
  if (fresh.status === 200) {
    // workerd hands the body buffer to the first Response that reads it, so every
    // Response gets its own copy: one to store, one to serve.
    const bytes = new Uint8Array(await fresh.arrayBuffer())
    const shape = (tag: string) => {
      const headers = new Headers(fresh.headers)
      headers.set("Cache-Control", `public, max-age=${cacheSeconds}`)
      headers.set("x-pzz-cache", tag)
      return new Response(bytes.slice().buffer, { status: fresh.status, headers })
    }
    await cache.put(key, shape("miss"))
    return shape(options.bypass ? "bypass" : "miss")
  }
  return stamp(fresh, "bypass")
}

/** Cache/match responses carry immutable headers: rebuild the header list. */
function stamp(source: Response, cacheTag: string): Response {
  const headers = new Headers(source.headers)
  headers.set("x-pzz-cache", cacheTag)
  return new Response(source.body, { status: source.status, headers })
}

export async function withEdgeCache(
  request: Request,
  run: () => Promise<Response>,
  seconds: number = TTL.spot,
  options: EdgeCacheOptions = {},
) {
  return cacheable(request, run, seconds, options)
}
