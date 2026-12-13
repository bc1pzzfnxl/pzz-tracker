import { describe, expect, test } from "bun:test"
import {
  DEFAULT_VAULT,
  addressesOf,
  normalizeVault,
  removeSource,
  setCurrency,
  setInvested,
  shortLabel,
  toggleSource,
  upsertSource,
  watchedAddresses,
  type VaultSource,
} from "./vault"

const source = (overrides: Partial<VaultSource> = {}): VaultSource => ({
  id: "s1",
  descriptor: "bc1qexample",
  kind: "address",
  label: "Main",
  enabled: true,
  addedAt: 1,
  ...overrides,
})

describe("normalizeVault", () => {
  test("recovers defaults from junk", () => {
    expect(normalizeVault(null)).toEqual(DEFAULT_VAULT)
    expect(normalizeVault("nope")).toEqual(DEFAULT_VAULT)
    expect(normalizeVault({ sources: 3 })).toEqual(DEFAULT_VAULT)
  })
  test("keeps valid sources and drops broken rows", () => {
    const state = normalizeVault({ currency: "EUR", sources: [source(), { id: "x" }, null] })
    expect(state.currency).toBe("EUR")
    expect(state.sources).toHaveLength(1)
  })
  test("falls back to USD for a currency the spot feed cannot quote", () => {
    expect(normalizeVault({ currency: "XYZ" }).currency).toBe("USD")
    expect(normalizeVault({ currency: 42 }).currency).toBe("USD")
  })
})

describe("upsertSource", () => {
  test("adds then replaces by descriptor, keeping the original id", () => {
    let state = upsertSource(DEFAULT_VAULT, source())
    state = upsertSource(state, { ...source({ id: "other", descriptor: "bc1qexample" }), label: "Renamed" })
    expect(state.sources).toHaveLength(1)
    expect(state.sources[0]).toMatchObject({ id: "s1", label: "Renamed" })
  })
})

describe("toggles and currency", () => {
  test("remove and toggle by id", () => {
    const state = upsertSource(DEFAULT_VAULT, source())
    expect(toggleSource(state, "s1").sources[0].enabled).toBe(false)
    expect(removeSource(state, "s1").sources).toHaveLength(0)
  })
  test("currency is replaced, not merged", () => {
    expect(setCurrency(DEFAULT_VAULT, "JPY").currency).toBe("JPY")
  })
})

describe("watchedAddresses", () => {
  test("collects enabled addresses and extkey receipts, deduped", () => {
    let state = upsertSource(DEFAULT_VAULT, source())
    state = upsertSource(
      state,
      source({
        id: "s2",
        descriptor: "xpub…",
        kind: "extkey",
        receipts: [
          { address: "bc1qa", chain: 0, index: 0 },
          { address: "bc1qb", chain: 1, index: 0 },
        ],
      }),
    )
    state = upsertSource(state, source({ id: "s3", descriptor: "bc1qoff", enabled: false }))
    expect(watchedAddresses(state).sort()).toEqual(["bc1qa", "bc1qb", "bc1qexample"])
  })
  test("an xpub with no scan yet contributes nothing", () => {
    const state = upsertSource(DEFAULT_VAULT, source({ id: "s9", descriptor: "xpub…", kind: "extkey" }))
    expect(watchedAddresses(state)).toEqual([])
  })
})

describe("manual cost basis", () => {
  test("normalize keeps a valid invested amount and drops a broken one", () => {
    const good = normalizeVault({
      sources: [
        { ...source(), invested: { currency: "EUR", fiat: 12_000 } },
        { ...source({ id: "s2", descriptor: "bc1qb" }), invested: { currency: "XYZ", fiat: 5 } },
      ],
    })
    expect(good.sources[0].invested).toEqual({ currency: "EUR", fiat: 12_000 })
    expect(good.sources[1].invested).toBeUndefined()
  })

  test("setInvested sets then clears by id", () => {
    let state = upsertSource(DEFAULT_VAULT, source())
    state = setInvested(state, "s1", { currency: "USD", fiat: 20_000 })
    expect(state.sources[0].invested).toEqual({ currency: "USD", fiat: 20_000 })
    state = setInvested(state, "s1", null)
    expect(state.sources[0].invested).toBeUndefined()
  })

  test("addressesOf follows the source kind", () => {
    expect(addressesOf(source())).toEqual(["bc1qexample"])
    const extkey = source({ kind: "extkey", receipts: [{ address: "bc1qa", chain: 0, index: 0 }] })
    expect(addressesOf(extkey)).toEqual(["bc1qa"])
  })
})

describe("shortLabel", () => {
  test("truncates long descriptors, keeps short ones whole", () => {
    expect(shortLabel("abc")).toBe("abc")
    expect(shortLabel("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu")).toBe("bc1qcr…6fyu")
  })
})
