"use client"

// Vendored from Panelo UI (components/panelo/ui/tabs.tsx), MIT, on the
// @ui-sdk/react Tabs primitive. Adaptations: cn from @/lib/utils, this
// project's surface/text/border tokens and typo roles, and the pill list's
// selected segment as a white thumb on the sunken track.

import * as React from "react"
import { Tabs as TabsPrimitive, TabsList as TabsListPrimitive, TabsPanel, TabsTab } from "@ui-sdk/react/tabs"

import { cn } from "@/lib/utils"

type TabsProps = Omit<React.ComponentProps<typeof TabsPrimitive>, "onValueChange"> & {
  onValueChange?: (value: string) => void
}

// `onValueChange` reports a string; the primitive can report `null` for "nothing selected", which these tabs never allow.
function Tabs({ className, onValueChange, ...props }: TabsProps) {
  return (
    <TabsPrimitive
      className={cn("flex flex-col gap-2", className)}
      onValueChange={onValueChange && ((value: string | null) => value !== null && onValueChange(value))}
      {...props}
    />
  )
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsListPrimitive>) {
  return (
    <TabsListPrimitive
      className={cn("inline-flex h-9 w-fit items-center justify-center rounded-full bg-surface-base p-[3px] text-fg-normal", className)}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsTab>) {
  return (
    <TabsTab
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 typo-label-02-medium text-fg-normal outline-none transition-colors duration-150 ease-out hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus data-selected:bg-surface-white data-selected:text-fg-loud data-selected:shadow-sm disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPanel>) {
  return <TabsPanel className={cn("flex-1 outline-none", className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
