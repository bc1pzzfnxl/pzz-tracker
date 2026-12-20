import { describe, expect, test } from "bun:test"
import {
  DEFAULT_VAULT,
  VAULT_STORAGE_KEY,
  addressesOf,
  bootVaultIsEmpty,
  normalizeVault,
  removeSource,
  renameSource,
  restoreSource,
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

describe("labels and restore", () => {
  test("renameSource trims and caps at 32 characters, ignoring blanks", () => {
    const state = upsertSource(DEFAULT_VAULT, source())
    const long = "A".repeat(40)
    expect(renameSource(state, "s1", "  Savings  ").sources[0].label).toBe("Savings")
    expect(renameSource(state, "s1", long).sources[0].label).toBe("A".repeat(32))
    expect(renameSource(state, "s1", "   ").sources[0].label).toBe("Main")
    expect(renameSource(state, "missing", "Nope").sources[0].label).toBe("Main")
  })

  test("restoreSource reinserts at its old index and never duplicates an id", () => {
    let state = upsertSource(DEFAULT_VAULT, source({ id: "s1", descriptor: "bc1qa" }))
    state = upsertSource(state, source({ id: "s2", descriptor: "bc1qb", label: "Second" }))
    state = upsertSource(state, source({ id: "s3", descriptor: "bc1qc", label: "Third" }))
    const removed = state.sources[1]
    const afterRemove = removeSource(state, "s2")
    const restored = restoreSource(afterRemove, removed, 1)
    expect(restored.sources.map((s) => s.id)).toEqual(["s1", "s2", "s3"])
    expect(restoreSource(restored, removed, 1)).toBe(restored)
  })
})

describe("shortLabel", () => {
  test("truncates long descriptors, keeps short ones whole", () => {
    expect(shortLabel("abc")).toBe("abc")
    expect(shortLabel("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu")).toBe("bc1qcr…6fyu")
  })
})

describe("bootVaultIsEmpty", () => {
  const valid = source()
  const rawOf = (sources: unknown) => JSON.stringify({ version: 1, currency: "USD", sources })
  const cases: Array<[string, string | null, boolean]> = [
    ["a valid address source", rawOf([valid]), false],
    ["a valid extkey source", rawOf([source({ kind: "extkey", descriptor: "xpub…" })]), false],
    ["a valid vault with a disabled source", rawOf([source({ enabled: false })]), false],
    ["missing id", rawOf([{ ...valid, id: undefined }]), true],
    ["wrong id", rawOf([{ ...valid, id: 7 }]), true],
    ["missing descriptor", rawOf([{ ...valid, descriptor: undefined }]), true],
    ["wrong descriptor", rawOf([{ ...valid, descriptor: 42 }]), true],
    ["wrong kind", rawOf([{ ...valid, kind: "xpub" }]), true],
    ["missing label", rawOf([{ ...valid, label: undefined }]), true],
    ["wrong label", rawOf([{ ...valid, label: 3 }]), true],
    ["a broken row beside a valid one", rawOf([null, { id: "x" }, valid]), false],
    ["only broken rows", rawOf([null, { id: "x" }]), true],
    ["an empty source list", rawOf([]), true],
    ["non-array sources", JSON.stringify({ sources: {} }), true],
    ["empty JSON", "{}", true],
    ["empty string", "", true],
    ["corrupt JSON", "{not json", true],
    ["null", null, true],
  ]

  test("matches normalizeVault's emptiness rule on every case", () => {
    for (const [label, raw, empty] of cases) {
      let normalizedEmpty = true
      try {
        normalizedEmpty = normalizeVault(raw ? JSON.parse(raw) : null).sources.length === 0
      } catch {
        normalizedEmpty = true
      }
      expect(bootVaultIsEmpty(raw), label).toBe(normalizedEmpty)
      expect(bootVaultIsEmpty(raw), label).toBe(empty)
    }
  })

  test("is self-contained when serialized into the inline head script", () => {
    const standalone = new Function("raw", `return (${String(bootVaultIsEmpty)})(raw)`) as (raw: string | null) => boolean
    for (const [label, raw] of cases) {
      expect(standalone(raw), label).toBe(bootVaultIsEmpty(raw))
    }
  })

  test("storage key is the one the head script reads", () => {
    expect(VAULT_STORAGE_KEY).toBe("pzz-vault-v1")
  })
})
