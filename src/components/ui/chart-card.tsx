import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * The white card every chart sits in (Figma: Background/White, 24 radius, 20 padding, 24 gap, clips its content).
 * It carries data-charts, which pins the chart palette to the card instead of
 * letting it float on the page; `global.css` re-declares the same tokens under
 * `.dark [data-charts]`, so the card still follows the theme.
 */
function ChartCard({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-card"
      data-charts=""
      className={cn("relative flex flex-col gap-6 overflow-hidden rounded-3xl bg-surface-white p-5 font-rounded text-fg-loud antialiased", className)}
      {...props}
    />
  )
}

export { ChartCard }
