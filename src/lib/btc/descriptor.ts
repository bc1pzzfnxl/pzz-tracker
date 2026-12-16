// Descriptor validation: an address or an Extended PubKey, never a private key.
// Shape-level checks happen here; the address checksums are verified too so a
// pasted typo never reaches the network.

import { bech32, bech32m, base58check } from "@scure/base"
import { sha256 } from "@noble/hashes/sha2.js"

export type ScriptStandard = "p2pkh" | "p2sh-p2wpkh" | "p2wpkh" | "p2wsh" | "p2tr"
export type KeyStandard = "xpub" | "ypub" | "zpub"

export type Descriptor =
  | { kind: "address"; address: string; script: ScriptStandard }
  | { kind: "extkey"; extkey: string; key: KeyStandard }
  | { kind: "descriptor"; extkey: string; key: KeyStandard; standard: ScriptStandard }
  | { kind: "error"; reason: string }

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/
const BECH32_HRP = "bc"

/** SLIP-132 version bytes → the standard the key names, 4 bytes each. */
const KEY_VERSIONS: Array<{ version: string; key: KeyStandard }> = [
  { version: "0488b21e", key: "xpub" },
  { version: "049d7cb2", key: "ypub" },
  { version: "04b24746", key: "zpub" },
]
const PRIVATE_VERSIONS: Record<string, string> = {
  "0488ade4": "xprv",
  "049d7878": "yprv",
  "04b2430c": "zprv",
  "04358394": "tprv",
}
const TESTNET_VERSIONS: Record<string, string> = {
  "043587cf": "tpub",
  "044a5262": "upub",
  "045f1cf6": "vpub",
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

/** The key version's 4 bytes, or an error string (private key, testnet key, junk). */
function keyVersion(raw: string): { version: string } | { error: string } {
  let payload: Uint8Array
  try {
    payload = base58check(sha256).decode(raw)
  } catch {
    return { error: "This key is not a valid base58check key." }
  }
  if (payload.length !== 78) return { error: "This is not an extended key." }
  const version = bytesToHex(payload.slice(0, 4))
  if (PRIVATE_VERSIONS[version]) return { error: "Never paste a private key. Use its xpub instead." }
  if (TESTNET_VERSIONS[version]) return { error: "Testnet keys are not supported. Paste a mainnet key instead." }
  return { version }
}

/** Decode a base58 address body to detect p2pkh vs p2sh-p2wpkh (version byte 0 / 5). */
function base58Script(address: string): ScriptStandard | "error" {
  let payload: Uint8Array
  try {
    payload = base58check(sha256).decode(address)
  } catch {
    return "error"
  }
  if (payload.length !== 21) return "error"
  if (payload[0] === 0x00) return "p2pkh"
  if (payload[0] === 0x05) return "p2sh-p2wpkh"
  return "error"
}

/** The witness version plus payload length; both bech32 and bech32m are tried. */
function bech32Script(address: string): ScriptStandard | "error" {
  const lower = address.toLowerCase()
  for (const codec of [bech32, bech32m]) {
    try {
      const { prefix, words } = codec.decode(lower)
      if (prefix !== BECH32_HRP || words.length < 1) continue
      const version = words[0]
      const program = codec.fromWords(words.slice(1))
      if (version === 0 && program.length === 20) return "p2wpkh"
      if (version === 0 && program.length === 32) return "p2wsh"
      if (version === 1 && program.length === 32) return "p2tr"
    } catch {
      // try the other codec
    }
  }
  return "error"
}

export function validateDescriptor(raw: string): Descriptor {
  const value = raw.trim()
  if (!value) return { kind: "error", reason: "Paste an address, an extended pubkey or a descriptor." }
  if (value.includes("(")) return parseOutputDescriptor(value)

  const lower = value.toLowerCase()
  if (lower.startsWith("bc1")) {
    const script = bech32Script(value)
    if (script === "error") return { kind: "error", reason: "This address checksum does not match. Check for a typo or a missing character." }
    return { kind: "address", address: lower, script }
  }

  if (BASE58.test(value)) {
    // A WIF private key is base58 and 51–52 characters: refuse it by name before
    // the address length branch can swallow it.
    if (/^[5KLc9][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(value)) {
      return { kind: "error", reason: "Never paste a private key. Use its address or xpub instead." }
    }
    // A 78-byte extended key is ~111 characters; addresses are 26–35.
    if (value.length >= 100) {
      const version = keyVersion(value)
      if ("error" in version) return { kind: "error", reason: version.error }
      const known = KEY_VERSIONS.find((k) => k.version === version.version)
      if (!known) return { kind: "error", reason: "Only mainnet xpub, ypub and zpub keys are supported." }
      return { kind: "extkey", extkey: value, key: known.key }
    }
    const script = base58Script(value)
    if (script === "error") return { kind: "error", reason: "This address checksum does not match. Check for a typo or a missing character." }
    return { kind: "address", address: value, script }
  }

  // WIF private keys are base58 too but shorter than 26 in no valid case; the
  // explicit warning below catches the common K…/L…/5… paste.
  if (/^[5KLc9][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(value)) {
    return { kind: "error", reason: "Never paste a private key. Use its address or xpub instead." }
  }
  return { kind: "error", reason: "That is not a Bitcoin address or an extended pubkey. Check the value and try again." }
}

/** The key inside a wrapper: its origin `[fingerprint/84'/0'/0']` stripped and its
    relative `/0/*` suffix split off. */
function unwrapKey(value: string): { extkey: string; suffix: string } {
  let key = value.trim()
  if (key.startsWith("[")) {
    const close = key.indexOf("]")
    if (close > 0) key = key.slice(close + 1).trim()
  }
  const slash = key.indexOf("/")
  return slash === -1 ? { extkey: key, suffix: "" } : { extkey: key.slice(0, slash), suffix: key.slice(slash + 1) }
}

/**
 * Output descriptors, single-sig only: `addr()`, `wpkh()`, `sh(wpkh())`, `pkh()`
 * and `tr()` (key path). The checksum after `#` is ignored; the origin and the
 * `/0/*` suffix are stripped because the gap scan derives both chains itself.
 * Multisig (`wsh(sortedmulti(…))`) is refused by name rather than half-supported.
 */
function parseOutputDescriptor(raw: string): Descriptor {
  const body = raw.split("#")[0].trim()
  const lower = body.toLowerCase()
  const multisig = ["wsh(", "sh(wsh(", "multi(", "sortedmulti(", "sh(multi(", "sh(sortedmulti("]
  if (multisig.some((prefix) => lower.startsWith(prefix))) {
    return {
      kind: "error",
      reason: "Multisig and wsh descriptors are not supported yet. Paste a single-sig descriptor (wpkh, sh(wpkh), pkh, tr) or its addresses instead.",
    }
  }

  let standard: ScriptStandard
  let inner: string
  if (lower.startsWith("sh(wpkh(") && body.endsWith("))")) {
    standard = "p2sh-p2wpkh"
    inner = body.slice(8, -2)
  } else if (lower.startsWith("wpkh(") && body.endsWith(")")) {
    standard = "p2wpkh"
    inner = body.slice(5, -1)
  } else if (lower.startsWith("pkh(") && body.endsWith(")")) {
    standard = "p2pkh"
    inner = body.slice(4, -1)
  } else if (lower.startsWith("tr(") && body.endsWith(")")) {
    standard = "p2tr"
    inner = body.slice(3, -1)
    if (inner.includes(",")) {
      return { kind: "error", reason: "Taproot script trees are not supported. Use the key-path descriptor tr(xpub…/0/*)." }
    }
  } else if (lower.startsWith("addr(") && body.endsWith(")")) {
    const parsed = validateDescriptor(body.slice(5, -1).trim())
    return parsed.kind === "address" ? parsed : { kind: "error", reason: "addr() needs a valid mainnet address. Check the address inside addr()." }
  } else {
    return { kind: "error", reason: "Unrecognised descriptor. Use wpkh(…), sh(wpkh(…)), pkh(…) or tr(…)." }
  }

  const { extkey, suffix } = unwrapKey(inner)
  if (!suffix || !/^[01]\/\*$/.test(suffix)) {
    return { kind: "error", reason: "Account descriptors must end in /0/* or /1/*." }
  }
  const version = keyVersion(extkey)
  if ("error" in version) return { kind: "error", reason: version.error }
  const known = KEY_VERSIONS.find((k) => k.version === version.version)
  if (!known) return { kind: "error", reason: "Only mainnet xpub, ypub and zpub keys are supported." }
  return { kind: "descriptor", extkey, key: known.key, standard }
}
