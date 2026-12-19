"use client"

import * as React from "react"
import { Slider as PaneloSlider } from "@/components/ui/slider"
import { InfoTip } from "@/components/ui/info-tip"
import { cn } from "@/lib/utils"

interface SliderProps {
  label: string
  display: string
  min: number
  max: number
  step: number
  value: number
  onChange: (v: number) => void
  disabled?: boolean
  /** The value is out of a valid combination: label, value and control go danger. */
  invalid?: boolean
  /** Plain-language explanation shown by the info button beside the label. */
  hint?: string
}

/**
 * Labelled slider row: the bench's label/display line over Panelo's Slider
 * (UI SDK primitive under it — pointer drag, keyboard arrows and ARIA come
 * from there). Values are rounded to kill binary float noise (1.7000000000000002),
 * so strict-equality checks against axis values (1.7) cannot fail.
 */
export function Slider({
  label,
  display,
  min,
  max,
  step,
  value,
  onChange,
  disabled = false,
  invalid = false,
  hint,
}: SliderProps) {
  const clampRound = React.useCallback(
    (v: number) => {
      const c = Math.min(max, Math.max(min, v))
      return Number((Math.round(c / step) * step).toFixed(6))
    },
    [min, max, step],
  )

  // The thumb answers the key or pointer immediately; the parent's state
  // update can arrive a frame later without the draft snapping back to a
  // previously sent value. An external change (reset or new profile) breaks
  // the sent queue and adopts the prop.
  const [draft, setDraft] = React.useState(value)
  const sent = React.useRef<number[]>([])
  React.useEffect(() => {
    const seen = sent.current.indexOf(value)
    if (seen >= 0) {
      sent.current.splice(0, seen + 1)
      return
    }
    sent.current.length = 0
    setDraft(value)
  }, [value])

  return (
    <div className={disabled ? "opacity-45" : undefined}>
      {/* Wraps instead of squeezing: on a narrow Timeline row the date drops
          under its label rather than breaking into one word per line. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="flex min-w-0 items-center gap-1">
          <span
            className={cn(
              "typo-label-02-medium min-w-0 transition-colors duration-150 ease-out motion-reduce:transition-none",
              invalid ? "text-danger-strong" : "text-fg-normal",
            )}
          >
            {label}
          </span>
          {hint ? <InfoTip label={label}>{hint}</InfoTip> : null}
        </span>
        <span
          className={cn(
            "typo-label-02-semibold min-w-0 text-end leading-snug tabular-nums transition-colors duration-150 ease-out motion-reduce:transition-none",
            invalid ? "text-danger-strong" : "text-fg-loud",
          )}
        >
          {display}
        </span>
      </div>
      <PaneloSlider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[draft]}
        disabled={disabled}
        invalid={invalid}
        onValueChange={(next) => {
          const n = next[0]
          if (n === undefined) return
          const rounded = clampRound(n)
          setDraft(rounded)
          sent.current.push(rounded)
          onChange(rounded)
        }}
        className="mt-2 h-7"
      />
    </div>
  )
}
