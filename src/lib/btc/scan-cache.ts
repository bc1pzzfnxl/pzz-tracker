// Per-xpub scan cache in localStorage: the expensive gap scan result, kept so a
// reload does not re-derive and re-query hundreds of addresses. Shape follows the
// old `btc_hd_cache_v1` contract (nextReceiveAddress + lastScannedAt are the keys
// a future refresh needs).

import type { ActiveAddress, GapScanResult } from "./gap-scan"
import type { ScriptStandard } from "./descriptor"

export type HdCacheEntry = {
  standard: ScriptStandard
  activeAddresses: ActiveAddress[]
  nextReceiveAddress: string
  lastScannedAt: number
}

const STORAGE_KEY = "pzz-hd-cache-v1"

type Store = Record<string, HdCacheEntry>

function storage(): Storage | undefined {
  return typeof localStorage === "undefined" ? undefined : localStorage
}

export function readHdCache(): Store {
  const raw = storage()?.getItem(STORAGE_KEY)
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Store
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

export function getHdCache(extkey: string): HdCacheEntry | undefined {
  return readHdCache()[extkey]
}

export function saveHdCache(extkey: string, result: GapScanResult): void {
  const current = readHdCache()
  current[extkey] = {
    standard: result.standard,
    activeAddresses: result.activeAddresses,
    nextReceiveAddress: result.nextReceiveAddress,
    lastScannedAt: result.lastScannedAt,
  }
  storage()?.setItem(STORAGE_KEY, JSON.stringify(current))
}

export function clearHdCache(extkey?: string): void {
  const target = storage()
  if (!target) return
  if (!extkey) {
    target.removeItem(STORAGE_KEY)
    return
  }
  const current = readHdCache()
  delete current[extkey]
  target.setItem(STORAGE_KEY, JSON.stringify(current))
}
