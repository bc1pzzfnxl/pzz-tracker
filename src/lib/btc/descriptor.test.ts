import { describe, expect, test } from "bun:test"
import { validateDescriptor } from "./descriptor"

/** BIP-84 test vector: the account-level xpub and its first receive address. */
const XPUB = "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V"
const FIRST_ADDRESS = "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu"

describe("validateDescriptor", () => {
  test("a bare xpub is still an extkey, not a descriptor", () => {
    expect(validateDescriptor(XPUB)).toEqual({ kind: "extkey", extkey: XPUB, key: "xpub" })
  })

  test("reads a single-sig descriptor with origin, suffix and checksum", () => {
    const parsed = validateDescriptor(`wpkh([d34db33f/84h/0h/0h]${XPUB}/0/*)#deadbeef`)
    expect(parsed).toEqual({ kind: "descriptor", extkey: XPUB, key: "xpub", standard: "p2wpkh" })
  })

  test("maps each wrapper to its script standard", () => {
    expect(validateDescriptor(`pkh(${XPUB}/0/*)`)).toMatchObject({ kind: "descriptor", standard: "p2pkh" })
    expect(validateDescriptor(`sh(wpkh(${XPUB}/0/*))`)).toMatchObject({ kind: "descriptor", standard: "p2sh-p2wpkh" })
    expect(validateDescriptor(`wpkh(${XPUB}/1/*)`)).toMatchObject({ kind: "descriptor", standard: "p2wpkh" })
    expect(validateDescriptor(`tr(${XPUB}/0/*)`)).toMatchObject({ kind: "descriptor", standard: "p2tr" })
  })

  test("addr() is just an address", () => {
    expect(validateDescriptor(`addr(${FIRST_ADDRESS})`)).toEqual({ kind: "address", address: FIRST_ADDRESS, script: "p2wpkh" })
  })

  test("requires an account suffix", () => {
    const parsed = validateDescriptor(`wpkh(${XPUB})`)
    expect(parsed.kind).toBe("error")
    expect(parsed.kind === "error" && parsed.reason).toContain("/0/*")
  })

  test("refuses multisig and taproot trees by name", () => {
    const multisig = validateDescriptor(`wsh(sortedmulti(2,${XPUB}/0/*,${XPUB}/1/*))`)
    expect(multisig.kind === "error" && multisig.reason).toContain("multisig")
    const tree = validateDescriptor(`tr(${XPUB}/0/*,{pk(${XPUB}/1/*)})`)
    expect(tree.kind === "error" && tree.reason).toContain("script trees")
  })

  test("refuses junk and private keys", () => {
    expect(validateDescriptor(`wpkh(notakey/0/*)`).kind).toBe("error")
    expect(validateDescriptor(`sh(wsh(wpkh(${XPUB}/0/*)))`).kind).toBe("error")
    const wif = validateDescriptor("L4rK1yDtCWekvXuE6oXD9jCYfFNV2cWRpVuPLBcCU2z8TrisoyY1")
    expect(wif.kind === "error" && wif.reason).toContain("private key")
  })
})
