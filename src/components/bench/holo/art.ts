// The art under the foil: a rounded plate of soft cobalt, ice and cream blobs,
// seeded by the strategy id so each profile has its own constellation and the
// same profile always looks the same. Generated once per id and theme, as a PNG
// data URL: no binary in the repo, no CORS, and WebGL-safe (an <img> decoded
// from a data URL is exactly what the shader wants).

import type { Theme } from "@/lib/theme"

const WIDTH = 640
const HEIGHT = 400

const cache = new Map<string, string>()

/** FNV-1a then mulberry32: a stable stream of 0..1 values per id. */
function seededRandom(text: string): () => number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PALETTE: Record<Theme, { base: string; blobs: string[]; veil: string }> = {
  light: {
    base: "#f4f6fb",
    blobs: [
      "rgba(49, 87, 213, 0.34)",
      "rgba(163, 194, 255, 0.52)",
      "rgba(255, 244, 214, 0.85)",
      "rgba(255, 255, 255, 0.7)",
    ],
    veil: "rgba(255, 255, 255, 0.22)",
  },
  dark: {
    base: "#0f1216",
    blobs: [
      "rgba(49, 87, 213, 0.55)",
      "rgba(120, 160, 255, 0.26)",
      "rgba(255, 244, 214, 0.14)",
      "rgba(255, 255, 255, 0.06)",
    ],
    veil: "rgba(255, 255, 255, 0.03)",
  },
}

/** PNG data URL for one strategy's art, or "" where there is no canvas (SSR,
 *  tests). Memoised: four cards and a theme flip cost at most eight renders. */
export function holoArt(id: string, theme: Theme): string {
  const key = `${id}:${theme}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  if (typeof document === "undefined") return ""

  const canvas = document.createElement("canvas")
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext("2d")
  if (!ctx) return ""

  const palette = PALETTE[theme]
  const rand = seededRandom(id)
  ctx.fillStyle = palette.base
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  for (let i = 0; i < palette.blobs.length; i++) {
    const cx = WIDTH * (0.12 + rand() * 0.76)
    const cy = HEIGHT * (0.1 + rand() * 0.8)
    const r = Math.min(WIDTH, HEIGHT) * (0.22 + rand() * 0.4)
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    gradient.addColorStop(0, palette.blobs[i])
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)")
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  }

  // A raking light band, so the plate is not a flat wash under the foil.
  const sheen = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT)
  sheen.addColorStop(0, "rgba(0, 0, 0, 0)")
  sheen.addColorStop(0.45, palette.veil)
  sheen.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  const url = canvas.toDataURL("image/png")
  cache.set(key, url)
  return url
}
