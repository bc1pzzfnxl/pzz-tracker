"use client"

// The Allocation tile: the split of the wallet's value across its sources, as a
// 100 % bar over a ledger. Each row answers the three questions the tile is for
// - which source, how many sats, what share and what it is worth - so the tile
// reads as a statement of holdings rather than as a chart. Clicking a source
// takes it out of the split and recomputes the rest; the row stays, muted, so it
// can be put back.

import * as React from "react"

import { ChartCard } from "@/components/ui/chart-card"
import { formatFiat, formatSats } from "@/lib/btc/portfolio"
import { formatPercent } from "@/lib/chart-format"
import type { SpotCurrency } from "@/lib/mempool"
import { cn } from "@/lib/utils"
import { TileHeading } from "./parts"
import { APP_LOCALE } from "@/lib/locale"

/** One source and what it is worth, in the card's currency. */
type AllocationClass = {
  key: string
  label: string
  /** The amount held, in the card's currency. */
  value: number
  /** The same amount in sats - the unpriced truth, and the unit the rest of the page uses. */
  sats: number
  /** A CSS colour. */
  color: string
}

type AllocationBreakdownProps = Omit<React.ComponentProps<"div">, "children"> & {
  title?: string
  description?: string
  classes?: AllocationClass[]

  currency: SpotCurrency
  locale?: string
}

function AllocationBreakdown({
  title = "Allocation",
  description,
  classes = [],
  currency,
  locale = APP_LOCALE,
  className,
  ...props
}: AllocationBreakdownProps) {
  const [hidden, setHidden] = React.useState<string[]>([])

  const shown = classes.filter((item) => !hidden.includes(item.key))
  const total = shown.reduce((sum, item) => sum + item.value, 0)
  const totalSats = shown.reduce((sum, item) => sum + item.sats, 0)
  // Exact shares: the bar's widths and the quoted percentages come from one array.
  const shares = React.useMemo(() => {
    const sum = shown.reduce((acc, item) => acc + item.value, 0)
    if (!(sum > 0)) return shown.map(() => 0)
    return shown.map((item) => (item.value / sum) * 100)
  }, [shown])

  const money = React.useCallback((value: number) => formatFiat(value, currency, locale), [currency, locale])


  const toggle = (key: string) =>
    setHidden((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))

  return (
    <ChartCard className={cn("h-full gap-4", className)} {...props}>
      <TileHeading title={title} description={description} />

      {classes.length === 0 ? (
        <p className="typo-label-02-regular flex flex-1 items-center justify-center text-center text-fg-soft">
          No confirmed coins yet. They appear here once a tracked source confirms a transaction.
        </p>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="typo-label-01-regular text-fg-soft">Total</p>
              <p className="typo-heading-03-semibold mt-1 tabular-nums text-fg-loud">{money(total)}</p>
            </div>
            <p className="typo-label-01-regular text-fg-soft">
              {shown.length} of {classes.length} sources
            </p>
          </div>

          <div aria-hidden className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-surface-soft">
            {shown.map((item, index) => (
              <span
                key={item.key}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${shares[index] ?? 0}%`, backgroundColor: item.color }}
              />
            ))}
          </div>

          <ul className="flex min-h-0 flex-1 flex-col">
            {classes.map((item) => {
              const off = hidden.includes(item.key)
              const index = shown.findIndex((entry) => entry.key === item.key)
              return (
                <li key={item.key} className="flex min-h-[38px] flex-1">
                  <button
                    type="button"
                    aria-pressed={!off}
                    onClick={() => toggle(item.key)}
                    className="flex w-full items-center gap-3 rounded-xl px-1 text-left outline-none transition-colors duration-150 hover:bg-surface-soft focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full transition-opacity duration-200"
                      style={{ backgroundColor: item.color, opacity: off ? 0.3 : 1 }}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cn(
                          "typo-label-02-medium truncate",
                          off ? "text-fg-disable line-through" : "text-fg-loud",
                        )}
                      >
                        {item.label}
                      </span>
                      <span
                        className={cn(
                          "typo-label-01-regular tabular-nums",
                          off ? "text-fg-disable" : "text-fg-soft",
                        )}
                      >
                        {formatSats(item.sats, locale)} sats
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      {off ? (
                        <span className="typo-label-02-medium tabular-nums text-fg-disable">{money(item.value)}</span>
                      ) : (
                        <>
                          <span className="typo-label-02-semibold tabular-nums text-fg-loud">
                            {formatPercent(shares[index] ?? 0, { locale, maximumFractionDigits: 1 })}
                          </span>
                          <span className="typo-label-01-regular tabular-nums text-fg-soft">{money(item.value)}</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          {/* Always mounted: the rows are `flex-1`, so a footer that appeared on
              the first click would shrink every row and jump the list. The same
              line teaches the click in the resting state instead. */}
          <div className="flex min-h-[26px] items-center justify-between gap-3">
            <p className="typo-label-01-regular text-fg-soft">
              {hidden.length > 0 ? "Shares recomputed" : "Select a source to isolate it"}
            </p>
            {hidden.length > 0 ? (
              <button
                type="button"
                onClick={() => setHidden([])}
                className="typo-label-01-medium shrink-0 rounded-full px-2 py-1 text-fg-normal outline-none transition-colors duration-150 hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
              >
                Show all
              </button>
            ) : null}
          </div>

          <p className="sr-only">
            Allocation of {money(total)} ({formatSats(totalSats, locale)} sats):{" "}
            {shown.map((item, index) => `${item.label} ${formatPercent(shares[index] ?? 0, { locale, maximumFractionDigits: 1 })} (${money(item.value)})`).join(", ")}.
          </p>
        </>
      )}
    </ChartCard>
  )
}

export { AllocationBreakdown, type AllocationBreakdownProps, type AllocationClass }
