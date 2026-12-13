// Read-through edge cache over `caches.default` (Cloudflare Workers Cache API).
// All client traffic passes through these routes so requests against upstream stay
// well under mempool's free keyless allowance (ADR 0002 precedent, veille §4.4).
// POSTs are keyed as GETs at their URL, matching the bodyless data windows we use.

import { TTL } from "@/lib/mempool"

const EDGE = () => (globalThis as unknown as { caches?: { default: Cache } }).caches?.default

async function cacheable(
  request: Request,
  run: () => Promise<Response>,
  cacheSeconds: number,
): Promise<Response> {
  const cache = EDGE()
  if (!cache) return run()

  const key = request.method === "GET" ? request : new Request(request.url, { method: "GET" })
  const hit = await cache.match(key)
  if (hit) return stamp(hit, "hit")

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
    return shape("miss")
  }
  return stamp(fresh, "bypass")
}

/** Cache/match responses carry immutable headers: rebuild the header list. */
function stamp(source: Response, cacheTag: string): Response {
  const headers = new Headers(source.headers)
  headers.set("x-pzz-cache", cacheTag)
  return new Response(source.body, { status: source.status, headers })
}

export async function withEdgeCache(request: Request, run: () => Promise<Response>, seconds: number = TTL.spot) {
  return cacheable(request, run, seconds)
}
