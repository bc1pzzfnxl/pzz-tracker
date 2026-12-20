"use client"

// Vendored from Panelo UI (components/panelo/ui/switch.tsx), MIT, on the
// @ui-sdk/react Switch primitive. Adaptations: cn from @/lib/utils, this
// project's positive / subdued track tokens and fg-loud thumb, and children
// support so a call site can compose a labelled pill on the one button.

import * as React from "react"
import { Switch as SwitchPrimitive, SwitchThumb as SwitchThumbPrimitive } from "@ui-sdk/react/switch"

import { cn } from "@/lib/utils"

function Switch({ className, children, ...props }: React.ComponentProps<typeof SwitchPrimitive>) {
  return (
    <SwitchPrimitive
      className={cn(
        "inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-surface-subdued p-0.5 outline-none transition-colors duration-200 ease-out data-checked:bg-positive focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-white disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-[border-color,background-color]",
        className,
      )}
      {...props}
    >
      {children ?? <SwitchThumb />}
    </SwitchPrimitive>
  )
}

function SwitchThumb({ className, ...props }: React.ComponentProps<typeof SwitchThumbPrimitive>) {
  return (
    <SwitchThumbPrimitive
      className={cn(
        "pointer-events-none block size-3.5 shrink-0 rounded-full bg-fg-soft shadow-sm transition-[transform,background-color] duration-200 ease-out data-checked:translate-x-[1.125rem] data-checked:bg-fg-loud data-unchecked:translate-x-0.5 motion-reduce:transition-[background-color]",
        className,
      )}
      {...props}
    />
  )
}

export { Switch, SwitchThumb }
