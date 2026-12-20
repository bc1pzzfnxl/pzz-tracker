"use client"

// Vendored from Panelo UI (components/panelo/ui/toggle.tsx), MIT, on the
// @ui-sdk/react Toggle primitive. Adaptations: cn from @/lib/utils, pill
// radii, this project's semantic pressed states and typo roles, and the
// coarse-pointer 44 px touch target.

import * as React from "react"
import { Toggle as TogglePrimitive } from "@ui-sdk/react/toggle"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const toggleVariants = cva(
  "inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent outline-none transition-[transform,background-color,border-color,color,opacity] duration-150 ease-out active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-40 data-disabled:pointer-events-none data-disabled:opacity-40 motion-reduce:transition-[background-color,border-color,color,opacity] motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-transparent text-fg-normal hover:bg-surface-soft hover:text-fg-loud data-pressed:bg-surface-subdued data-pressed:text-fg-loud",
        outline:
          "border-border-soft bg-surface-white text-fg-normal hover:border-border-normal hover:text-fg-loud data-pressed:border-transparent data-pressed:bg-fg-loud data-pressed:text-fg-white",
      },
      size: {
        default: "h-9 px-4 typo-label-02-medium pointer-coarse:h-11",
        sm: "h-8 px-3 typo-label-02-medium pointer-coarse:h-11",
        lg: "h-11 px-6 typo-label-02-semibold",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

function Toggle({ className, variant, size, ...props }: React.ComponentProps<typeof TogglePrimitive> & VariantProps<typeof toggleVariants>) {
  return <TogglePrimitive className={cn(toggleVariants({ variant, size }), className)} {...props} />
}

export { Toggle, toggleVariants }
