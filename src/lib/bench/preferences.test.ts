import { describe, expect, test } from "bun:test"
import {
  AUTO_REFRESH_STORAGE_KEY,
  loadAutoRefresh,
  saveAutoRefresh,
  type PreferenceStorage,
} from "./preferences"

function memoryStorage(seed: Record<string, string> = {}): PreferenceStorage {
  const data = new Map(Object.entries(seed))
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
  }
}

describe("auto-refresh preference", () => {
  test("defaults on when nothing is stored or no storage is available", () => {
    expect(loadAutoRefresh(memoryStorage())).toBe(true)
    expect(loadAutoRefresh(null)).toBe(true)
  })

  test("paused persists as 0 and resets to 1 when resumed", () => {
    const storage = memoryStorage()
    saveAutoRefresh(false, storage)
    expect(storage.getItem(AUTO_REFRESH_STORAGE_KEY)).toBe("0")
    expect(loadAutoRefresh(storage)).toBe(false)
    saveAutoRefresh(true, storage)
    expect(storage.getItem(AUTO_REFRESH_STORAGE_KEY)).toBe("1")
    expect(loadAutoRefresh(storage)).toBe(true)
  })

  test("a throwing storage falls back to on and never throws on save", () => {
    const broken: PreferenceStorage = {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => {
        throw new Error("blocked")
      },
    }
    expect(loadAutoRefresh(broken)).toBe(true)
    expect(() => saveAutoRefresh(false, broken)).not.toThrow()
  })
})
