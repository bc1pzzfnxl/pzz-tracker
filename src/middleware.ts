import { defineMiddleware } from "astro:middleware"

/** Baseline hardening for every Worker-rendered page and API response. The
 *  app needs no framing, MIME sniffing, sensors or third-party script origins;
 *  a narrow CSP ceiling closes framing/base-tag/plugin paths without blocking
 *  the bundler's module scripts or the inline boot/theme snippets. */
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
}

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next()
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
})
