import { describe, expect, test } from "bun:test"
import { base58check } from "@scure/base"
import { sha256 } from "@noble/hashes/sha2.js"
import { validateDescriptor } from "./descriptor"
import { deriveAddress, deriveChain, normalizeExtkey } from "./hd"

const BIP84_XPUB = "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V"
const BIP86_XPUB = "xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ"

function toVersion(extkey: string, version: number[]): string {
  const payload = base58check(sha256).decode(extkey).slice()
  payload.set(version, 0)
  return base58check(sha256).encode(payload)
}

describe("validateDescriptor", () => {
  test("accepts a p2wpkh address", () => {
    const d = validateDescriptor("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")
    expect(d).toEqual({ kind: "address", address: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", script: "p2wpkh" })
  })
  test("accepts a taproot address", () => {
    const d = validateDescriptor("bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297")
    expect(d.kind).toBe("address")
    if (d.kind === "address") expect(d.script).toBe("p2tr")
  })
  test("accepts base58 p2pkh and p2sh", () => {
    const p2pkh = validateDescriptor("1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2")
    const p2sh = validateDescriptor("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")
    expect(p2pkh.kind === "address" && p2pkh.script).toBe("p2pkh")
    expect(p2sh.kind === "address" && p2sh.script).toBe("p2sh-p2wpkh")
  })
  test("detects xpub/ypub/zpub and rejects tpub", () => {
    expect(validateDescriptor(BIP84_XPUB)).toEqual({ kind: "extkey", extkey: BIP84_XPUB, key: "xpub" })
    const zpub = toVersion(BIP84_XPUB, [0x04, 0xb2, 0x47, 0x46])
    expect(zpub.startsWith("zpub")).toBe(true)
    const d = validateDescriptor(zpub)
    expect(d.kind === "extkey" && d.key).toBe("zpub")
    expect(normalizeExtkey(zpub)).toBe(BIP84_XPUB)
    const tpub = toVersion(BIP84_XPUB, [0x04, 0x35, 0x87, 0xcf])
    const t = validateDescriptor(tpub)
    expect(t.kind).toBe("error")
    if (t.kind === "error") expect(t.reason).toContain("testnet")
  })
  test("rejects garbage and private keys by name", () => {
    expect(validateDescriptor("hello").kind).toBe("error")
    expect(validateDescriptor("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5").kind).toBe("error") // bad checksum
    const wif = validateDescriptor("L4rK1yDtCWekvXuE6oXD9jCYfFNV2cWRpVuPLBcCU2z8TrisoyY1")
    expect(wif.kind).toBe("error")
    if (wif.kind === "error") expect(wif.reason).toContain("private key")
  })
})

describe("deriveAddress", () => {
  test("BIP84 vector receive indices", () => {
    expect(deriveAddress(BIP84_XPUB, "p2wpkh", 0, 0)).toBe("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu")
    expect(deriveAddress(BIP84_XPUB, "p2wpkh", 0, 1)).toBe("bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g")
  })
  test("BIP86 vector taproot index 0", () => {
    expect(deriveAddress(BIP86_XPUB, "p2tr", 0, 0)).toBe("bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr")
  })
  test("chain runs are contiguous and deterministic", () => {
    const run = deriveChain(BIP84_XPUB, "p2wpkh", 1, 3, 3)
    expect(run).toEqual([
      { index: 3, address: run[0].address },
      { index: 4, address: run[1].address },
      { index: 5, address: run[2].address },
    ])
    expect(new Set(run.map((r) => r.address)).size).toBe(3)
  })
})
