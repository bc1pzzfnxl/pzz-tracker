import * as React from "react"
import { Slot } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Vendored from Panelo UI (components/panelo/ui/badge.tsx), MIT.
// Adaptations: cn from @/lib/utils, Slot from radix-ui, and the tonal
// variants mapped onto this project's positive / data / danger ramps instead
// of the stock shadcn palette.

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-transparent px-2 py-0.5 typo-label-01-medium leading-none outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-accent text-accent-on [a&]:hover:bg-accent-strong",
        secondary: "bg-surface-soft text-fg-normal [a&]:hover:bg-surface-subdued",
        outline: "border-border-sub text-fg-normal [a&]:hover:border-border-normal [a&]:hover:text-fg-loud",
        destructive: "bg-danger-soft text-danger-strong",
        positive: "bg-positive-soft text-positive-strong",
        data: "bg-data-tint text-data-strong",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"
  return <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
