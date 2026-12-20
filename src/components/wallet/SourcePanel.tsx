"use client"

import * as React from "react"
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Copy,
  Eye,
  EyeOff,
  Info,
  LoaderCircle,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Undo2,
} from "lucide-react"
import type { ScriptStandard } from "@/lib/btc/descriptor"
import { btcFromSats, formatFiat, satsToFiat } from "@/lib/btc/portfolio"
import { formatCurrencyParts, formatNumber, formatSats } from "@/lib/chart-format"
import { formatCount, plural } from "@/lib/locale"
import type { Spot, SpotCurrency } from "@/lib/mempool"
import type { Invested, VaultSource } from "@/lib/vault"
import { cn } from "@/lib/utils"
import { Modal } from "./Modal"
import { useWallet, type WalletStatus } from "./WalletProvider"

/**
 * Modal panel listing tracked Sources and the add form. No login, no sync.
 * Inside a row the data leads: name → balance (BTC hero, fiat second, sats
 * detail) → full descriptor → cost basis (left) / management (right).
 */

type RemovedSource = { source: VaultSource; index: number }

type SourceFormat = {
  kindLabel: string
  standardLabel: string
  standard: string
  help: string
}

const ADDRESS_FORMATS: Record<ScriptStandard, SourceFormat> = {
  p2wpkh: {
    kindLabel: "Address",
    standardLabel: "Native SegWit",
    standard: "p2wpkh",
    help: "A standard single-signature SegWit address. It uses less block space than legacy addresses and is accepted by every major wallet and exchange.",
  },
  "p2sh-p2wpkh": {
    kindLabel: "Address",
    standardLabel: "Nested SegWit",
    standard: "p2sh-p2wpkh",
    help: "A compatibility address starting with 3 that wraps a SegWit key. It is tracked as one balance.",
  },
  p2pkh: {
    kindLabel: "Address",
    standardLabel: "Legacy",
    standard: "p2pkh",
    help: "The original Bitcoin address format. Still supported everywhere, but it costs more to spend from.",
  },
  p2wsh: {
    kindLabel: "Address",
    standardLabel: "Script-hash SegWit",
    standard: "p2wsh",
    help: "A SegWit address that commits to a script instead of a single public key. Supported for watch-only balance tracking.",
  },
  p2tr: {
    kindLabel: "Address",
    standardLabel: "Taproot",
    standard: "p2tr",
    help: "A newer single-signature SegWit address with flexible spending conditions and lower fees.",
  },
}

const EXTKEY_FORMAT: SourceFormat = {
  kindLabel: "Extended public key",
  standardLabel: "Extended public key",
  standard: "xpub",
  help: "Reveals every address and balance in that account. It is watch-only and can never spend, so treat it as private.",
}

/** Older vault rows may predate the stored `standard`; read it from the address shape. */
function detectStandard(descriptor: string): ScriptStandard {
  const value = descriptor.toLowerCase()
  if (value.startsWith("bc1p")) return "p2tr"
  if (value.startsWith("bc1q")) return value.length === 62 ? "p2wsh" : "p2wpkh"
  if (value.startsWith("3")) return "p2sh-p2wpkh"
  return "p2pkh"
}

function formatFor(source: VaultSource): SourceFormat {
  if (source.kind === "extkey") {
    return { ...EXTKEY_FORMAT, standard: source.keyType ?? EXTKEY_FORMAT.standard }
  }
  return ADDRESS_FORMATS[source.standard ?? detectStandard(source.descriptor)] ?? ADDRESS_FORMATS.p2wpkh
}

/** One sats amount in BTC, trimmed of trailing zeros: 23,866.33 or 0.01234567. */
function formatBtcBalance(sats: number): string {
  return formatNumber(btcFromSats(sats), { maximumFractionDigits: 8 })
}

/** Refuse anything that could be key material before it reaches the tracker. */
function looksLikeSecret(value: string): boolean {
  const words = value.trim().split(/\s+/)
  if (words.length >= 12 && words.every((word) => /^[a-z]{3,8}$/i.test(word))) return true
  if (/^(xprv|tprv|yprv|zprv|vprv|uprv)/i.test(value)) return true
  if (/^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(value)) return true
  return /^[0-9a-f]{64}$/i.test(value)
}

/** Groups the integer part with a space every three digits; "1250000.5" → "1 250 000.5". */
function groupThousands(text: string): string {
  const [integer, ...rest] = text.split(".")
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, " ")
  return rest.length ? `${grouped}.${rest.join(".")}` : grouped
}

/** Removes the thousands spaces so the value can be parsed. */
function ungroupThousands(text: string): string {
  return text.replace(/\s+/g, "")
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Clipboard API can be blocked in insecure contexts; fall through to selection.
  }
  const area = document.createElement("textarea")
  area.value = text
  area.setAttribute("readonly", "")
  area.style.position = "fixed"
  area.style.top = "0"
  area.style.left = "-9999px"
  area.style.opacity = "0"
  document.body.appendChild(area)
  try {
    area.select()
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    document.body.removeChild(area)
  }
}

const ADD_FIELD_BASE =
  "h-11 w-full min-w-0 rounded-xl border bg-surface-base px-3 typo-label-02-regular text-fg-loud outline-none transition-[border-color,box-shadow] duration-150 ease-out placeholder:font-normal placeholder:text-fg-soft focus-visible:ring-2 motion-reduce:transition-none pointer-coarse:h-12 pointer-coarse:text-base"

export function SourcePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    vault,
    currency,
    portfolio: { totals },
    feeds: { error, spot, status },
    actions: { addSource, forgetSource, restoreSource, renameSource, flipSource, setInvested },
    scanning,
  } = useWallet()
  const uid = React.useId()
  const addNameId = `${uid}-add-name`
  const addDescriptorId = `${uid}-add-descriptor`
  const addErrorId = `${uid}-add-error`
  const securityId = `${uid}-security`
  const formatsId = `${uid}-formats`

  const [value, setValue] = React.useState("")
  const [name, setName] = React.useState("")
  const [formError, setFormError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [formatsOpen, setFormatsOpen] = React.useState(false)
  const [confirmId, setConfirmId] = React.useState<string | null>(null)
  const [removed, setRemoved] = React.useState<RemovedSource | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const undoButtonRef = React.useRef<HTMLButtonElement>(null)

  // Reopening always starts from a clean form, collapsed formats and disarmed removal.
  React.useEffect(() => {
    if (!open) return
    setValue("")
    setName("")
    setFormError(null)
    setNotice(null)
    setBusy(false)
    setFormatsOpen(false)
    setConfirmId(null)
    setRemoved(null)
  }, [open])

  // Transient feedback clears itself so stale banners never sit over the list.
  React.useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])

  // An armed removal disarms itself: the confirmation shouldn't wait forever.
  React.useEffect(() => {
    if (!confirmId) return
    const timer = window.setTimeout(() => setConfirmId(null), 6000)
    return () => window.clearTimeout(timer)
  }, [confirmId])

  // The removed row is already gone, so its Undo action takes focus.
  React.useEffect(() => {
    if (!removed) return
    undoButtonRef.current?.focus()
    const timer = window.setTimeout(() => setRemoved(null), 9000)
    return () => window.clearTimeout(timer)
  }, [removed])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const raw = value.trim()
    if (!raw) {
      setFormError("Paste an address, an xpub, or a single-sig descriptor first.")
      inputRef.current?.focus()
      return
    }
    if (looksLikeSecret(raw)) {
      setFormError("That looks like a seed phrase or private key. Never paste it here. Use a public address or xpub instead.")
      inputRef.current?.focus()
      return
    }
    setBusy(true)
    setFormError(null)
    setNotice(null)
    const result = await addSource(raw, name)
    setBusy(false)
    if (result.ok) {
      setValue("")
      setName("")
      setNotice("Source added. Its balance appears after the first sync.")
      inputRef.current?.focus()
      return
    }
    setFormError(result.error)
    inputRef.current?.focus()
  }

  const armRemove = (id: string) => setConfirmId(id)
  const cancelRemove = () => setConfirmId(null)

  const confirmRemove = (id: string) => {
    const index = vault.sources.findIndex((source) => source.id === id)
    if (index < 0) return
    const target = vault.sources[index]
    setConfirmId(null)
    forgetSource(id)
    setRemoved({ source: target, index })
  }

  const undoRemove = () => {
    if (!removed) return
    const restored = removed.source
    restoreSource(restored, removed.index)
    setRemoved(null)
    window.requestAnimationFrame(() => {
      document.getElementById(`${uid}-name-${restored.id}`)?.focus()
    })
  }

  const canSubmit = value.trim().length > 0 && !busy
  const count = vault.sources.length

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="sources-title"
      initialFocus={inputRef}
      className="max-w-3xl sm:max-w-3xl"
      title="Sources"
      badge={
        <span className="typo-label-01-medium inline-flex h-6 shrink-0 items-center rounded-full bg-surface-soft px-2.5 tabular-nums text-fg-normal">
          {formatCount(count)} {plural(count, "source")}
        </span>
      }
    >
      <form onSubmit={submit} noValidate aria-label="Add a source">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h3 className="typo-label-02-semibold text-fg-loud">Add a source</h3>
          <button
            type="button"
            aria-expanded={formatsOpen}
            aria-controls={formatsId}
            onClick={() => setFormatsOpen((current) => !current)}
            className="inline-flex h-8 shrink-0 select-none items-center gap-1.5 rounded-lg px-1.5 typo-label-02-medium text-fg-normal underline decoration-fg-soft underline-offset-4 outline-none transition-colors duration-150 ease-out hover:text-fg-loud hover:decoration-fg-loud motion-reduce:transition-none pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Info aria-hidden size={14} strokeWidth={2} />
            Supported formats
            <ChevronDown
              aria-hidden
              size={14}
              strokeWidth={2.25}
              className={cn(
                "transition-transform duration-150 ease-out motion-reduce:transition-none",
                formatsOpen && "rotate-180",
              )}
            />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] sm:items-end">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={addNameId} className="typo-label-02-medium leading-snug text-fg-normal">
              Name <span className="font-normal text-fg-soft">(optional)</span>
            </label>
            <input
              id={addNameId}
              name="source-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={32}
              autoComplete="off"
              placeholder="e.g. Savings"
              className={cn(
                ADD_FIELD_BASE,
                "border-[color:var(--border-control)] placeholder:font-sans focus-visible:border-focus focus-visible:ring-focus",
              )}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={addDescriptorId} className="typo-label-02-medium leading-snug text-fg-normal">
              Address, xpub, or descriptor
            </label>
            <input
              ref={inputRef}
              id={addDescriptorId}
              name="descriptor"
              type="text"
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                if (formError) setFormError(null)
                if (notice) setNotice(null)
              }}
              placeholder="bc1q…, xpub…, wpkh(…)"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={formError ? true : undefined}
              aria-describedby={formError ? `${addErrorId} ${securityId}` : securityId}
              className={cn(
                ADD_FIELD_BASE,
                "font-mono placeholder:font-sans",
                formError
                  ? "border-danger focus-visible:border-danger focus-visible:ring-danger"
                  : "border-[color:var(--border-control)] focus-visible:border-focus focus-visible:ring-focus",
              )}
            />
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className={cn(
              "inline-flex h-11 w-full shrink-0 select-none items-center justify-center rounded-xl border px-4 typo-label-02-semibold outline-none transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-12 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-white sm:w-auto",
              canSubmit
                ? "border-transparent bg-accent text-accent-on enabled:hover:bg-accent-strong"
                : "cursor-not-allowed border-border-sub bg-surface-soft text-fg-soft",
            )}
          >
            {busy ? "Adding…" : "Add source"}
          </button>
        </div>

        {formError && (
          <p
            id={addErrorId}
            role="alert"
            className="mt-2.5 flex items-start gap-2 typo-label-02-regular leading-snug text-danger-strong"
          >
            <CircleAlert aria-hidden size={15} strokeWidth={2.25} className="mt-0.5 shrink-0" />
            <span>{formError}</span>
          </p>
        )}

        {notice && !formError && (
          <p role="status" className="mt-2.5 flex items-start gap-2 typo-label-02-regular leading-snug text-positive-strong">
            <CircleCheck aria-hidden size={15} strokeWidth={2.25} className="mt-0.5 shrink-0" />
            <span>{notice}</span>
          </p>
        )}

        {scanning && (
          <p role="status" className="mt-2.5 flex items-start gap-2 typo-label-02-regular leading-snug text-fg-normal">
            <LoaderCircle
              aria-hidden
              size={15}
              strokeWidth={2.25}
              className="mt-0.5 shrink-0 animate-spin motion-reduce:animate-none"
            />
            <span>{scanning}</span>
          </p>
        )}

        {error && (
          <p role="alert" className="mt-2.5 flex items-start gap-2 typo-label-02-regular leading-snug text-danger-strong">
            <CircleAlert aria-hidden size={15} strokeWidth={2.25} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <p
          id={securityId}
          className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-data-border bg-data-soft px-3.5 py-2.5 typo-body-02-regular leading-snug text-data-strong"
        >
          <ShieldAlert aria-hidden size={16} strokeWidth={2.25} className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Watch-only.</span> Never paste a seed phrase or private key.
          </span>
        </p>

        <div
          id={formatsId}
          hidden={!formatsOpen}
          className="mt-2.5 rounded-xl border border-border-sub bg-surface-soft px-3.5 py-3"
        >
          <ul className="flex flex-col gap-1.5 typo-body-02-regular leading-snug text-fg-normal">
            <li>
              <span className="font-medium text-fg-loud">Addresses</span>{" "}
              <span className="font-mono">bc1q…, bc1p…, 1…, 3…</span>
            </li>
            <li>
              <span className="font-medium text-fg-loud">Extended public keys</span>{" "}
              <span className="font-mono">xpub, ypub, zpub</span>
            </li>
            <li>
              <span className="font-medium text-fg-loud">Single-sig descriptors</span>{" "}
              <span className="font-mono">wpkh, sh(wpkh), pkh, tr</span>
            </li>
          </ul>
          <p className="mt-2 typo-body-02-regular leading-snug text-fg-soft">Multisig descriptors aren&apos;t supported yet.</p>
        </div>
      </form>

      <ul aria-label="Tracked sources" className="mt-4 flex flex-col gap-3">
        {vault.sources.length === 0 && (
          <li className="rounded-2xl border border-dashed border-border-sub px-4 py-6 text-center">
            <p className="typo-label-03-semibold text-fg-loud">No sources yet</p>
            <p className="mt-1.5 typo-body-02-regular leading-relaxed text-fg-soft">
              Add a public address or xpub above to start tracking.
            </p>
          </li>
        )}
        {vault.sources.map((source) => {
          const balance = totals.bySource.find((total) => total.descriptor === source.descriptor)
          const sats = balance ? balance.confirmedSats + balance.pendingSats : null
          return (
            <SourceCard
              key={source.id}
              source={source}
              sats={sats}
              feedStatus={status}
              currency={currency}
              spot={spot}
              nameId={`${uid}-name-${source.id}`}
              confirming={confirmId === source.id}
              onRename={renameSource}
              onToggle={flipSource}
              onInvested={setInvested}
              onArmRemove={armRemove}
              onCancelRemove={cancelRemove}
              onConfirmRemove={confirmRemove}
            />
          )
        })}
      </ul>

      {removed && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border-sub bg-surface-soft px-3.5 py-3">
          <p role="status" className="min-w-0 typo-label-02-regular leading-snug text-fg-normal">
            <span className="font-semibold text-fg-loud">{removed.source.label}</span> removed from this browser.
          </p>
          <button
            ref={undoButtonRef}
            type="button"
            onClick={undoRemove}
            className="inline-flex h-9 shrink-0 select-none items-center justify-center gap-1.5 rounded-full border border-border-sub bg-surface-base px-3 typo-label-02-medium text-fg-loud outline-none transition-[transform,background-color,border-color] duration-150 ease-out hover:border-border-normal hover:bg-surface-subdued active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft"
          >
            <Undo2 aria-hidden size={14} strokeWidth={2.25} />
            Undo
          </button>
        </div>
      )}

      <footer className="mt-4 flex items-start gap-2 border-t border-border-soft pt-3">
        <ShieldCheck aria-hidden size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-fg-soft" />
        <p className="typo-label-02-regular leading-snug text-fg-soft">
          Saved in this browser. Funds stay on-chain.
        </p>
      </footer>
    </Modal>
  )
}

function SourceCard({
  source,
  sats,
  feedStatus,
  currency,
  spot,
  nameId,
  confirming,
  onRename,
  onToggle,
  onInvested,
  onArmRemove,
  onCancelRemove,
  onConfirmRemove,
}: {
  source: VaultSource
  sats: number | null
  feedStatus: WalletStatus
  currency: SpotCurrency
  spot: Spot | null
  nameId: string
  confirming: boolean
  onRename: (id: string, label: string) => void
  onToggle: (id: string) => void
  onInvested: (id: string, invested: Invested | null) => void
  onArmRemove: (id: string) => void
  onCancelRemove: () => void
  onConfirmRemove: (id: string) => void
}) {
  const uid = React.useId()
  const formatId = `${uid}-format`
  const [nameDraft, setNameDraft] = React.useState(source.label)
  const [formatOpen, setFormatOpen] = React.useState(false)
  const cancelRef = React.useRef<HTMLButtonElement>(null)
  const removeRef = React.useRef<HTMLButtonElement>(null)

  const format = formatFor(source)
  const paused = !source.enabled
  const failed = feedStatus === "error"

  React.useEffect(() => {
    setNameDraft(source.label)
  }, [source.label])

  React.useEffect(() => {
    if (confirming) cancelRef.current?.focus()
  }, [confirming])

  const commitName = () => {
    const next = nameDraft.trim().slice(0, 32)
    if (next && next !== source.label) onRename(source.id, next)
    setNameDraft(next || source.label)
  }

  const cancelRemove = () => {
    onCancelRemove()
    window.requestAnimationFrame(() => removeRef.current?.focus())
  }

  return (
    <li
      className={cn(
        "sources-row-in rounded-2xl border bg-surface-soft p-4 transition-colors duration-200 ease-out motion-reduce:transition-none sm:p-5",
        confirming ? "border-danger-border" : "border-border-sub",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="relative min-w-0 basis-[11rem] grow">
          <label htmlFor={nameId} className="sr-only">
            Source name for {source.label}
          </label>
          <input
            id={nameId}
            type="text"
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
            maxLength={32}
            autoComplete="off"
            spellCheck={false}
            placeholder="Source name"
            title="Rename source"
            className="typo-heading-01-semibold h-9 w-full min-w-0 truncate rounded-lg border-0 bg-transparent py-1 pr-7 text-fg-loud outline-none transition-[background-color,box-shadow] duration-150 ease-out placeholder:font-normal placeholder:text-fg-soft hover:bg-surface-base focus-visible:bg-surface-base focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:h-11 motion-reduce:transition-none"
          />
          <Pencil
            aria-hidden
            size={14}
            strokeWidth={2}
            className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-icon-soft"
          />
        </div>

        <button
          type="button"
          aria-expanded={formatOpen}
          aria-controls={formatId}
          onClick={() => setFormatOpen((open) => !open)}
          className={cn(
            "inline-flex h-7 shrink-0 select-none items-center gap-1.5 rounded-full border px-2.5 typo-label-01-medium outline-none transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft",
            formatOpen
              ? "border-border-normal bg-surface-subdued text-fg-loud"
              : "border-border-sub bg-surface-base text-fg-normal hover:border-border-normal hover:text-fg-loud",
          )}
        >
          <span>{format.standardLabel}</span>
          <span className="font-mono text-fg-soft">{format.standard}</span>
          <Info aria-hidden size={12} strokeWidth={2} className="text-icon-soft" />
          <span className="sr-only"> — explain format</span>
        </button>
      </div>

      <p
        id={formatId}
        hidden={!formatOpen}
        className="mt-2.5 rounded-xl border border-border-sub bg-surface-base px-3.5 py-2.5 typo-body-02-regular leading-relaxed text-fg-normal"
      >
        <span className="font-semibold text-fg-loud">
          {format.standardLabel} ({format.standard}).
        </span>{" "}
        {format.help}
      </p>

      <div className="mt-3.5">
        <p className="typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">Balance</p>
        {paused ? (
          <div className="mt-2">
            <p className="flex items-center gap-2 typo-heading-02-semibold text-fg-normal">
              <EyeOff aria-hidden size={18} strokeWidth={2.25} className="shrink-0" />
              Paused
            </p>
            <p className="mt-1.5 typo-body-02-regular leading-snug text-fg-soft">
              Excluded from totals and activity until tracking is turned back on.
            </p>
          </div>
        ) : sats == null || feedStatus !== "ready" ? (
          <div className="mt-2">
            <p className="flex items-center gap-2 typo-heading-02-semibold text-fg-normal">
              {failed ? (
                <CircleAlert aria-hidden size={18} strokeWidth={2.25} className="shrink-0" />
              ) : (
                <LoaderCircle
                  aria-hidden
                  size={18}
                  strokeWidth={2.25}
                  className="shrink-0 animate-spin motion-reduce:animate-none"
                />
              )}
              {failed ? "Balance unavailable" : "Syncing…"}
            </p>
            <p className="mt-1.5 typo-body-02-regular leading-snug text-fg-soft">
              {failed
                ? "The balance feed did not answer. Try again in a moment."
                : "Its first balance appears after sync."}
            </p>
          </div>
        ) : (
          <>
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 tabular-nums">
              <span className="typo-heading-03-semibold leading-none text-fg-loud sm:typo-heading-04-semibold">
                {formatBtcBalance(sats)}
              </span>
              <span className="typo-label-04-semibold text-fg-normal">BTC</span>
            </p>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
              {spot && (
                <span className="typo-label-04-semibold text-fg-normal">
                  {formatFiat(satsToFiat(sats, spot[currency]), currency)}
                </span>
              )}
              <span className="typo-label-02-regular text-fg-soft">{formatSats(sats)}</span>
            </div>
          </>
        )}
      </div>

      <div className="mt-3.5 border-t border-border-sub pt-3">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 typo-label-01-semibold uppercase tracking-[0.08em] text-fg-normal">
            {format.kindLabel}
          </p>
          <CopyButton text={source.descriptor} label={format.kindLabel.toLowerCase()} name={source.label} />
        </div>
        <p className="mt-2 break-words font-mono typo-label-02-regular leading-6 text-fg-normal">
          <BreakableText text={source.descriptor} />
        </p>
      </div>

      <div className="mt-3.5 flex flex-col gap-4 border-t border-border-sub pt-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
        <InvestedField source={source} currency={currency} spot={spot} onSave={(invested) => onInvested(source.id, invested)} />

        <div className="flex flex-wrap items-center gap-2 sm:justify-end sm:pt-6">
          <button
            type="button"
            role="switch"
            aria-checked={source.enabled}
            onClick={() => onToggle(source.id)}
            className="inline-flex h-9 shrink-0 select-none items-center gap-2 rounded-full border border-border-sub bg-surface-base pl-2 pr-3 typo-label-02-medium text-fg-loud outline-none transition-[background-color,border-color,transform] duration-150 ease-out hover:border-border-normal active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft"
          >
            <span
              aria-hidden="true"
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 ease-out motion-reduce:transition-none",
                source.enabled ? "border-positive bg-positive" : "border-border-normal/60 bg-surface-subdued",
              )}
            >
              <span
                className={cn(
                  "h-3.5 w-3.5 rounded-full shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none",
                  source.enabled ? "translate-x-[1.125rem] bg-fg-loud" : "translate-x-0.5 bg-fg-soft",
                )}
              />
            </span>
            {source.enabled ? (
              <Eye aria-hidden size={14} strokeWidth={2.25} className="shrink-0 text-positive-strong" />
            ) : (
              <EyeOff aria-hidden size={14} strokeWidth={2.25} className="shrink-0 text-fg-soft" />
            )}
            <span className={source.enabled ? "text-fg-loud" : "text-fg-normal"}>
              {source.enabled ? "Tracked" : "Paused"}
            </span>
            <span className="sr-only">
              {" "}
              — {source.enabled ? "include" : "exclude"} {source.label} in totals and activity
            </span>
          </button>

          {confirming ? (
            <div
              className="flex flex-wrap items-center gap-2"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault()
                  event.stopPropagation()
                  cancelRemove()
                }
              }}
            >
              <span className="typo-label-02-medium text-danger-strong">Remove source?</span>
              <button
                ref={cancelRef}
                type="button"
                aria-label={`Cancel removing ${source.label}`}
                onClick={cancelRemove}
                className="inline-flex h-9 shrink-0 select-none items-center justify-center rounded-full border border-border-sub bg-surface-base px-3 typo-label-02-medium text-fg-normal outline-none transition-[transform,background-color,border-color,color] duration-150 ease-out hover:border-border-normal hover:text-fg-loud active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft"
              >
                Cancel
              </button>
              <button
                type="button"
                aria-label={`Remove ${source.label} from this browser`}
                onClick={() => onConfirmRemove(source.id)}
                className="inline-flex h-9 shrink-0 select-none items-center justify-center gap-1.5 rounded-full bg-danger px-3.5 typo-label-02-semibold text-danger-on outline-none transition-[transform,background-color] duration-150 ease-out hover:bg-danger-strong active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft"
              >
                <Trash2 aria-hidden size={14} strokeWidth={2.25} />
                Remove
              </button>
            </div>
          ) : (
            <button
              ref={removeRef}
              type="button"
              aria-label={`Remove ${source.label}`}
              onClick={() => onArmRemove(source.id)}
              className="inline-flex h-9 shrink-0 select-none items-center justify-center gap-1.5 rounded-full border border-transparent px-3 typo-label-02-medium text-fg-normal outline-none transition-[transform,background-color,border-color,color] duration-150 ease-out hover:border-danger-border hover:bg-danger-soft hover:text-danger-strong active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft"
            >
              <Trash2 aria-hidden size={14} strokeWidth={2} />
              Remove
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

function CopyButton({ text, label, name }: { text: string; label: string; name: string }) {
  const [state, setState] = React.useState<"idle" | "copied" | "failed">("idle")

  React.useEffect(() => {
    if (state === "idle") return
    const timer = window.setTimeout(() => setState("idle"), state === "copied" ? 1800 : 2600)
    return () => window.clearTimeout(timer)
  }, [state])

  const copied = state === "copied"
  const failed = state === "failed"

  const copy = async () => {
    const ok = await copyToClipboard(text)
    setState(ok ? "copied" : "failed")
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void copy()}
        title={`Copy full ${label}`}
        aria-label={`Copy ${label} for ${name}`}
        className={cn(
          "inline-flex h-8 min-w-[5.5rem] shrink-0 select-none items-center justify-center gap-1.5 rounded-full border px-3 typo-label-01-semibold outline-none transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft",
          copied
            ? "border-positive-border bg-positive-soft text-positive-strong"
            : failed
              ? "border-danger-border bg-danger-soft text-danger-strong"
              : "border-border-sub bg-surface-base text-fg-normal hover:border-border-normal hover:text-fg-loud",
        )}
      >
        {copied ? (
          <Check aria-hidden size={13} strokeWidth={2.5} />
        ) : failed ? (
          <CircleAlert aria-hidden size={13} strokeWidth={2.25} />
        ) : (
          <Copy aria-hidden size={13} strokeWidth={2} />
        )}
        <span>{copied ? "Copied" : failed ? "Failed" : "Copy"}</span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied
          ? `${label} copied to clipboard`
          : failed
            ? `Copy failed. Select the ${label} to copy it manually.`
            : ""}
      </span>
    </>
  )
}

function BreakableText({ text }: { text: string }) {
  const chunks = text.match(/.{1,4}/g) ?? [text]
  return (
    <>
      {chunks.map((chunk, index) => (
        <React.Fragment key={index}>
          {index > 0 && <wbr />}
          {chunk}
        </React.Fragment>
      ))}
    </>
  )
}

/** One source's manual cost basis, shown in the display currency and saved in it. */
function InvestedField({
  source,
  currency,
  spot,
  onSave,
}: {
  source: VaultSource
  currency: SpotCurrency
  spot: Spot | null
  onSave: (invested: Invested | null) => void
}) {
  const uid = React.useId()
  const inputId = `${uid}-input`
  const hintId = `${uid}-hint`
  const errorId = `${uid}-error`
  const inputRef = React.useRef<HTMLInputElement>(null)

  const stored = source.invested
  // Convert a cost basis entered in another currency to today's display currency
  // (an FX approximation); fall back to the stored amount when rates are missing.
  const rate = stored && spot && stored.currency !== currency ? spot[currency] / spot[stored.currency] : 1
  const shown = stored ? stored.fiat * rate : null
  const suffix = stored && (!spot || stored.currency === currency) ? stored.currency : currency

  const [draft, setDraft] = React.useState(shown != null ? groupThousands(String(Math.round(shown * 100) / 100)) : "")
  const [invalid, setInvalid] = React.useState(false)

  React.useEffect(() => {
    setDraft(shown != null ? groupThousands(String(Math.round(shown * 100) / 100)) : "")
    setInvalid(false)
  }, [shown])

  const commit = () => {
    const text = draft.trim()
    if (!text) {
      setInvalid(false)
      if (stored) onSave(null)
      return
    }
    const parsed = Number(ungroupThousands(text).replace(",", "."))
    if (!Number.isFinite(parsed) || parsed < 0) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setDraft(groupThousands(String(Math.round(parsed * 100) / 100)))
    onSave({ currency: suffix, fiat: parsed })
  }

  const clear = () => {
    setInvalid(false)
    setDraft("")
    if (stored) onSave(null)
    inputRef.current?.focus()
  }

  const symbol = formatCurrencyParts(0, { currency: suffix }).symbol || suffix
  const hasValue = stored != null || draft.length > 0

  return (
    <div className="w-full min-w-0 sm:w-60">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <label htmlFor={inputId} className="typo-label-02-medium leading-snug text-fg-normal">
          Invested <span className="font-normal text-fg-soft">({suffix})</span>
        </label>
        {hasValue && (
          <button
            type="button"
            onClick={clear}
            aria-label={`Clear invested amount for ${source.label}`}
            className="inline-flex h-7 shrink-0 select-none items-center justify-center rounded-md px-1.5 typo-label-02-medium text-fg-soft outline-none transition-colors duration-150 ease-out hover:text-danger-strong motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:min-w-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Clear
          </button>
        )}
      </div>

      <div className="relative mt-1.5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center typo-label-02-medium text-fg-soft"
        >
          {symbol}
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={20}
          value={draft}
          placeholder="Optional"
          onChange={(event) => {
            setDraft(groupThousands(event.target.value.replace(/,/g, ".").replace(/[^\d.\s]/g, "")))
            if (invalid) setInvalid(false)
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.blur()
            }
            if (event.key === "Escape") {
              // Revert the draft and keep focus here; Escape must not close the modal.
              event.preventDefault()
              event.stopPropagation()
              setInvalid(false)
              setDraft(shown != null ? groupThousands(String(Math.round(shown * 100) / 100)) : "")
            }
          }}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : hintId}
          className={cn(
            "h-11 w-full rounded-xl border bg-surface-base pr-3 typo-label-02-medium tabular-nums text-fg-loud outline-none transition-[border-color,box-shadow] duration-150 ease-out placeholder:font-normal placeholder:text-fg-soft focus-visible:ring-2 motion-reduce:transition-none pointer-coarse:h-12 pointer-coarse:text-base",
            symbol.length > 1 ? "pl-12" : "pl-7",
            invalid
              ? "border-danger focus-visible:border-danger focus-visible:ring-danger"
              : "border-[color:var(--border-control)] focus-visible:border-focus focus-visible:ring-focus",
          )}
        />
      </div>

      {invalid ? (
        <p id={errorId} role="alert" className="mt-1.5 typo-body-02-regular leading-snug text-danger-strong">
          Enter an amount like 25,000 or 25,000.50.
        </p>
      ) : (
        <p id={hintId} className="mt-1.5 typo-body-02-regular leading-snug text-fg-soft">
          {stored != null ? "Used as this source's cost basis." : "Blank uses each coin's first-seen price."}
        </p>
      )}
    </div>
  )
}
