"use client"

// The chrome every chart tile shares. Bklit draws the plots; these pieces draw
// the heading, the headline figure and the signed change around them, so the
// tiles stay one visual system even though the plots come from the library.

import * as React from "react"

import { formatCurrency, formatPercent } from "@/lib/chart-format"
import { cn } from "@/lib/utils"
import { APP_LOCALE } from "@/lib/locale"

type TileHeadingProps = {
  title: string
  /** The line under the title; left out when empty. */
  description?: React.ReactNode
  /** A control or badge on the right of the title. */
  trailing?: React.ReactNode
  /** A glyph before the title (the coin mark on the spot tile). */
  icon?: React.ReactNode
  className?: string
}

/** The title line of a chart tile. */
function TileHeading({ title, description, trailing, icon, className }: TileHeadingProps) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-center gap-2">
        {icon}
        <div className="min-w-0">
          <h2 className="typo-label-02-semibold text-fg-loud">{title}</h2>
          {description ? (
            <p className="typo-label-01-regular mt-1.5 text-fg-soft">{description}</p>
          ) : null}
        </div>
      </div>
      {trailing ? <div className="shrink-0">{trailing}</div> : null}
    </div>
  )
}

type ChangeNoteProps = {
  /** The move in the card's currency; its sign sets the colour. */
  amount?: number
  /** The move in percent; left out when the tile only quotes an amount. */
  percent?: number
  /** What the move covers ("Last 7 d", "Today"). */
  label?: string
  currency: string
  locale?: string
  className?: string
}

/**
 * The signed change under a total: the amount, its percentage when there is
 * one, and the span it covers. Green up, red down, never `-0`.
 */
function ChangeNote({ amount, percent, label, currency, locale = APP_LOCALE, className }: ChangeNoteProps) {
  const value = amount ?? percent
  if (value == null) return null
  const up = value > 0
  const flat = Math.abs(value) < 0.005
  const tone = flat ? "text-fg-normal" : up ? "text-positive-strong" : "text-danger-strong"
  // A move of nothing takes no sign: "+$0.00" reads as a gain.
  const sign = flat ? "auto" : "always"
  const amountText = amount == null ? null : formatCurrency(amount, { locale, currency, signDisplay: sign, maximumFractionDigits: 2 })
  const percentText = percent == null ? null : formatPercent(percent, { locale, signDisplay: sign, maximumFractionDigits: 2 })
  return (
    <p className={cn("typo-label-01-medium tabular-nums", className)}>
      {amountText ? <span className={tone}>{amountText}</span> : null}
      {percentText ? (
        <span className={cn(amountText ? "ml-1.5" : "", tone)}>{percentText}</span>
      ) : null}
      {label ? <span className="ml-1.5 text-fg-soft">{label}</span> : null}
    </p>
  )
}

type LegendItem = { key: string; label: string; color: string }

/** A small dot-and-label row naming the series in a plot. */
function PlotLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5", className)}>
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: item.color }} />
          <span className="typo-label-01-medium text-fg-normal">{item.label}</span>
        </li>
      ))}
    </ul>
  )
}

export { ChangeNote, PlotLegend, TileHeading, type LegendItem }
