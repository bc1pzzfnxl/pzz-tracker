"use client"

// Vendored from Panelo UI (components/panelo/ui/collapsible.tsx), MIT, on the
// @ui-sdk/react Collapsible primitive. Adaptations: cn/slot from @/lib/utils,
// the primitive owns open state, aria-expanded and aria-controls.

import * as React from "react"
import {
  Collapsible as CollapsiblePrimitive,
  CollapsiblePanel,
  CollapsibleTrigger as CollapsibleTriggerPrimitive,
} from "@ui-sdk/react/collapsible"

import { cn } from "@/lib/utils"

function slot(asChild: boolean | undefined, children: unknown) {
  if (!asChild || !React.isValidElement<{ children?: React.ReactNode }>(children)) {
    return { children: children as React.ReactNode }
  }
  return { render: children, children: children.props.children }
}

function CollapsibleTrigger({
  asChild = false,
  children,
  className,
  ...props
}: React.ComponentProps<typeof CollapsibleTriggerPrimitive> & { asChild?: boolean }) {
  return (
    <CollapsibleTriggerPrimitive
      className={cn("outline-none", className)}
      {...props}
      {...slot(asChild, children)}
    />
  )
}

const Collapsible = CollapsiblePrimitive

// The SDK panel is the measured-height box the trigger controls; the call
// site's visual classes (margin, border, padding, type) sit on an inner div so
// the outer height can collapse to 0 without being clamped by padding/border.
function CollapsibleContent({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof CollapsiblePanel>, "children" | "className"> & {
  children?: React.ReactNode
  className?: string
}) {
  return (
    <CollapsiblePanel {...props}>
      <div className={className}>{children}</div>
    </CollapsiblePanel>
  )
}

export { Collapsible, CollapsibleContent, CollapsibleTrigger }
