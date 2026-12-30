// Persisted bench preferences. Auto-refresh defaults on; only an explicit "0"
// turns it off. Storage access is tolerant: private mode or quota errors fall
// back to the default instead of breaking the workbench.

export const AUTO_REFRESH_STORAGE_KEY = "pzz-tracker:bench-auto-refresh"

export interface PreferenceStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): PreferenceStorage | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadAutoRefresh(storage: PreferenceStorage | null = defaultStorage()): boolean {
  if (!storage) return true
  try {
    return storage.getItem(AUTO_REFRESH_STORAGE_KEY) !== "0"
  } catch {
    return true
  }
}

export function saveAutoRefresh(enabled: boolean, storage: PreferenceStorage | null = defaultStorage()): void {
  if (!storage) return
  try {
    storage.setItem(AUTO_REFRESH_STORAGE_KEY, enabled ? "1" : "0")
  } catch {
    // Storage unavailable: the toggle still works for the current session.
  }
}
