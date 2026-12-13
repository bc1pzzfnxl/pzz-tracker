// Vendored from Panelo UI (components/panelo/ui/card.tsx), MIT.
// Adaptations: cn from @/lib/utils, surface tokens mapped to this project's
// (bg-surface-white / text-fg-loud / border-sub, rounded-3xl to match ChartCard).
// Only the root Card is vendored — the parts this app does not use stay upstream.

import * as React from "react"

import { cn } from "@/lib/utils"

function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card" className={cn("bg-surface-white text-fg-loud rounded-3xl border border-border-sub", className)} {...props} />
}

export { Card }
