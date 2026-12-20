"use client"

// Vendored from Panelo UI (components/panelo/ui/input.tsx), MIT, on the
// @ui-sdk/react Input primitive. Adaptations: cn from @/lib/utils, this
// project's field tokens (control border, 12 px radius, focus ring) and typo
// role, and the 16 px mobile text that stops iOS zooming on focus.

import * as React from "react"
import { Input as InputPrimitive } from "@ui-sdk/react/input"

import { cn } from "@/lib/utils"

// Callers may pass numbers for `type="number"`; the primitive's Input value is text.
function Input({
  className,
  value,
  defaultValue,
  ...props
}: Omit<React.ComponentProps<typeof InputPrimitive>, "value" | "defaultValue"> & {
  value?: string | number
  defaultValue?: string | number
}) {
  return (
    <InputPrimitive
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      className={cn(
        "flex h-9 w-full min-w-0 rounded-xl border border-[color:var(--border-control)] bg-surface-base px-3 py-1 typo-label-02-regular text-fg-loud outline-none transition-[border-color,box-shadow] duration-150 ease-out placeholder:font-normal placeholder:text-fg-soft focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus aria-invalid:border-danger aria-invalid:focus-visible:border-danger aria-invalid:focus-visible:ring-danger disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11 pointer-coarse:text-base motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  )
}

export { Input }
