"use client"

import * as React from "react"
import { SPOT_CURRENCIES } from "@/lib/mempool"
import { useWallet, WalletProvider } from "./WalletProvider"
import { SourcePanel } from "./SourcePanel"
import { TxPanel } from "./TxPanel"
import {
  ActivityTile,
  AllocationTile,
  FeesTile,
  FlowsTile,
  HeroTile,
  PnlTile,
  SpotTile,
  UtxoTile,
} from "./Tiles"

/** Page action cluster for the global header: currency + Sources. */
export function WalletActions({ onSources }: { onSources: () => void }) {
  const { currency, pickCurrency } = useWallet()
  return (
    <>
      <label className="sr-only" htmlFor="currency">
        Display currency
      </label>
      <select
        id="currency"
        value={currency}
        onChange={(event) => pickCurrency(event.target.value as (typeof SPOT_CURRENCIES)[number])}
        className="typo-label-02-medium h-9 rounded-full border border-border-soft bg-surface-white px-3 text-fg-loud outline-none pointer-coarse:h-11 pointer-coarse:text-[16px] focus-visible:ring-2 focus-visible:ring-focus"
      >
        {SPOT_CURRENCIES.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={onSources}
        className="typo-label-02-medium h-9 select-none rounded-full bg-fg-loud px-4 text-fg-white outline-none transition-[transform,opacity] duration-150 ease-out hover:opacity-85 active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
      >
        Sources
      </button>
    </>
  )
}

/** The page title, invisible on screen: the header wordmark already says the
 *  name, so this heading only carries the document outline for assistive tech. */
export function WalletTitle() {
  return <h1 className="sr-only">pzz-tracker</h1>
}

/**
 * The wallet body (tile grid, footer, panels). Always mounted by the
 * shell and toggled with `hidden`, so switching tabs never loses its state.
 * Must render under WalletProvider.
 */
export function WalletScope({
  sourcesOpen,
  onSources,
  onCloseSources,
  onNavigate,
}: {
  sourcesOpen: boolean
  onSources: () => void
  onCloseSources: () => void
  onNavigate: (page: "wallet" | "bench") => void
}) {
  const { vault, status, refresh } = useWallet()
  const [txid, setTxid] = React.useState<string | null>(null)
  const empty = vault.sources.length === 0

  return (
    <>
      <WalletTitle />
      <main id="wallet-grid">
        {empty ? (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12 xl:gap-4">
          <div className="md:col-span-2 xl:col-span-8">
            <EmptyHero onSources={onSources} />
          </div>
          <div className="md:col-span-2 xl:col-span-4">
            <SpotTile />
          </div>
          <div className="md:col-span-2 xl:col-span-12">
            <FeesTile />
          </div>
        </div>
      ) : status !== "ready" ? (
        <div className="mt-3 flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-3xl bg-surface-white">
          <p className="typo-label-02-medium text-fg-soft">
            {status === "error" ? "Feeds unavailable." : "Loading your wallet…"}
          </p>
          {status === "error" && (
            <button
              type="button"
              onClick={() => refresh()}
              className="typo-label-02-medium h-9 select-none rounded-full border border-border-soft px-4 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
            >
              Retry
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12 xl:gap-4">
          <div className="md:col-span-2 xl:col-span-8">
            <HeroTile />
          </div>
          <div className="xl:col-span-4">
            <ActivityTile onOpenTx={setTxid} />
          </div>
          <div className="xl:col-span-7">
            <PnlTile />
          </div>
          <div className="md:col-span-2 xl:col-span-5">
            <UtxoTile onOpenTx={setTxid} />
          </div>
          <div className="xl:col-span-7">
            <SpotTile />
          </div>
          <div className="xl:col-span-5">
            <AllocationTile />
          </div>
          <div className="md:col-span-2 xl:col-span-12">
            <FlowsTile />
          </div>
          <div className="md:col-span-2 xl:col-span-12">
            <FeesTile />
          </div>
        </div>
      )}
      </main>

      <p className="typo-label-01-regular mt-4 text-center text-fg-soft">
        Watch-only · addresses are sent to mempool.space / Blockstream / Coinbase through proxied feeds · never any private key ·{" "}
        <button
          type="button"
          onClick={() => onNavigate("bench")}
          className="underline underline-offset-2 outline-none hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
        >
          Benchmark strategies vs DCA
        </button>
      </p>
      <SourcePanel open={sourcesOpen} onClose={onCloseSources} />
      <TxPanel txid={txid} onClose={() => setTxid(null)} />
    </>
  )
}

/** Memoised: its props are stable across tab switches, so the eight wallet
 *  tiles (and their charts) never re-render when the nav changes. */
export const WalletBody = React.memo(function WalletBody({
  sourcesOpen,
  onSources,
  onCloseSources,
  onNavigate,
}: {
  sourcesOpen: boolean
  onSources: () => void
  onCloseSources: () => void
  onNavigate: (page: "wallet" | "bench") => void
}) {
  return (
    <WalletScope
      sourcesOpen={sourcesOpen}
      onSources={onSources}
      onCloseSources={onCloseSources}
      onNavigate={onNavigate}
    />
  )
})

function EmptyHero({ onSources }: { onSources: () => void }) {
  return (
    <div className="flex h-full min-h-[520px] flex-col justify-between rounded-3xl bg-surface-white p-5">
      <div>
        <p className="typo-label-02-medium text-fg-soft">Portfolio value</p>
        <p className="typo-heading-05-semibold mt-2 text-fg-loud">$0.00</p>
        <p className="typo-label-02-regular mt-1 text-fg-soft">0.00000000 BTC</p>
      </div>
      <div className="mt-6">
        <h2 className="typo-heading-02-semibold text-fg-loud">Track your first wallet</h2>
        <p className="typo-description-02-medium mt-2 max-w-md text-fg-soft">
          Paste a Bitcoin address or an extended pubkey (xpub / ypub / zpub). The xpub is gap-scanned for its active
          addresses — no keys, no login, everything stays in this browser.
        </p>
        <button
          type="button"
          onClick={onSources}
          className="typo-label-02-medium mt-4 h-10 select-none rounded-full bg-positive-soft0 px-5 text-white outline-none transition-[transform,opacity] duration-150 ease-out hover:opacity-90 active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
        >
          Add a source
        </button>
      </div>
      <div className="mt-6 grid gap-2 sm:grid-cols-3">
        {["Allocation", "PnL", "Activity"].map((label) => (
          <div key={label} className="rounded-xl border border-dashed border-border-sub px-3 py-2.5">
            <p className="typo-label-02-medium text-fg-normal">{label}</p>
            <p className="typo-label-01-regular mt-1 text-fg-soft">fills once a source is tracked</p>
          </div>
        ))}
      </div>
    </div>
  )
}
