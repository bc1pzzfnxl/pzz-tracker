"use client"

import * as React from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { consolidationPlan } from "@/lib/btc/consolidate"
import type { ScriptStandard } from "@/lib/btc/descriptor"
import { formatFiat, satsToFiat } from "@/lib/btc/portfolio"
import { formatNumber, formatSats } from "@/lib/chart-format"
import { formatCount, plural } from "@/lib/locale"
import { cn } from "@/lib/utils"
import { addressesOf } from "@/lib/vault"
import { Modal } from "./Modal"
import { usePrice } from "./Tiles"
import { useWallet } from "./WalletProvider"

/**
 * The consolidation simulator: what consolidating every confirmed coin into fewer
 * outputs costs right now. Watch-only means simulation only — nothing is built
 * or broadcast; the plan is copied to the signing wallet by hand.
 */
export function ConsolidatePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    vault,
    currency,
    feeds: { utxos, fees },
  } = useWallet()
  const { price } = usePrice()
  const confirmed = React.useMemo(() => utxos.filter((utxo) => utxo.status.confirmed), [utxos])

  const standardOf = React.useMemo(() => {
    const map = new Map<string, ScriptStandard | undefined>()
    for (const source of vault.sources) {
      if (!source.enabled) continue
      for (const address of addressesOf(source)) if (!map.has(address)) map.set(address, source.standard)
    }
    return map
  }, [vault.sources])

  const coins = React.useMemo(
    () => confirmed.map((utxo) => ({ sats: utxo.value, standard: standardOf.get(utxo.address ?? "") })),
    [confirmed, standardOf],
  )

  const tiers = [
    { key: "fastest", label: "Next block", value: fees?.fastest },
    { key: "halfHour", label: "~30 min", value: fees?.halfHour },
    { key: "hour", label: "~1 hour", value: fees?.hour },
  ] as const
  const [tier, setTier] = React.useState<(typeof tiers)[number]["key"] | "custom">("halfHour")
  const [custom, setCustom] = React.useState("")
  const [outputs, setOutputs] = React.useState(1)

  const parsed = Number(custom.replace(",", "."))
  const rate = tier === "custom" ? (Number.isFinite(parsed) && parsed > 0 ? parsed : null) : (tiers.find((t) => t.key === tier)?.value ?? null)
  const plan = rate != null ? consolidationPlan(coins, rate, outputs) : null

  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    if (!plan || rate == null) return
    const text = `Consolidate ${formatCount(plan.inputs)} coins into ${formatCount(plan.outputs)} ${plural(plan.outputs, "output")} at ${rate} sat/vB: ~${formatNumber(plan.vsize)} vB, fee ${formatSats(plan.feeSats)}, net ${formatSats(plan.netSats)}.`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="consolidate-title"
      className="max-w-xl"
      title="Consolidation simulator"
      description={`${formatCount(confirmed.length)} confirmed ${plural(confirmed.length, "coin")} · simulation only, nothing is broadcast`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          aria-label="Fee rate"
          value={tier === "custom" ? "" : tier}
          onValueChange={(next) => {
            if (next === "fastest" || next === "halfHour" || next === "hour") setTier(next)
          }}
        >
          {tiers.map((option) => (
            <ToggleGroupItem key={option.key} value={option.key} variant="outline" disabled={option.value == null}>
              {option.label} · {option.value ?? "—"}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Input
          type="text"
          inputMode="decimal"
          value={custom}
          placeholder="e.g. 12"
          aria-label="Custom fee rate in sat per vB"
          onChange={(event) => {
            setCustom(event.target.value)
            setTier("custom")
          }}
          className="w-36 rounded-full bg-surface-soft px-4 text-right tabular-nums placeholder:font-normal placeholder:text-fg-disable"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Label htmlFor="consolidate-outputs" className="min-w-0">
          Outputs
        </Label>
        <Input
          id="consolidate-outputs"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={outputs}
          onChange={(event) => setOutputs(Math.min(10, Math.max(1, Math.floor(Number(event.target.value) || 1))))}
          className="w-20 shrink-0 rounded-full bg-surface-soft px-3 text-center tabular-nums"
        />
        <p className="typo-label-01-regular min-w-0 max-w-full break-words text-fg-soft [overflow-wrap:anywhere]">
          Fewer outputs make the consolidation cheaper.
        </p>
      </div>

      {plan ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <PlanStat
              className="col-span-2 sm:col-span-3"
              label="You keep"
              value={formatSats(plan.netSats)}
              hint={formatFiat(satsToFiat(plan.netSats, price), currency)}
            />
            <PlanStat label="Size" value={`~${formatNumber(plan.vsize)} vB`} />
            <PlanStat label="Fee" value={formatSats(plan.feeSats)} hint={formatFiat(satsToFiat(plan.feeSats, price), currency)} />
            <PlanStat
              className="col-span-2 sm:col-span-1"
              label="Cost"
              value={`${plan.costPct < 0.01 && plan.costPct > 0 ? "<0.01" : plan.costPct.toFixed(2)}%`}
              hint={plan.costPct < 0.5 ? "Cheap" : plan.costPct < 2 ? "Fair" : "Steep"}
              tone={plan.costPct < 0.5 ? "in" : plan.costPct < 2 ? undefined : "out"}
            />
          </div>
          <p
            className={
              plan.costPct < 0.5
                ? "typo-label-01-regular mt-2 break-words text-positive-strong [overflow-wrap:anywhere]"
                : plan.costPct < 2
                  ? "typo-label-01-regular mt-2 break-words text-fg-normal [overflow-wrap:anywhere]"
                  : "typo-label-01-regular mt-2 break-words text-danger-strong [overflow-wrap:anywhere]"
            }
          >
            {plan.costPct < 0.5
              ? "Cheap: good time to consolidate."
              : plan.costPct < 2
                ? "Fair: consider waiting for lower fees."
                : "Steep: wait for lower fees."}
          </p>
        </>
      ) : (
        <p className="typo-label-02-regular mb-4 text-fg-soft">
          {confirmed.length === 0
            ? "No confirmed coins to consolidate. Wait for a pending transaction to confirm, then try again."
            : "Pick a fee rate to price the consolidation."}
        </p>
      )}

      {plan?.dusty && (
        <Alert variant="destructive" className="feedback-in mt-3 rounded-xl px-3 py-2">
          <AlertDescription>
            The consolidated output would be dust (under 546 sats), which destroys value. Lower the fee rate or wait for
            cheaper blocks before consolidating.
          </AlertDescription>
        </Alert>
      )}
      <p className="typo-description-01-medium mt-3 text-fg-soft">
        Consolidating links these coins on-chain: anyone watching will know one wallet controls them all. Only
        consolidate coins you are comfortable linking. This is a simulation, so never paste a seed here.
      </p>

      {plan && (
        <Button type="button" variant="outline" onClick={() => void copy()} className="mt-4">
          <span aria-live="polite">{copied ? "Copied" : "Copy consolidation plan"}</span>
        </Button>
      )}
    </Modal>
  )
}

function PlanStat({
  label,
  value,
  hint,
  tone,
  className,
}: {
  label: string
  value: string
  hint?: string
  tone?: "in" | "out"
  className?: string
}) {
  return (
    <Card className={cn("min-w-0 p-3", className)}>
      <p className="typo-label-01-medium break-words text-fg-soft [overflow-wrap:anywhere]">{label}</p>
      <p
        className={
          tone === "in"
            ? "typo-label-02-semibold mt-1 break-words tabular-nums text-positive-strong [overflow-wrap:anywhere]"
            : tone === "out"
              ? "typo-label-02-semibold mt-1 break-words tabular-nums text-danger-strong [overflow-wrap:anywhere]"
              : "typo-label-02-semibold mt-1 break-words tabular-nums text-fg-loud [overflow-wrap:anywhere]"
        }
      >
        {value}
      </p>
      {hint && (
        <p className="typo-label-01-regular mt-0.5 break-words tabular-nums text-fg-soft [overflow-wrap:anywhere]">
          {hint}
        </p>
      )}
    </Card>
  )
}
