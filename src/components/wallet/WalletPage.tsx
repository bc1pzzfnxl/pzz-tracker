"use client"

import * as React from "react"
import { Loading } from "@/components/ui/loading"
import { SPOT_CURRENCIES } from "@/lib/mempool"
import { useWallet } from "./WalletProvider"
import { SampleSpotTile, SampleWallet } from "./WalletSample"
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
  const {
    currency,
    actions: { pickCurrency },
  } = useWallet()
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

/** Samples only measure the hidden skeleton; their controls do nothing. */
const noop = () => {}

/**
 * The wallet body (tile grid, footer, panels). Always mounted by the
 * shell and toggled with `hidden`, so switching tabs never loses its state.
 * Must render under WalletProvider.
 *
 * Every tile is wrapped in a measured skeleton: while the wallet or one of its
 * feeds is loading, the tile's own layout is rendered from the sample data in
 * WalletSample and drawn as a skeleton, so the grid never collapses to a
 * loading message and nothing shifts when the numbers arrive.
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
  const {
    vault,
    portfolio: { pnl },
    feeds: { status, utxos, activity, fees, feesStatus, activityStatus, utxoStatus, spot },
    actions: { refresh },
  } = useWallet()
  const [txid, setTxid] = React.useState<string | null>(null)
  const empty = vault.sources.length === 0
  const boot = status !== "ready"
  const activityLoading = boot || (activityStatus === "loading" && activity.length === 0)
  const utxoLoading = boot || (utxoStatus === "loading" && utxos.length === 0)
  const pnlLoading = boot || (utxoStatus === "loading" && pnl.rows.length === 0)
  const feesLoading = feesStatus === "loading" && fees == null && status !== "error"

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
            <Loading fill loading={!spot && status !== "error"} label="Loading spot price" sample={<SampleSpotTile />}>
              <SpotTile />
            </Loading>
          </div>
          <div className="md:col-span-2 xl:col-span-12">
            <Loading loading={feesLoading} label="Loading network fees" sample={<SampleWallet><FeesTile /></SampleWallet>}>
              <FeesTile />
            </Loading>
          </div>
        </div>
      ) : status === "error" ? (
        <div className="mt-3 flex min-h-[420px] flex-col items-center justify-center gap-2 rounded-3xl bg-surface-white px-6 text-center">
          <p className="typo-label-02-medium text-fg-loud">Couldn't load your wallet feeds.</p>
          <p className="typo-label-02-regular max-w-sm text-fg-soft">Check your connection, then try again. Your tracked sources stay in this browser.</p>
          <button
            type="button"
            onClick={() => refresh()}
            className="typo-label-02-medium mt-1 h-9 select-none rounded-full border border-border-soft px-4 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Retry loading
          </button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12 xl:gap-4">
          <div className="md:col-span-2 xl:col-span-8">
            <Loading fill loading={boot} label="Loading portfolio value" sample={<SampleWallet><HeroTile /></SampleWallet>}>
              <HeroTile />
            </Loading>
          </div>
          <div className="xl:col-span-4">
            <Loading
              fill
              loading={activityLoading}
              label="Loading activity"
              sample={<SampleWallet><ActivityTile onOpenTx={noop} /></SampleWallet>}
            >
              <ActivityTile onOpenTx={setTxid} />
            </Loading>
          </div>
          <div className="xl:col-span-7">
            <Loading
              fill
              loading={pnlLoading}
              label="Loading unrealized PnL"
              sample={<SampleWallet><PnlTile /></SampleWallet>}
            >
              <PnlTile />
            </Loading>
          </div>
          <div className="md:col-span-2 xl:col-span-5">
            <Loading
              fill
              loading={utxoLoading}
              label="Loading coins"
              sample={<SampleWallet><UtxoTile onOpenTx={noop} /></SampleWallet>}
            >
              <UtxoTile onOpenTx={setTxid} />
            </Loading>
          </div>
          <div className="xl:col-span-7">
            <Loading fill loading={boot} label="Loading Bitcoin spot chart" sample={<SampleSpotTile />}>
              <SpotTile />
            </Loading>
          </div>
          <div className="xl:col-span-5">
            <Loading fill loading={boot} label="Loading allocation" sample={<SampleWallet><AllocationTile /></SampleWallet>}>
              <AllocationTile />
            </Loading>
          </div>
          <div className="md:col-span-2 xl:col-span-12">
            <Loading fill loading={activityLoading} label="Loading net flows" sample={<SampleWallet><FlowsTile /></SampleWallet>}>
              <FlowsTile />
            </Loading>
          </div>
          <div className="md:col-span-2 xl:col-span-12">
            <Loading fill loading={feesLoading} label="Loading network fees" sample={<SampleWallet><FeesTile /></SampleWallet>}>
              <FeesTile />
            </Loading>
          </div>
        </div>
      )}
      </main>

      <p className="typo-label-01-regular mt-4 text-center text-fg-soft">
        Watch-only: addresses go to mempool.space, Blockstream and Coinbase through proxied feeds. Never paste a private key.{" "}
        <button
          type="button"
          onClick={() => onNavigate("bench")}
          className="underline underline-offset-2 outline-none hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus"
        >
          Compare strategies in the benchmark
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
        <p className="typo-heading-04-semibold mt-2 text-fg-soft">No source tracked yet</p>
      </div>
      <div className="mt-6">
        <h2 className="typo-heading-02-semibold text-fg-loud">Track your first source</h2>
        <p className="typo-description-02-medium mt-2 max-w-md text-fg-soft">
          Paste a Bitcoin address or an extended pubkey (xpub, ypub or zpub). We check its addresses up to the last one
          that has activity. No keys, no login; everything stays in this browser.
        </p>
        <button
          type="button"
          onClick={onSources}
          className="typo-label-02-medium mt-4 h-10 select-none rounded-full bg-accent px-5 text-accent-on outline-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-strong active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
        >
          Add a source
        </button>
      </div>
      <div className="mt-6 grid gap-2 sm:grid-cols-3">
        {["Allocation", "PnL", "Activity"].map((label) => (
          <div key={label} className="rounded-xl border border-dashed border-border-sub px-3 py-2.5">
            <p className="typo-label-02-medium text-fg-normal">{label}</p>
            <p className="typo-label-01-regular mt-1 text-fg-soft">Fills once you track a source.</p>
          </div>
        ))}
      </div>
    </div>
  )
}
