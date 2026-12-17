import { describe, expect, test } from "bun:test"
import { THEME_COLORS, THEME_STORAGE_KEY, isTheme } from "./theme"

describe("theme constants", () => {
  test("storage key and per-appearance meta colours stay put", () => {
    expect(THEME_STORAGE_KEY).toBe("pzz-theme-v1")
    expect(THEME_COLORS).toEqual({ light: "#eff0f2", dark: "#0b0d0f" })
  })

  test("isTheme accepts only the two appearances", () => {
    expect(isTheme("light")).toBe(true)
    expect(isTheme("dark")).toBe(true)
    expect(isTheme("system")).toBe(false)
    expect(isTheme(null)).toBe(false)
  })
})
