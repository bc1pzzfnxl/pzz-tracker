"use client"

import * as React from "react"

interface SliderProps {
  label: string
  display: string
  min: number
  max: number
  step: number
  value: number
  onChange: (v: number) => void
  disabled?: boolean
}

/**
 * Real slider: pointer drag with capture, keyboard arrows, focus ring,
 * visible fill. Native range inputs felt click-only with their tiny thumb.
 */
export function Slider({ label, display, min, max, step, value, onChange, disabled = false }: SliderProps) {
  const trackRef = React.useRef<HTMLDivElement | null>(null)
  const [dragging, setDragging] = React.useState(false)

  const clampRound = React.useCallback(
    (v: number) => {
      const c = Math.min(max, Math.max(min, v))
      // Kill binary float noise (1.7000000000000002) so strict-equality checks
      // against axis values (1.7) cannot fail.
      return Number((Math.round(c / step) * step).toFixed(6))
    },
    [min, max, step],
  )

  const fromClientX = React.useCallback(
    (clientX: number) => {
      const el = trackRef.current
      if (!el) return value
      const rect = el.getBoundingClientRect()
      const ratio = rect.width > 0 ? (clientX - rect.left) / rect.width : 0
      return clampRound(min + ratio * (max - min))
    },
    [clampRound, min, max, value],
  )

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    onChange(fromClientX(e.clientX))
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || e.buttons === 0) return
    onChange(fromClientX(e.clientX))
  }
  const onPointerUp = () => setDragging(false)

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault()
      onChange(clampRound(value + step))
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault()
      onChange(clampRound(value - step))
    } else if (e.key === "Home") {
      e.preventDefault()
      onChange(min)
    } else if (e.key === "End") {
      e.preventDefault()
      onChange(max)
    }
  }

  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0

  return (
    <div className={disabled ? "opacity-45" : undefined}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="typo-label-02-medium shrink-0 text-fg-normal">{label}</span>
        <span className="typo-label-02-semibold min-w-0 truncate text-right text-fg-loud tabular-nums">{display}</span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={display}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className="relative mt-2 h-7 cursor-pointer touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-focus rounded-full"
      >
        <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-surface-subdued" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-positive-soft0"
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
        <div
          className={`absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface-loud shadow transition-[transform] duration-150 ease-out motion-reduce:scale-100 ${dragging ? "scale-110" : ""}`}
          style={{ left: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  )
}
