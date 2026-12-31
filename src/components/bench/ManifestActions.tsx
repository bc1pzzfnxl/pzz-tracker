"use client"

import * as React from "react"
import { Copy, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { BenchCacheEntry } from "@/lib/bench/cache"
import type { BenchResult } from "@/lib/bench/engine"
import { buildRunManifest, formatRunManifest, manifestFileName, type ManifestMoney } from "@/lib/bench/manifest"
import type { ParamValues } from "@/lib/bench/strategies"
import type { DateRange } from "@/lib/bench/windows"

interface ManifestActionsProps {
  strategyId: string
  strategyName: string
  params: ParamValues
  selectedRange: DateRange
  money: ManifestMoney
  result: BenchResult
  dataInfo: BenchCacheEntry
}

/** Copy or download the current run as a reproducible JSON receipt. */
export function ManifestActions({
  strategyId,
  strategyName,
  params,
  selectedRange,
  money,
  result,
  dataInfo,
}: ManifestActionsProps) {
  const [status, setStatus] = React.useState("")
  const timer = React.useRef<number | null>(null)

  React.useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const announce = (message: string, reset = true) => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    setStatus(message)
    if (reset) {
      timer.current = window.setTimeout(() => setStatus(""), 2400)
    }
  }

  const build = () =>
    buildRunManifest({
      strategyId,
      strategyName,
      params,
      selectedRange,
      money,
      result,
      provenance: {
        source: dataInfo.source,
        fetchedAt: dataInfo.fetchedAt,
        cache: dataInfo.cache,
        candleCount: dataInfo.candles.length,
      },
      candles: dataInfo.candles,
    })

  const copy = async () => {
    try {
      const manifest = await build()
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable")
      await navigator.clipboard.writeText(formatRunManifest(manifest))
      announce("Manifest copied")
    } catch {
      announce("Couldn't copy — use Download JSON", false)
    }
  }

  const download = async () => {
    try {
      const manifest = await build()
      const blob = new Blob([formatRunManifest(manifest)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = manifestFileName(manifest)
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      announce("Manifest downloaded")
    } catch {
      announce("Couldn't build the manifest", false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="link"
        size="inline"
        onClick={() => void copy()}
        className="typo-label-02-medium inline-flex items-center gap-1.5"
      >
        <Copy aria-hidden size={14} strokeWidth={2} />
        Copy manifest
      </Button>
      <Button
        type="button"
        variant="link"
        size="inline"
        onClick={() => void download()}
        className="typo-label-02-medium inline-flex items-center gap-1.5"
      >
        <Download aria-hidden size={14} strokeWidth={2} />
        Download JSON
      </Button>
      <span role="status" aria-live="polite" className="typo-label-01-regular text-fg-normal">
        {status}
      </span>
    </>
  )
}
