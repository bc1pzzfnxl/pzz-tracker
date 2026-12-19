"use client"

import * as React from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip"
import { Info } from "lucide-react"

import { cn } from "@/lib/utils"

interface InfoTipProps {
  /** Visible control label, used to name the trigger for assistive tech. */
  label: string
  children: React.ReactNode
  className?: string
}

/**
 * Small info button beside a control label. Hover, focus, click and tap all
 * open the plain-language hint; it closes on Escape, an outside press or when
 * focus leaves. Styling for the popup and its entrance lives in global.css
 * (`.info-tip`), so the tooltip stays readable in both appearances and turns
 * into a plain fade under reduced motion.
 */
export function InfoTip({ label, children, className }: InfoTipProps) {
  return (
    <Tooltip toggleable delay={300} closeDelay={80} type="description">
      <TooltipTrigger
        type="button"
        aria-label={`Explain ${label}`}
        className={cn(
          "relative inline-flex size-5 shrink-0 items-center justify-center rounded-full text-icon-normal outline-none transition-colors duration-150 ease-out after:absolute after:-inset-0.5 pointer-fine:hover:text-icon-loud focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none",
          className,
        )}
      >
        <Info aria-hidden size={14} strokeWidth={2} />
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className="info-tip z-50 max-w-64 rounded-xl border border-border-sub bg-chart-tooltip-background px-3 py-2 text-left typo-body-02-regular text-chart-tooltip-foreground text-pretty shadow-lg/5"
      >
        {children}
      </TooltipContent>
    </Tooltip>
  )
}
