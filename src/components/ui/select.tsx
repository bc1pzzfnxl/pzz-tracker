"use client"

// Vendored from Panelo UI (components/panelo/ui/select.tsx), MIT, on the
// @ui-sdk/react Select primitive. Adaptations: cn from @/lib/utils, pill
// trigger + project surface tokens, typo roles and focus ring, and
// lucide-react icons instead of the import aliases Panelo uses.

import * as React from "react"
import {
  Select as SelectPrimitive,
  SelectContent as SelectContentPrimitive,
  SelectGroup,
  SelectItem as SelectItemPrimitive,
  SelectItemIcon,
  SelectItemIndicator,
  SelectLabel as SelectLabelPrimitive,
  SelectSeparator as SelectSeparatorPrimitive,
  SelectTrigger as SelectTriggerPrimitive,
  SelectValue,
  SelectValueIcon,
} from "@ui-sdk/react/select"
import { Check, ChevronsUpDown } from "lucide-react"

import { cn } from "@/lib/utils"

type WithNodeChildren<T> = Omit<T, "children"> & { children?: React.ReactNode }

function SelectTrigger({ className, children, ...props }: WithNodeChildren<React.ComponentProps<typeof SelectTriggerPrimitive>>) {
  return (
    <SelectTriggerPrimitive
      className={cn(
        "flex h-9 w-full shrink-0 items-center justify-between gap-2 rounded-full border border-border-soft bg-surface-white px-3 typo-label-02-medium text-fg-loud outline-none transition-colors duration-150 ease-out data-placeholder:text-fg-soft focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11 pointer-coarse:text-base [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      {...props}
    >
      {children ?? <SelectValue />}
      <ChevronsUpDown aria-hidden className="size-3 opacity-50" />
    </SelectTriggerPrimitive>
  )
}

// `position="item-aligned"` maps to the primitive's `alignItemWithTrigger`.
function SelectContent({
  className,
  position,
  ...props
}: React.ComponentProps<typeof SelectContentPrimitive> & { position?: "item-aligned" | "popper" }) {
  return (
    <SelectContentPrimitive
      sideOffset={4}
      alignItemWithTrigger={position === "item-aligned"}
      className={cn(
        "z-50 max-h-[min(24rem,var(--available-height))] min-w-[max(8rem,var(--anchor-width))] origin-(--transform-origin) overflow-y-auto rounded-xl border border-border-soft bg-surface-white p-1 text-fg-loud shadow-lg outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-[opacity] motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100",
        className,
      )}
      {...props}
    />
  )
}

// The primitive's SelectLabel names the trigger; group headings use SelectGroupLabel inside a SelectGroup.
function SelectLabel({ className, ...props }: React.ComponentProps<typeof SelectLabelPrimitive>) {
  return <SelectLabelPrimitive className={cn("block typo-label-01-medium text-fg-soft", className)} {...props} />
}

function SelectItem({ className, children, ...props }: WithNodeChildren<React.ComponentProps<typeof SelectItemPrimitive>>) {
  return (
    <SelectItemPrimitive
      className={cn(
        "data-highlighted:bg-surface-soft data-highlighted:text-fg-loud relative flex w-full cursor-pointer select-none items-center gap-2 rounded-lg py-1.5 pl-2 pr-8 typo-label-02-regular text-fg-normal outline-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      {...props}
    >
      <SelectItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center">
        <Check className="size-3" strokeWidth={3} />
      </SelectItemIndicator>
      {children}
    </SelectItemPrimitive>
  )
}

function SelectSeparator({ className, ...props }: React.ComponentProps<typeof SelectSeparatorPrimitive>) {
  return <SelectSeparatorPrimitive className={cn("bg-border-soft pointer-events-none -mx-1 my-1 h-px", className)} {...props} />
}

const Select = SelectPrimitive

export { Select, SelectContent, SelectGroup, SelectItem, SelectItemIcon, SelectLabel, SelectSeparator, SelectTrigger, SelectValue, SelectValueIcon }
