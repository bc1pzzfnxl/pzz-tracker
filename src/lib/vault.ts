// The Vault: tracked Sources plus the display currency, persisted locally. No
// accounts, no sync — a JSON document in localStorage, tolerant to corruption.

import type { SpotCurrency } from "@/lib/mempool"
import { SPOT_CURRENCIES } from "@/lib/mempool"
import type { ActiveAddress } from "@/lib/btc/gap-scan"
import type { KeyStandard, ScriptStandard } from "@/lib/btc/descriptor"

/** Manual cost basis for a Source: what was actually put in, in the currency of the
    moment. Converted to the display currency when the toggle changes. */
export type Invested = { currency: SpotCurrency; fiat: number }

export type VaultSource = {
  id: string
  descriptor: string
  kind: "address" | "extkey"
  keyType?: KeyStandard
  label: string
  enabled: boolean
  addedAt: number
  /** Resolved by the gap scan for extkeys; the pasted address stands alone otherwise. */
  receipts?: ActiveAddress[]
  standard?: ScriptStandard
  nextReceiveAddress?: string
  lastScannedAt?: number
  /** Set by the user; when absent the PnL estimates from first-seen prices. */
  invested?: Invested
}

export type VaultState = {
  version: 1
  currency: SpotCurrency
  sources: VaultSource[]
}

export const DEFAULT_VAULT: VaultState = { version: 1, currency: "USD", sources: [] }

/** Shared with the inline head script that picks the boot skeleton variant. */
export const VAULT_STORAGE_KEY = "pzz-vault-v1"

/**
 * Whether a raw stored vault has no usable Source. Self-contained because
 * index.astro serializes it into the inline head script with
 * `String(bootVaultIsEmpty)` before hydration: it must not reference module
 * constants, imports or closures. normalizeVault validates each row through
 * this same function, so the boot skeleton and the wallet agree by construction.
 */
export function bootVaultIsEmpty(raw: string | null): boolean {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null
    const sources =
      parsed && typeof parsed === "object" && Array.isArray((parsed as { sources?: unknown }).sources)
        ? (parsed as { sources: unknown[] }).sources
        : []
    return !sources.some((s) => {
      if (!s || typeof s !== "object") return false
      const row = s as Record<string, unknown>
      return (
        typeof row.id === "string" &&
        typeof row.descriptor === "string" &&
        (row.kind === "address" || row.kind === "extkey") &&
        typeof row.label === "string"
      )
    })
  } catch {
    return true
  }
}

export function newSourceId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `src-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** Storage-backed read with a clean recovery path for corrupt JSON. */
export function loadVault(): VaultState {
  if (typeof localStorage === "undefined") return DEFAULT_VAULT
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY)
    if (!raw) return DEFAULT_VAULT
    return normalizeVault(JSON.parse(raw))
  } catch {
    return DEFAULT_VAULT
  }
}

export function saveVault(state: VaultState): void {
  if (typeof localStorage === "undefined") return
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(state))
}

export function normalizeVault(input: unknown): VaultState {
  if (!input || typeof input !== "object") return DEFAULT_VAULT
  const candidate = input as Partial<VaultState>
  const sources = Array.isArray(candidate.sources)
    ? candidate.sources
        .filter((s): s is VaultSource => !bootVaultIsEmpty(JSON.stringify({ sources: [s] })))
        .map((source) => ({ ...source, invested: normalizeInvested(source.invested) }))
    : []
  const currency =
    typeof candidate.currency === "string" && (SPOT_CURRENCIES as readonly string[]).includes(candidate.currency)
      ? (candidate.currency as SpotCurrency)
      : "USD"
  return { version: 1, currency, sources }
}

/** A manual cost basis is only usable when its currency and amount make sense. */
function normalizeInvested(input: unknown): Invested | undefined {
  if (!input || typeof input !== "object") return undefined
  const candidate = input as Partial<Invested>
  if (typeof candidate.currency !== "string" || !(SPOT_CURRENCIES as readonly string[]).includes(candidate.currency)) return undefined
  if (typeof candidate.fiat !== "number" || !Number.isFinite(candidate.fiat) || candidate.fiat < 0) return undefined
  return { currency: candidate.currency as SpotCurrency, fiat: candidate.fiat }
}

export function upsertSource(state: VaultState, source: VaultSource): VaultState {
  const index = state.sources.findIndex((s) => s.descriptor === source.descriptor || s.id === source.id)
  const sources = index >= 0 ? state.sources.map((s, i) => (i === index ? { ...s, ...source, id: s.id } : s)) : [...state.sources, source]
  return { ...state, sources }
}

export function removeSource(state: VaultState, id: string): VaultState {
  return { ...state, sources: state.sources.filter((s) => s.id !== id) }
}

/** Reinsert a removed Source at its old position; a no-op when its id is already back. */
export function restoreSource(state: VaultState, source: VaultSource, index: number): VaultState {
  if (state.sources.some((s) => s.id === source.id)) return state
  const sources = [...state.sources]
  sources.splice(Math.max(0, Math.min(index, sources.length)), 0, source)
  return { ...state, sources }
}

/** Rename a Source; an empty or whitespace-only label keeps the current one. */
export function renameSource(state: VaultState, id: string, label: string): VaultState {
  const next = label.trim().slice(0, 32)
  if (!next) return state
  return { ...state, sources: state.sources.map((s) => (s.id === id ? { ...s, label: next } : s)) }
}

export function toggleSource(state: VaultState, id: string): VaultState {
  return { ...state, sources: state.sources.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)) }
}

export function setCurrency(state: VaultState, currency: SpotCurrency): VaultState {
  return { ...state, currency }
}

/** Set or clear a Source's manual cost basis. */
export function setInvested(state: VaultState, id: string, invested: Invested | null): VaultState {
  return {
    ...state,
    sources: state.sources.map((source) => (source.id === id ? { ...source, invested: invested ?? undefined } : source)),
  }
}

/** The addresses a Source resolves to today (extkeys use their scanned receipts). */
export function addressesOf(source: VaultSource): string[] {
  return source.kind === "address" ? [source.descriptor] : (source.receipts ?? []).map((receipt) => receipt.address)
}

/** Every address the wallet needs today: pasted addresses plus scanned extkey receipts. */
export function watchedAddresses(state: VaultState): string[] {
  const out: string[] = []
  for (const source of state.sources) {
    if (!source.enabled) continue
    if (source.kind === "address") out.push(source.descriptor)
    else for (const receipt of source.receipts ?? []) out.push(receipt.address)
  }
  return [...new Set(out)]
}

export function shortLabel(descriptor: string): string {
  return descriptor.length <= 12 ? descriptor : `${descriptor.slice(0, 6)}…${descriptor.slice(-4)}`
}
