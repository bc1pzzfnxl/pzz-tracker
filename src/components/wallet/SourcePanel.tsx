"use client"

import * as React from "react"
import { Check, ChevronDown, Copy, Pause, Play, Trash2 } from "lucide-react"
import { formatFiat, satsToFiat } from "@/lib/btc/portfolio"
import { formatSats } from "@/lib/chart-format"
import { formatCount, plural } from "@/lib/locale"
import type { Spot, SpotCurrency } from "@/lib/mempool"
import type { Invested, VaultSource } from "@/lib/vault"
import { Modal } from "./Modal"
import { useWallet } from "./WalletProvider"

/** Modal panel listing tracked Sources and the add form. No login, no sync. */
export function SourcePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    vault,
    currency,
    portfolio: { totals },
    feeds: { error, spot, status },
    actions: { addSource, forgetSource, flipSource, setInvested },
    scanning,
  } = useWallet()
  const [value, setValue] = React.useState("")
  const [formError, setFormError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [confirmId, setConfirmId] = React.useState<string | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)

  // Reopening always starts from a clean form and disarmed removal state.
  React.useEffect(() => {
    if (open) {
      setConfirmId(null)
      setFormError(null)
      setValue("")
    }
  }, [open])

  // An armed removal disarms itself: the confirmation shouldn't wait forever.
  React.useEffect(() => {
    if (!confirmId) return
    const timer = window.setTimeout(() => setConfirmId(null), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmId])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    // Validate on submit, never by disabling the button: an empty submit is an
    // error state to announce, not a control that vanishes from the tab order.
    if (!value.trim()) {
      setFormError("Paste an address, an xpub or a descriptor first.")
      inputRef.current?.focus()
      return
    }
    setBusy(true)
    setFormError(null)
    const result = await addSource(value)
    setBusy(false)
    if (result.ok) {
      setValue("")
      return
    }
    setFormError(result.error)
    inputRef.current?.focus()
  }

  const remove = (id: string) => {
    if (confirmId !== id) {
      setConfirmId(id)
      return
    }
    setConfirmId(null)
    forgetSource(id)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="sources-title"
      initialFocus={inputRef}
      className="max-w-3xl sm:max-w-3xl"
      title="Sources"
      badge={
        <span className="typo-label-01-medium rounded-full bg-surface-soft px-2 py-0.5 tabular-nums text-fg-normal">
          {formatCount(vault.sources.length)} {plural(vault.sources.length, "source")}
        </span>
      }
    >
      <form onSubmit={submit} className="-mx-5 -mt-5 border-b border-border-soft px-5 pb-4 pt-4">
        <label htmlFor="descriptor" className="typo-label-02-medium mb-2 block text-fg-normal">
          Address, extended pubkey (xpub / ypub / zpub) or single-sig descriptor
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            ref={inputRef}
            id="descriptor"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            name="descriptor"
            placeholder="bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={formError ? true : undefined}
            aria-describedby={formError ? "descriptor-error descriptor-help" : "descriptor-help"}
            className="typo-label-02-medium h-10 min-w-0 flex-1 rounded-xl border border-border-soft bg-surface-soft px-3 font-mono text-fg-loud outline-none placeholder:text-fg-disable pointer-coarse:text-[16px] focus-visible:ring-2 focus-visible:ring-focus"
          />
          <button
            type="submit"
            disabled={busy}
            className="typo-label-02-medium h-10 shrink-0 select-none rounded-xl bg-accent px-4 text-accent-on outline-none transition-[transform,background-color,opacity] duration-150 ease-out hover:bg-accent-strong active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-focus w-full sm:w-auto"
          >
            {busy ? "Adding source…" : "Add source"}
          </button>
        </div>
        <p role="status" className={scanning ? "typo-label-02-regular mt-2 text-fg-soft" : "sr-only"}>
          {scanning ?? ""}
        </p>
        {formError && (
          <p id="descriptor-error" role="alert" className="typo-label-02-regular mt-2 text-danger-strong">
            {formError}
          </p>
        )}
        {error && (
          <p role="alert" className="typo-label-02-regular mt-2 text-danger-strong">
            {error}
          </p>
        )}
        <p id="descriptor-help" className="typo-description-01-medium mt-2 text-fg-soft [text-wrap:pretty]">
          Watch-only: an xpub reveals every address and balance of that account, so never paste a seed or a private key.
          Single-sig descriptors (wpkh, sh(wpkh), pkh, tr) work; multisig descriptors are not supported yet.
        </p>
      </form>

      <ul className="mt-4 flex flex-col gap-2">
        {vault.sources.length === 0 && (
          <li className="typo-label-02-regular rounded-xl bg-surface-soft p-4 text-fg-soft">
            No sources yet. Paste an address or an extended pubkey above to start tracking.
          </li>
        )}
        {vault.sources.map((source) => {
          const addresses = source.kind === "address" ? 1 : (source.receipts?.length ?? 0)
          const confirming = confirmId === source.id
          // The hero no longer lists per-source balances; this is where they live.
          const balance = totals.bySource.find((total) => total.descriptor === source.descriptor)
          const sats = balance ? balance.confirmedSats + balance.pendingSats : null
          const balanceText = !source.enabled
            ? "Paused"
            : status !== "ready" || sats == null
              ? "Loading balance…"
              : spot
                ? `${formatSats(sats)} · ${formatFiat(satsToFiat(sats, spot[currency]), currency)}`
                : formatSats(sats)
          const meta =
            source.kind === "extkey"
              ? `${formatCount(addresses)} active ${plural(addresses, "address")}${source.standard ? ` · ${source.standard}` : ""}`
              : (source.standard ?? "address")
          return (
            <li key={source.id} className="rounded-2xl border border-border-soft p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex min-w-0 items-center gap-2">
                  <p className="typo-label-02-semibold min-w-0 truncate text-fg-loud">{source.label}</p>
                  <span className="typo-label-01-medium inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full bg-surface-soft px-2 text-fg-normal">
                    {meta}
                  </span>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <CopySourceButton text={source.descriptor} kind={source.kind} />
                </div>
              </div>

              <p className="typo-label-01-medium mt-1.5 tabular-nums text-fg-soft">{balanceText}</p>

              <SourceDescriptor text={source.descriptor} />

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <InvestedField source={source} currency={currency} spot={spot} onSave={(invested) => setInvested(source.id, invested)} />
                <div className="ml-auto inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => flipSource(source.id)}
                    className={`typo-label-01-medium inline-flex h-8 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 outline-none transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus ${
                      source.enabled
                        ? "bg-positive-soft text-positive-strong hover:opacity-80"
                        : "bg-surface-soft text-fg-soft hover:text-fg-normal"
                    }`}
                    aria-pressed={source.enabled}
                    aria-label={
                      source.enabled
                        ? `Tracked — include ${source.label} in balances and activity`
                        : `Paused — exclude ${source.label} from balances and activity`
                    }
                  >
                    {source.enabled ? (
                      <Pause aria-hidden size={12} strokeWidth={2.25} />
                    ) : (
                      <Play aria-hidden size={12} strokeWidth={2.25} />
                    )}
                    {source.enabled ? "Tracked" : "Paused"}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(source.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && confirming) {
                        // Disarm without closing the modal.
                        event.preventDefault()
                        event.stopPropagation()
                        setConfirmId(null)
                      }
                    }}
                    className={`typo-label-01-medium inline-flex h-8 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 outline-none transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 ${
                      confirming
                        ? "bg-danger-soft text-danger-strong focus-visible:ring-danger"
                        : "text-fg-soft hover:bg-surface-soft hover:text-danger-strong focus-visible:ring-focus"
                    }`}
                    aria-label={
                      confirming
                        ? `Confirm remove source ${source.label} from this browser`
                        : `Remove source ${source.label}`
                    }
                  >
                    <Trash2 aria-hidden size={12} strokeWidth={2.25} />
                    {confirming ? "Confirm" : "Remove"}
                  </button>
                </div>
                <span role="status" aria-live="polite" className="sr-only">
                  {confirming
                    ? `This forgets ${source.label} and its invested amount from this browser. Funds stay on-chain.`
                    : ""}
                </span>
              </div>
            </li>
          )
        })}
      </ul>

      <p className="typo-description-01-medium mt-3 text-fg-soft">
        Invested is optional: what you paid for this source's coins. Left empty, the cost basis uses each coin's
        first-seen price.
      </p>
    </Modal>
  )
}

/** Keeps the row compact: the descriptor is one truncated line until Show is
 *  clicked, and Show only appears when the line actually clips. */
function SourceDescriptor({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false)
  const [truncated, setTruncated] = React.useState(false)
  const descriptorRef = React.useRef<HTMLParagraphElement>(null)
  const detailId = React.useId()

  React.useLayoutEffect(() => {
    const el = descriptorRef.current
    if (!el) return
    const measure = () => setTruncated(el.scrollWidth > el.clientWidth + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [open, text])

  return (
    <div className="mt-2.5 rounded-xl bg-surface-soft px-3 py-2">
      <div className="flex items-center gap-2">
        <p
          ref={descriptorRef}
          id={detailId}
          className={`min-w-0 flex-1 font-mono typo-label-01-regular leading-relaxed text-fg-loud ${
            open ? "break-words" : "truncate"
          }`}
        >
          {open ? <Descriptor text={text} /> : text}
        </p>
        {(truncated || open) && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={open ? "Hide full address" : "Show full address"}
            onClick={() => setOpen((value) => !value)}
            className="typo-label-01-medium inline-flex h-6 shrink-0 select-none items-center gap-0.5 rounded-full px-2 text-fg-normal outline-none transition-[background-color,color] duration-150 ease-out hover:bg-surface-white hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            {open ? "Hide" : "Show"}
            <ChevronDown
              aria-hidden
              size={12}
              strokeWidth={2.25}
              className={`transition-transform duration-150 ease-out motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            />
          </button>
        )}
      </div>
    </div>
  )
}

/** Full descriptor broken at 4-character chunks so narrow lines keep clean
 *  endings; textContent stays the exact descriptor. */
function Descriptor({ text }: { text: string }) {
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

/** Full source descriptor with a copy action; keeps the full xpub/address in
 *  the DOM and on the clipboard, while the label above stays compact. */
function CopySourceButton({ text, kind }: { text: string; kind: VaultSource["kind"] }) {
  const [state, setState] = React.useState<"idle" | "copied" | "error">("idle")
  const label = kind === "address" ? "address" : "extended pubkey"

  React.useEffect(() => {
    if (state === "idle") return
    const timer = window.setTimeout(() => setState("idle"), 1600)
    return () => window.clearTimeout(timer)
  }, [state])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState("copied")
    } catch {
      setState("error")
    }
  }

  const copied = state === "copied"
  const failed = state === "error"

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={`Copy ${label}`}
      title={`Copy ${text}`}
      className={`typo-label-01-medium inline-flex h-7 shrink-0 select-none items-center gap-1 rounded-full border border-border-soft bg-surface-white px-2 outline-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-surface-soft hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus ${failed ? "text-danger-strong" : "text-fg-soft"}`}
    >
      {copied ? <Check aria-hidden size={12} strokeWidth={2.5} /> : <Copy aria-hidden size={12} strokeWidth={2} />}
      <span aria-hidden="true">{copied ? "Copied" : failed ? "Failed" : "Copy"}</span>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? `${label} copied to clipboard` : failed ? `Copy failed — select the ${label} to copy it manually.` : ""}
      </span>
    </button>
  )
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
  const stored = source.invested
  // Convert a cost basis entered in another currency to today's display currency
  // (an FX approximation); fall back to the stored amount when rates are missing.
  const rate = stored && spot && stored.currency !== currency ? spot[currency] / spot[stored.currency] : 1
  const shown = stored ? stored.fiat * rate : null
  const suffix = stored && (!spot || stored.currency === currency) ? stored.currency : currency
  const [value, setValue] = React.useState(shown != null ? groupThousands(String(Math.round(shown * 100) / 100)) : "")

  React.useEffect(() => {
    setValue(shown != null ? groupThousands(String(Math.round(shown * 100) / 100)) : "")
  }, [shown])

  const commit = () => {
    const parsed = Number(ungroupThousands(value).replace(",", "."))
    if (!value.trim() || !Number.isFinite(parsed) || parsed < 0) {
      if (stored) onSave(null)
      if (!value.trim()) setValue("")
      return
    }
    onSave({ currency, fiat: parsed })
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <label htmlFor={`invested-${source.id}`} className="typo-label-01-regular text-fg-soft">
        Invested
      </label>
      {/* Grouped with spaces and centered: the amount reads as money, not as an ID. */}
      <input
        id={`invested-${source.id}`}
        type="text"
        inputMode="decimal"
        value={value}
        placeholder="Auto"
        autoComplete="off"
        onChange={(event) => setValue(groupThousands(event.target.value.replace(/,/g, ".")))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
          if (event.key === "Escape") {
            // Revert the draft and keep the modal open (Escape would otherwise close it).
            event.stopPropagation()
            setValue(shown != null ? groupThousands(String(Math.round(shown * 100) / 100)) : "")
            event.currentTarget.blur()
          }
        }}
        className="typo-label-01-medium h-8 w-28 rounded-lg border border-border-soft bg-surface-soft px-2 text-center tabular-nums text-fg-loud outline-none placeholder:text-fg-disable pointer-coarse:h-11 pointer-coarse:text-[16px] focus-visible:ring-2 focus-visible:ring-focus"
      />
      <span className="typo-label-01-regular text-fg-soft">{suffix}</span>
      {stored && (
        <button
          type="button"
          onClick={() => {
            setValue("")
            onSave(null)
          }}
          className="typo-label-01-regular select-none rounded-full px-2 py-0.5 whitespace-nowrap text-fg-soft outline-none transition-[transform,color] duration-150 ease-out hover:text-danger-strong active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
        >
          Clear invested
        </button>
      )}
    </div>
  )
}
