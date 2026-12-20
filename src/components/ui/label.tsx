"use client"

// Vendored from Panelo UI (components/panelo/ui/label.tsx), MIT, on the
// @ui-sdk/react Label primitive. Adaptations: cn from @/lib/utils and this
// project's label typo role and text token.

import * as React from "react"
import { Label as LabelPrimitive } from "@ui-sdk/react/label"

import { cn } from "@/lib/utils"

function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive>) {
  return (
    <LabelPrimitive
      className={cn(
        "block select-none typo-label-02-medium leading-snug text-fg-normal peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  )
}

export { Label }
