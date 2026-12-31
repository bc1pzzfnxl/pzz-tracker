"use client"

// The 36-cell parameter grid as a semantic table of toggle buttons. The
// surrounding Lab panel owns the heading, best line and caveat.

import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatSignedPct } from "@/lib/bench/format"
import { cn } from "@/lib/utils"

export interface HeatmapAxes {
  xs: number[]
  ys: number[]
  axDisplay: string
  ayDisplay: string
}

interface HeatmapGridProps {
  axes: HeatmapAxes
  grid: number[][]
  activeX: number | null
  activeY: number | null
  best: { x: number; y: number } | null
  onSelect: (x: number, y: number) => void
}

function HeatmapGrid({ axes, grid, activeX, activeY, best, onSelect }: HeatmapGridProps) {
  const cell = (x: number, y: number) => {
    const value = grid[y]?.[x]
    return typeof value === "number" && Number.isFinite(value) ? value : NaN
  }
  return (
    <Table className="w-auto border-separate border-spacing-1">
      <TableHeader className="[&_tr]:border-0">
        <TableRow className="border-0 hover:bg-transparent">
          <TableHead className="typo-label-01-regular h-auto w-24 pr-2 pb-1 text-right align-bottom leading-normal whitespace-normal text-fg-normal">
            {axes.ayDisplay} (rows) / {axes.axDisplay} (columns)
          </TableHead>
          {axes.xs.map((xv) => (
            <TableHead
              key={xv}
              className="typo-label-01-medium h-auto px-1 pb-1 text-center align-bottom font-medium text-fg-normal tabular-nums"
            >
              {xv}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {axes.ys.map((yv, y) => (
          <TableRow key={yv} className="border-0 hover:bg-transparent">
            <TableHead className="typo-label-01-medium h-auto pr-1 text-right font-medium text-fg-normal tabular-nums">
              {yv}
            </TableHead>
            {axes.xs.map((xv, x) => {
              const v = cell(x, y)
              const active = activeX === xv && activeY === yv
              const isBest = best !== null && best.x === x && best.y === y
              return (
                <TableCell key={xv} className="p-0">
                  <Button
                    type="button"
                    variant="none"
                    size="inline"
                    onClick={() => onSelect(xv, yv)}
                    aria-label={`${axes.axDisplay} ${xv}, ${axes.ayDisplay} ${yv}: ${
                      Number.isFinite(v) ? `${formatSignedPct(v, 1)} vs baseline` : "not a valid combination"
                    }`}
                    aria-pressed={active}
                    className={cn(
                      "typo-label-01-medium h-11 w-12 rounded-xl border-transparent px-1 tabular-nums transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus sm:w-16 sm:px-2",
                      active
                        ? "bg-accent text-accent-on"
                        : !Number.isFinite(v)
                          ? "bg-surface-soft text-fg-disable"
                          : v > 0
                            ? "bg-positive-tint text-positive-strong"
                            : v < 0
                              ? "bg-danger-soft text-danger-strong"
                              : "bg-surface-soft text-fg-normal",
                      isBest && !active && "ring-1 ring-focus",
                    )}
                  >
                    {Number.isFinite(v) ? formatSignedPct(v, 1).replace("%", "") : "—"}
                  </Button>
                </TableCell>
              )
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export { HeatmapGrid }
