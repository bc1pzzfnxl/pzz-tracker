"use client"

import * as React from "react"
import { CircleAlert } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Loading } from "@/components/ui/loading"
import { fetchTx, type TxResponse } from "@/lib/api"
import { summarizeTx, type TxParty } from "@/lib/btc/tx"
import { formatFiat, satsToFiat } from "@/lib/btc/portfolio"
import { formatDate, formatNumber, formatSats } from "@/lib/chart-format"
import { formatCount, plural } from "@/lib/locale"
import type { SpotCurrency } from "@/lib/mempool"
import { watchedAddresses } from "@/lib/vault"
import { Modal } from "./Modal"
import { useWallet } from "./WalletProvider"

/**
 * The transaction drawer: what a row in Activity or Coins opens. Fee, size,
 * confirmations, every input and output with our side marked, and a link out to
 * mempool.space so any number on the page can be checked on-chain.
 */
export function TxPanel({ txid, onClose }: { txid: string | null; onClose: () => void }) {
  const {
    vault,
    currency,
    feeds: { spot },
  } = useWallet()
  const [data, setData] = React.useState<TxResponse | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (!txid) return
    const controller = new AbortController()
    setData(null)
    setError(null)
    setCopied(false)
    fetchTx(txid, controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn't load this transaction. Retry to try again.")
      })
    return () => controller.abort()
  }, [txid, attempt])

  // "Copied" is feedback, not a state: it goes back on its own.
  React.useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  if (!txid) return null

  const price = spot ? spot[currency] : 0
  const summary = data ? summarizeTx(data.tx, watchedAddresses(vault), data.tipHeight) : null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(txid)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Modal
      open={txid !== null}
      onClose={onClose}
      labelledBy="tx-title"
      className="max-w-2xl"
      title="Transaction"
      badge={
        summary ? (
          <Badge variant={summary.pending ? "data" : "positive"} className="px-2 py-0.5 tabular-nums">
            {summary.pending
              ? "Pending"
              : summary.confirmations != null
                ? `${formatCount(summary.confirmations)} ${plural(summary.confirmations, "confirmation")}`
                : "Confirmed"}
          </Badge>
        ) : null
      }
    >
      <div className="mb-4 flex items-center gap-2 rounded-2xl bg-surface-soft p-3">
        <p className="typo-label-01-regular min-w-0 flex-1 break-all font-mono text-fg-normal">{txid}</p>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => void copy()}
          className="h-8 shrink-0 px-3"
        >
          <span aria-live="polite">{copied ? "Copied" : "Copy transaction ID"}</span>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="feedback-in mb-4">
          <CircleAlert aria-hidden />
          <AlertDescription className="gap-2">
            <p>{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAttempt((n) => n + 1)}
              className="mt-1 border-border-soft bg-surface-white px-3 text-fg-normal focus-visible:ring-danger"
            >
              Retry loading
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Loading loading={!data && !error} label="Loading the transaction" sample={<TxSample />}>
        {summary && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Fee" value={summary.feeSats != null ? formatSats(summary.feeSats) : "—"} hint={summary.satPerVb != null ? `${summary.satPerVb.toFixed(1)} sat/vB` : undefined} />
              <Stat label="Size" value={`${formatNumber(summary.vsize)} vB`} />
              <Stat
                label="Block time"
                value={summary.timeMs != null ? formatDate(summary.timeMs, { month: "short", day: "numeric", year: "numeric" }) : "In mempool"}
                hint={summary.timeMs != null ? formatDate(summary.timeMs, { hour: "2-digit", minute: "2-digit", hour12: false }) : undefined}
              />
              <Stat
                label="Net to you"
                value={`${summary.netSats > 0 ? "+" : summary.netSats < 0 ? "−" : ""}${formatSats(Math.abs(summary.netSats))}`}
                hint={formatFiat(satsToFiat(Math.abs(summary.netSats), price), currency)}
                tone={summary.netSats > 0 ? "in" : summary.netSats < 0 ? "out" : undefined}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <PartyList title={`Inputs · ${summary.inputs.length}`} parties={summary.inputs} price={price} currency={currency} />
              <PartyList title={`Outputs · ${summary.outputs.length}`} parties={summary.outputs} price={price} currency={currency} />
            </div>
          </>
        )}
      </Loading>

      <Button asChild variant="outline" className="mt-4">
        <a
          href={`https://mempool.space/tx/${txid}`}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={`View transaction ${txid} on mempool.space (opens in a new tab)`}
        >
          Open on mempool.space
        </a>
      </Button>
    </Modal>
  )
}

/** Measured sample for the summary while the transaction is in flight. */
function TxSample() {
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {["Fee", "Size", "Block time", "Net to you"].map((label) => (
          <Card key={label} className="p-3">
            <p className="typo-label-01-medium text-fg-soft">{label}</p>
            <p className="typo-label-02-semibold mt-1 tabular-nums text-fg-loud">0,000,000 sats</p>
            <p className="typo-label-01-regular mt-0.5 tabular-nums text-fg-soft">0.0 sat/vB</p>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {["Inputs · 2", "Outputs · 2"].map((title) => (
          <div key={title}>
            <h3 className="typo-label-02-semibold mb-2 text-fg-loud">{title}</h3>
            <ul className="flex flex-col gap-2">
              {[0, 1].map((row) => (
                <li key={row}>
                  <Card className="p-3">
                    <p className="typo-label-01-regular break-all font-mono text-fg-normal">
                      bc1q0000000000000000000000000000000000000000
                    </p>
                    <p className="typo-label-02-medium mt-1 tabular-nums text-fg-loud">
                      0.00000000 <span className="typo-label-01-regular text-fg-soft">sats</span>
                    </p>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  )
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "in" | "out" }) {
  return (
    <Card className="p-3">
      <p className="typo-label-01-medium text-fg-soft">{label}</p>
      <p
        className={
          tone === "in"
            ? "typo-label-02-semibold mt-1 tabular-nums text-positive-strong"
            : tone === "out"
              ? "typo-label-02-semibold mt-1 tabular-nums text-danger-strong"
              : "typo-label-02-semibold mt-1 tabular-nums text-fg-loud"
        }
      >
        {value}
      </p>
      {hint && <p className="typo-label-01-regular mt-0.5 tabular-nums text-fg-soft">{hint}</p>}
    </Card>
  )
}

function PartyList({ title, parties, price, currency }: { title: string; parties: TxParty[]; price: number; currency: SpotCurrency }) {
  return (
    <div>
      <h3 className="typo-label-02-semibold mb-2 text-fg-loud">{title}</h3>
      <ul className="flex flex-col gap-2">
        {parties.map((party) => (
          <li key={party.index}>
            <Card className="p-3">
              <div className="flex items-start gap-2">
                <p className="typo-label-01-regular min-w-0 flex-1 break-all font-mono text-fg-normal">
                  {party.address ?? "Coinbase (newly minted)"}
                </p>
                {party.ours && (
                  <Badge variant="positive" className="shrink-0 px-2 py-0.5">
                    Yours
                  </Badge>
                )}
              </div>
              <p className="typo-label-02-medium mt-1 tabular-nums text-fg-loud">
                {formatSats(party.sats)}
                <span className="typo-label-01-regular ml-2 text-fg-soft">{formatFiat(satsToFiat(party.sats, price), currency)}</span>
              </p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  )
}
