// HD address derivation for watch-only xpubs: BIP-44 / 49 / 84 / 86, mainnet.
// Public derivation only — an Extended PubKey can derive its addresses but never
// sign, which is exactly the wallet-tracking surface we promise.

import { HDKey } from "@scure/bip32"
import { base58check } from "@scure/base"
import { p2pkh, p2sh, p2tr, p2wpkh } from "@scure/btc-signer"
import { sha256 } from "@noble/hashes/sha2.js"
import type { KeyStandard, ScriptStandard } from "./descriptor"

const XPUB_VERSION = new Uint8Array([0x04, 0x88, 0xb2, 0x1e])

/** SLIP-132 keys (ypub/zpub) are xpubs with an aliased version: restore it. */
export function normalizeExtkey(extkey: string): string {
  const payload = base58check(sha256).decode(extkey)
  if (payload[0] === XPUB_VERSION[0] && payload[1] === XPUB_VERSION[1] && payload[2] === XPUB_VERSION[2] && payload[3] === XPUB_VERSION[3]) {
    return extkey
  }
  const body = payload.slice()
  body.set(XPUB_VERSION, 0)
  return base58check(sha256).encode(body)
}

/** Script standards to probe for a key, most likely first. */
export function standardsForKey(key: KeyStandard): ScriptStandard[] {
  if (key === "zpub") return ["p2wpkh"]
  if (key === "ypub") return ["p2sh-p2wpkh"]
  // A bare xpub names no scheme; BIP-84 is the modern default, then legacy and
  // taproot (BIP-86) for wallets that only ever exported an xpub.
  return ["p2wpkh", "p2pkh", "p2sh-p2wpkh", "p2tr"]
}

export function deriveAddress(extkey: string, standard: ScriptStandard, chain: 0 | 1, index: number): string {
  const root = HDKey.fromExtendedKey(normalizeExtkey(extkey))
  const child = root.deriveChild(chain).deriveChild(index)
  const pubkey = child.publicKey
  if (!pubkey) throw new Error("xpub derivation returned no public key")

  switch (standard) {
    case "p2pkh":
      return requireAddress(p2pkh(pubkey).address)
    case "p2sh-p2wpkh":
      return requireAddress(p2sh(p2wpkh(pubkey)).address)
    case "p2wpkh":
      return requireAddress(p2wpkh(pubkey).address)
    case "p2tr":
      // BIP-86 wants the x-only internal key; @scure/btc-signer applies the
      // taproot output-key tweak from it.
      return requireAddress(p2tr(pubkey.slice(1)).address)
    case "p2wsh":
      throw new Error("xpub scanning does not probe p2wsh")
  }
}

function requireAddress(address: string | undefined): string {
  if (!address) throw new Error("payment has no address")
  return address
}

/** A contiguous run of derived addresses for one chain. */
export function deriveChain(
  extkey: string,
  standard: ScriptStandard,
  chain: 0 | 1,
  from: number,
  count: number,
): Array<{ index: number; address: string }> {
  return Array.from({ length: count }, (_, offset) => ({
    index: from + offset,
    address: deriveAddress(extkey, standard, chain, from + offset),
  }))
}
