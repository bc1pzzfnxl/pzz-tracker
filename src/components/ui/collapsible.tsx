"use client"

// Vendored from Panelo UI (components/panelo/ui/collapsible.tsx), MIT.
// Adaptations: the slot helper inlined from components/panelo/lib/slot.

import * as React from "react"
import { CollapsibleTrigger as CollapsibleTriggerPrimitive } from "@ui-sdk/react/collapsible"

// `asChild` on top of the primitive's `render`: the child becomes the rendered element and keeps
// its own content, so existing `<Trigger asChild><Link /></Trigger>` call sites work unchanged.
function slot<C>(asChild: boolean | undefined, children: C): { children: C } | { render: React.ReactElement<Record<string, any>>; children: React.ReactNode } {
  if (!asChild || !React.isValidElement<{ children?: React.ReactNode }>(children)) return { children }
  return { render: children as React.ReactElement<Record<string, any>>, children: children.props.children }
}

function CollapsibleTrigger({ asChild, children, ...props }: React.ComponentProps<typeof CollapsibleTriggerPrimitive> & { asChild?: boolean }) {
  return <CollapsibleTriggerPrimitive {...props} {...slot(asChild, children)} />
}

export { Collapsible, CollapsiblePanel as CollapsibleContent } from "@ui-sdk/react/collapsible"
export { CollapsibleTrigger }
