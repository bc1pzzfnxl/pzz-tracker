"use client"

// The eight tiles, wired to live wallet state. The page grid sizes every
// row from its chart tile; list and strip tiles stretch with `h-full`.

import * as React from "react"
import { ChartCard } from "@/components/ui/chart-card"
import { fetchCandles } from "@/lib/api"
import { bucketUtxos, expensiveCount } from "@/lib/btc/consolidate"
import { formatFiat, formatSats, satsToFiat } from "@/lib/btc/portfolio"
import type { Candle } from "@/lib/candles"
import { APP_LOCALE, formatCount, formatList, plural } from "@/lib/locale"
import { candlesFor, heroRanges, netFlow, pnlSeries, spotMarkers, timeLabel, type PortfolioRange } from "@/lib/present"
import { shortLabel } from "@/lib/vault"
import { AllocationBreakdown, type AllocationClass } from "./charts/allocation-breakdown"
import { FlowsArea } from "./charts/flows-area"
import { HeroBars } from "./charts/hero-bars"
import { PnlLines } from "./charts/pnl-lines"
import { SpotCandles, type SpotPeriod } from "./charts/spot-candles"
import { ConsolidatePanel } from "./ConsolidatePanel"
import { useWallet } from "./WalletProvider"

const DAY = 86_400_000
/** How many of the wallet's transactions the price chart pins: badges, not a log. */
const MARKER_LIMIT = 4
/** The allocation bar's palette in source order: one hue per source, then a
    second step of the same three accents, then a neutral for the "Others" row.
    Three hues at two steps each stay distinguishable at 6 px wide. */
const CLASS_COLORS = [
  "var(--accent)",
  "var(--data)",
  "var(--positive)",
  "var(--accent-strong)",
  "var(--data-strong)",
  "var(--fg-soft)",
]
/** A p2wpkh transfer weighs about 140 vB; used for the fee strip's typical cost. */
const TYPICAL_TX_VB = 140
/** Spot periods → Coinbase granularity (s) + candle count. 1Y is capped at 300
    daily candles by Coinbase, so it reads as ~10 months of real OHLC. */
const CANDLE_SPECS: Array<{ value: string; granularity: number; limit: number; windowMs: number }> = [
  { value: "1D", granularity: 3600, limit: 24, windowMs: DAY },
  { value: "1W", granularity: 21600, limit: 28, windowMs: 7 * DAY },
  { value: "1M", granularity: 86400, limit: 30, windowMs: 30 * DAY },
  { value: "1Y", granularity: 86400, limit: 300, windowMs: 365 * DAY },
]

export function BitcoinMark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`flex size-6 items-center justify-center rounded-full bg-[#f9aa4b] text-[13px] font-bold text-white ${className}`}>
      ₿
    </span>
  )
}

export function usePrice() {
  const { spot, currency, history } = useWallet()
  const price = spot ? spot[currency] : 0
  const previous = React.useMemo(() => {
    const target = Date.now() - DAY
    for (let i = history.length - 1; i >= 0; i--) if (history[i][0] <= target) return history[i][1]
    return history[0]?.[1] ?? price
  }, [history, price])
  const percent = previous > 0 ? (price / previous - 1) * 100 : 0
  return { price, previous, percent, currency }
}

export function HeroTile() {
  const { totals, currency, history } = useWallet()
  const { price, previous } = usePrice()
  const sats = totals.confirmedSats
  const value = satsToFiat(sats, price)

  const ranges: PortfolioRange[] = React.useMemo(() => heroRanges(history, sats), [history, sats])
  const [range, setRange] = React.useState("week")

  // The change follows the visible range; the 24 h spot move is the fallback
  // when a range has fewer than two bars (fresh wallet, feed down).
  const bars = ranges.find((r) => r.value === range)?.bars ?? []
  const first = bars[0]?.value ?? 0
  const last = bars[bars.length - 1]?.value ?? value
  const rangeLabels: Record<string, string> = { week: "Last 7 d", month: "Last 5 w", year: "Last 12 mo", all: "Since start" }
  const change =
    bars.length > 1 && first > 0
      ? { amount: last - first, percent: ((last - first) / first) * 100, label: rangeLabels[range] ?? "" }
      : { amount: satsToFiat(sats, price - previous), percent: previous > 0 ? (price / previous - 1) * 100 : 0, label: "Last 24 h" }

  return (
    // The source breakdown lives in the Allocation tile, so the hero carries the
    // value and its ranges only: its list needs ~300px and was clipped at 580.
    <HeroBars
      className="h-full min-h-[440px]"
      title="Portfolio value"
      value={value}
      change={change}
      range={range}
      onRangeChange={setRange}
      ranges={ranges}
      currency={currency}
      locale={APP_LOCALE}
    />
  )
}

export function SpotTile() {
  const { currency, history, spot, status, refresh, activity } = useWallet()
  const { price, previous } = usePrice()
  const [real, setReal] = React.useState<Record<string, Candle[]>>({})
  const [period, setPeriod] = React.useState("1M")

  // Real OHLC per period; the body-only candlesFor() is the fallback when the
  // candle feed is down, so the tile never draws invented wicks.
  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.all(
      CANDLE_SPECS.map((spec) =>
        fetchCandles(currency, spec.granularity, spec.limit, controller.signal)
          .then((res) => [spec.value, res.candles] as const)
          .catch(() => null),
      ),
    ).then((entries) => {
      const next: Record<string, Candle[]> = {}
      for (const entry of entries) if (entry) next[entry[0]] = entry[1]
      setReal(next)
    })
    return () => controller.abort()
  }, [currency])

  const periods: SpotPeriod[] = React.useMemo(() => {
    const close = price
    return CANDLE_SPECS.map((spec) => ({
      value: spec.value,
      label: spec.value,
      candles: real[spec.value]?.length
        ? real[spec.value]
        : candlesFor(history.length ? history : [[Date.now(), close]], spec.windowMs),
    }))
  }, [history, price, real])

  // The markers follow the visible candles, so switching period re-picks the
  // biggest moves of that window instead of dropping the ones off the chart.
  const current = periods.find((entry) => entry.value === period) ?? periods[0]
  const markers = React.useMemo(() => {
    const candles = current?.candles ?? []
    if (candles.length === 0) return []
    return spotMarkers(activity, candles[0].time, candles[candles.length - 1].time + DAY, MARKER_LIMIT)
  }, [activity, current])

  if (!spot) {
    if (status === "error")
      return (
        <ChartCard className="h-full items-center justify-center gap-2 text-center">
          <p className="typo-heading-03-semibold text-fg-loud">Bitcoin</p>
          <p className="typo-label-02-regular max-w-56 text-fg-soft">Couldn't load the BTC price. Retry to fetch a fresh quote.</p>
          <button
            type="button"
            onClick={() => refresh()}
            className="typo-label-02-medium h-8 select-none rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry loading
          </button>
        </ChartCard>
      )
    return <EmptyTile label="Bitcoin" hint="Loading the BTC price…" />
  }

  return (
    <SpotCandles
      className="h-full"
      title="Bitcoin"
      icon={<BitcoinMark />}
      symbol="BTC"
      periods={periods}
      period={period}
      onPeriodChange={setPeriod}
      markers={markers}
      stats={[
        {
          label: "Spot",
          value: price,
          change: price - previous,
          changeLabel: "24 h change",
          color: "var(--data)",
        },
      ]}
      currency={currency}
      locale={APP_LOCALE}
    />
  )
}

export function PnlTile() {
  const { totals, pnl, currency, history, activity, utxoStatus } = useWallet()
  const data = React.useMemo(
    () => pnlSeries(history, totals.confirmedSats, pnl.costBasisFiat, 365, activity),
    [history, totals.confirmedSats, pnl.costBasisFiat, activity],
  )
  if (pnl.rows.length === 0)
    return (
      <EmptyTile
        label="Unrealized PnL"
        hint={
          utxoStatus === "failed"
            ? "Couldn't load your coins. Retry from the Coins tile to see PnL."
            : "No confirmed coins yet. PnL shows once a tracked source receives BTC."
        }
      />
    )
  return (
    <PnlLines
      title="Unrealized PnL"
      totalLabel="Unrealized"
      total={pnl.unrealizedFiat}
      change={pnl.unrealizedPct}
      changeLabel={pnl.hasManual ? "since manual cost basis" : "since cost basis"}
      series={[
        { key: "value", label: "Value", color: "var(--data)" },
        { key: "cost", label: "Cost basis", color: "var(--accent)" },
      ]}
      data={data}
      currency={currency}
      locale={APP_LOCALE}
    />
  )
}

export function AllocationTile() {
  const { allocationRows, status, refresh, currency } = useWallet()
  const { price } = usePrice()
  const classes: AllocationClass[] = React.useMemo(() => {
    const rows = allocationRows.filter((row) => row.sats > 0)
    const top = rows.slice(0, 7)
    const rest = rows.slice(7).reduce((sum, row) => sum + row.sats, 0)
    const mapped = top.map((row, index) => ({
      key: row.descriptor,
      label: row.label ?? shortLabel(row.descriptor),
      value: satsToFiat(row.sats, price),
      sats: row.sats,
      color: CLASS_COLORS[index % CLASS_COLORS.length],
    }))
    if (rest > 0) mapped.push({ key: "others", label: "Others", value: satsToFiat(rest, price), sats: rest, color: CLASS_COLORS[CLASS_COLORS.length - 1] })
    return mapped
  }, [allocationRows, price])

  if (classes.length === 0) {
    if (status === "error")
      return (
        <ChartCard className="h-full items-center justify-center gap-2 text-center">
          <p className="typo-heading-03-semibold text-fg-loud">Allocation</p>
          <p className="typo-label-02-regular max-w-56 text-fg-soft">Couldn't load balances. Retry to fetch them.</p>
          <button
            type="button"
            onClick={() => refresh()}
            className="typo-label-02-medium h-8 select-none rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry loading
          </button>
        </ChartCard>
      )
    return <EmptyTile label="Allocation" hint="No tracked balance yet. Add a source in Sources to see its share here." />
  }
  return (
    <AllocationBreakdown
      className="h-full"
      title="Allocation"
      description="Share of the portfolio per source"
      classes={classes}
      currency={currency}
      locale={APP_LOCALE}
    />
  )
}

export function ActivityTile({ onOpenTx }: { onOpenTx: (txid: string) => void }) {
  const { activity, activityStatus, feedCoverage, refresh, currency } = useWallet()
  const { price } = usePrice()
  const rows = activity.slice(0, 7)
  const truncated = feedCoverage.total > feedCoverage.used

  return (
    <ChartCard className="h-full gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="typo-heading-01-semibold text-fg-loud">Activity</h2>
          <p className="typo-label-01-regular mt-1.5 text-fg-soft">
            Newest first, pending on top
            {truncated
              ? ` · partial feed: ${formatCount(feedCoverage.used)} of ${formatCount(feedCoverage.total)} addresses`
              : ""}
          </p>
        </div>
        <span className="typo-label-01-medium shrink-0 rounded-full bg-surface-soft px-2.5 py-1 tabular-nums text-fg-normal">
          {formatCount(activity.length)} {plural(activity.length, "tx", "txs")}
        </span>
      </div>
      {activityStatus === "failed" && rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <p className="typo-label-02-regular max-w-56 text-fg-soft">Couldn't load activity. Retry to fetch transactions.</p>
          <button
            type="button"
            onClick={() => refresh()}
            className="typo-label-02-medium h-8 select-none rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry loading
          </button>
        </div>
      ) : rows.length === 0 ? (
        <p className="typo-label-02-regular flex flex-1 items-center justify-center text-center text-fg-soft">
          No transactions yet. Activity shows once a tracked source sends or receives BTC.
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col">
          {rows.map((entry) => (
            <li key={entry.txid} className="flex flex-1 border-b border-border-soft last:border-b-0">
              <button
                type="button"
                onClick={() => onOpenTx(entry.txid)}
                aria-label={`View transaction ${entry.txid}`}
                className="flex min-h-[52px] w-full items-center gap-3 rounded-xl py-2.5 text-left outline-none transition-colors hover:bg-surface-soft active:bg-surface-subdued/70 focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span
                  aria-hidden
                  className={
                    entry.direction === "in"
                      ? "typo-label-01-medium flex size-7 shrink-0 items-center justify-center rounded-full bg-positive-soft text-positive-strong"
                      : "typo-label-01-medium flex size-7 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger-strong"
                  }
                >
                  {entry.direction === "in" ? "↓" : "↑"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="typo-label-02-medium flex items-center gap-2 text-fg-loud">
                    {entry.direction === "in" ? "Received" : "Sent"}
                    {entry.pending && (
                      <span className="typo-label-01-medium rounded-full bg-data-tint px-2 py-0.5 text-data-strong">
                        Pending
                      </span>
                    )}
                  </p>
                  <p className="typo-label-01-regular mt-1 truncate text-fg-soft">
                    {timeLabel(entry.timeMs)} · {entry.txid.slice(0, 10)}…
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="typo-label-02-medium tabular-nums text-fg-loud">
                    {entry.netSats > 0 ? "+" : "−"}
                    {formatSats(Math.abs(entry.netSats))} sats
                  </p>
                  <p className="typo-label-01-regular mt-1 tabular-nums text-fg-soft">
                    {formatFiat(satsToFiat(Math.abs(entry.netSats), price), currency)}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  )
}

export function UtxoTile({ onOpenTx }: { onOpenTx: (txid: string) => void }) {
  const { pnl, utxos, utxoStatus, feedCoverage, refresh, currency, fees } = useWallet()
  const { price } = usePrice()
  const [simulating, setSimulating] = React.useState(false)
  const pending = utxos.filter((utxo) => !utxo.status.confirmed)
  // Oldest-first, as the subtitle says: coins without a first-seen date sort last.
  const rows = [...pnl.rows]
    .sort((a, b) => (a.firstSeen ?? Number.MAX_SAFE_INTEGER) - (b.firstSeen ?? Number.MAX_SAFE_INTEGER))
    .slice(0, 6)
  const truncated = feedCoverage.total > feedCoverage.used
  const confirmed = utxos.filter((utxo) => utxo.status.confirmed)
  const buckets = React.useMemo(() => bucketUtxos(confirmed.map((utxo) => ({ sats: utxo.value }))), [confirmed])
  const maxBucket = Math.max(1, ...buckets.map((bucket) => bucket.count))
  const expensive = React.useMemo(
    () => expensiveCount(confirmed.map((utxo) => ({ sats: utxo.value })), fees?.fastest ?? 0),
    [confirmed, fees],
  )

  return (
    <ChartCard className="h-full gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="typo-heading-01-semibold text-fg-loud">Coins</h2>
          <p className="typo-label-01-regular mt-1.5 text-fg-soft">
            Confirmed UTXOs, oldest first
            {truncated
              ? ` · partial feed: ${formatCount(feedCoverage.used)} of ${formatCount(feedCoverage.total)} addresses`
              : ""}
          </p>
        </div>
        <span className="typo-label-01-medium shrink-0 rounded-full bg-surface-soft px-2.5 py-1 tabular-nums text-fg-normal">
          {formatCount(pnl.rows.length)} {plural(pnl.rows.length, "coin")}
        </span>
      </div>
      {utxoStatus === "failed" && rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <p className="typo-label-02-regular max-w-56 text-fg-soft">Couldn't load coins. Retry to fetch UTXOs.</p>
          <button
            type="button"
            onClick={() => refresh()}
            className="typo-label-02-medium h-8 select-none rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry loading
          </button>
        </div>
      ) : rows.length === 0 ? (
        <p className="typo-label-02-regular flex flex-1 items-center justify-center text-center text-fg-soft">
          No confirmed coins yet. Coins show once a transaction confirms.
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col">
          {rows.map((row) => (
            <li key={`${row.utxo.txid}:${row.utxo.vout}`} className="flex flex-1 border-b border-border-soft last:border-b-0">
              <button
                type="button"
                onClick={() => onOpenTx(row.utxo.txid)}
                aria-label={`View transaction ${row.utxo.txid}, output ${row.utxo.vout}`}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl py-2.5 text-left outline-none transition-colors hover:bg-surface-soft active:bg-surface-subdued/70 focus-visible:ring-2 focus-visible:ring-focus"
              >
                <div className="min-w-0">
                  <p className="typo-label-02-medium tabular-nums text-fg-loud">
                    {formatSats(row.sats)} <span className="typo-label-01-regular text-fg-soft">sats</span>
                  </p>
                  <p className="typo-label-01-regular mt-1 truncate text-fg-soft">
                    {row.firstSeen
                      ? new Date(row.firstSeen * 1000).toLocaleDateString(APP_LOCALE, { month: "short", day: "numeric", year: "numeric" })
                      : "First seen unknown"}
                  </p>
                </div>
                <p className="typo-label-02-medium shrink-0 tabular-nums text-fg-loud">{formatFiat(row.currentFiat, currency)}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <p className="typo-label-01-regular rounded-xl bg-data-soft px-3 py-2 text-data-strong">
          {formatCount(pending.length)} {plural(pending.length, "pending coin")} ·{" "}
          {formatSats(pending.reduce((sum, utxo) => sum + utxo.value, 0))} sats (
          {formatFiat(satsToFiat(pending.reduce((sum, utxo) => sum + utxo.value, 0), price), currency)}), kept out of
          the cost basis.
        </p>
      )}
      {pnl.rows.length > rows.length && (
        <p className="typo-label-01-regular text-fg-soft">
          + {formatCount(pnl.rows.length - rows.length)} more confirmed {plural(pnl.rows.length - rows.length, "coin")}
        </p>
      )}
      {pnl.rows.length > 0 && (
        <div className="rounded-2xl bg-surface-soft p-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="typo-label-01-medium text-fg-soft">Coin sizes</p>
            {expensive > 0 && fees?.fastest != null && (
              <p className="typo-label-01-regular text-right text-fg-soft">
                {formatCount(expensive)} {plural(expensive, "coin costs", "coins cost")} over half its value to move now
              </p>
            )}
          </div>
          <div className="mt-2 flex h-12 items-end gap-2" aria-hidden>
            {buckets.map((bucket) => (
              <div key={bucket.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="typo-label-01-regular tabular-nums text-fg-soft">{bucket.count > 0 ? bucket.count : ""}</span>
                <div
                  className="w-full rounded-t-md bg-data/80"
                  style={{ height: `${Math.max(bucket.count > 0 ? 6 : 2, (bucket.count / maxBucket) * 30)}px` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-2" aria-hidden>
            {buckets.map((bucket) => (
              <p key={bucket.label} className="typo-label-01-regular min-w-0 flex-1 truncate text-center text-fg-soft">
                {bucket.label}
              </p>
            ))}
          </div>
          <span className="sr-only">
            {formatList(
              buckets.map(
                (bucket) =>
                  `${formatCount(bucket.count)} ${plural(bucket.count, "coin")} under ${bucket.label} sats`,
              ),
            )}
          </span>
          <button
            type="button"
            onClick={() => setSimulating(true)}
            className="typo-label-02-medium mt-3 inline-flex h-9 select-none items-center rounded-full border border-border-soft bg-surface-white px-4 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Simulate a consolidation
          </button>
        </div>
      )}
      <ConsolidatePanel open={simulating} onClose={() => setSimulating(false)} />
    </ChartCard>
  )
}

/**
 * Net BTC in and out, running over the last year and priced at today's rate.
 * A full-width band: a daily flow curve reads better wide than squeezed into a
 * column, and it closes the page above the network strip.
 *
 * A $0 total is not the same story in every case, so the subtitle says which:
 * nothing loaded, nothing in the year, or flows that cancel out.
 */
export function FlowsTile() {
  const { activity, activityStatus, currency } = useWallet()
  const { price } = usePrice()
  const flow = React.useMemo(() => netFlow(activity, price), [activity, price])

  const description = React.useMemo(() => {
    if (activityStatus === "failed" && activity.length === 0) {
      return "Couldn't load activity. Retry from the Activity tile."
    }
    if (activity.length === 0) return "No activity loaded. Add a source in Sources to see its flows."
    const cutoff = Date.now() - 365 * DAY
    if (!activity.some((entry) => entry.timeMs >= cutoff)) {
      return `No activity in the last year. Last was ${timeLabel(activity[0].timeMs)}.`
    }
    if (flow.sats === 0) return "In and out cancel out over the last year"
    return "Net sats in and out over the last year, at today's rate"
  }, [activity, activityStatus, flow.sats])
  const hasFlow = activity.length > 0

  return (
    <FlowsArea
      className="h-full"
      title="Flows"
      description={description}
      totalLabel="Net flow, 1 year"
      total={hasFlow ? flow.total : undefined}
      changeLabel="Today"
      change={hasFlow ? flow.latest : undefined}
      data={flow.points}
      currency={currency}
      locale={APP_LOCALE}
    />
  )
}

/** The network strip under the grid: one row of live fee estimates, full width. */
export function FeesTile() {
  const { fees, feesStatus, refresh, currency } = useWallet()
  const { price } = usePrice()
  const tiers = [
    { label: "Next block", value: fees?.fastest },
    { label: "~30 min", value: fees?.halfHour },
    { label: "~1 hour", value: fees?.hour },
  ]
  const typical = fees?.fastest ? satsToFiat(fees.fastest * TYPICAL_TX_VB, price) : null

  return (
    <ChartCard className="gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_minmax(0,1.3fr)] lg:items-center lg:gap-0 lg:divide-x lg:divide-border-soft">
        <div className="col-span-2 lg:col-span-1 lg:pr-5">
          <h2 className="typo-heading-01-semibold text-fg-loud">Network</h2>
          <p className="typo-label-01-regular mt-1.5 text-fg-soft">
            {feesStatus === "failed" && fees == null
              ? "Couldn't load live fee estimates."
              : `Live mempool fee rate in sat/vB${fees?.mempoolCount != null ? ` · ${formatSats(fees.mempoolCount)} queued` : ""}`}
          </p>
          {feesStatus === "failed" && fees == null && (
            <button
              type="button"
              onClick={() => refresh()}
              className="typo-label-01-medium mt-2 h-8 select-none rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry loading
            </button>
          )}
        </div>
        {tiers.map((tier) => (
          <div key={tier.label} className="lg:px-5">
            <p className="typo-label-01-medium text-fg-soft">{tier.label}</p>
            <p className="typo-heading-02-semibold mt-1.5 flex items-baseline gap-1 tabular-nums text-fg-loud">
              {tier.value ?? "—"}
              <span className="typo-label-01-regular text-fg-soft">sat/vB</span>
            </p>
          </div>
        ))}
        <div className="lg:pl-5">
          <p className="typo-label-01-medium text-fg-soft">Typical 140 vB tx</p>
          <p className="typo-heading-02-semibold mt-1.5 tabular-nums text-fg-loud">
            {typical == null ? "—" : formatFiat(typical, currency)}
          </p>
        </div>
      </div>
    </ChartCard>
  )
}

export function EmptyTile({ label, hint = "Add a source in Sources to fill this tile." }: { label: string; hint?: string }) {
  return (
    <ChartCard className="h-full min-h-56 items-center justify-center gap-2 text-center">
      <p className="typo-heading-03-semibold text-fg-loud">{label}</p>
      <p className="typo-label-02-regular max-w-52 text-fg-soft">{hint}</p>
    </ChartCard>
  )
}
