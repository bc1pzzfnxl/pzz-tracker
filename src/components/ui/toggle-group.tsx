"use client"

// Vendored from Panelo UI (components/panelo/ui/toggle-group.tsx), MIT, on the
// @ui-sdk/react ToggleGroup primitive. Adaptations: cn from @/lib/utils, the
// stock pill segmented skin replaced by the project's Toggle skin, and the
// single-select API kept as one string (empty string when nothing is pressed).

import * as React from "react"
import { ToggleGroup as ToggleGroupPrimitive } from "@ui-sdk/react/toggle"
import type { VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Toggle, toggleVariants } from "./toggle"

const ToggleGroupContext = React.createContext<VariantProps<typeof toggleVariants>>({
  variant: "default",
  size: "default",
})

type ToggleGroupProps = Omit<
  React.ComponentProps<typeof ToggleGroupPrimitive>,
  "value" | "defaultValue" | "onValueChange" | "children"
> &
  VariantProps<typeof toggleVariants> & {
    type?: "single" | "multiple"
    value?: string | string[]
    defaultValue?: string | string[]
    onValueChange?: (value: string | string[], details?: unknown) => void
    children?: React.ReactNode
  }

const list = (v: string | string[] | undefined) => (v === undefined ? undefined : Array.isArray(v) ? v : v ? [v] : [])

// `type="single"` takes and reports one string; the primitive always uses an array of pressed toggles.
function ToggleGroup({
  className,
  variant,
  size,
  children,
  type = "single",
  value,
  defaultValue,
  onValueChange,
  ...props
}: ToggleGroupProps) {
  return (
    <ToggleGroupPrimitive
      multiple={type === "multiple"}
      value={list(value)}
      defaultValue={list(defaultValue)}
      onValueChange={
        onValueChange &&
        ((next: string[], details: Parameters<NonNullable<ToggleGroupProps["onValueChange"]>>[1]) =>
          onValueChange(type === "multiple" ? next : (next[0] ?? ""), details))
      }
      className={cn("flex w-fit min-w-0 flex-wrap items-center gap-2", className)}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size }}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof Toggle> & VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)
  return (
    <Toggle
      variant={context.variant ?? variant}
      size={context.size ?? size}
      className={className}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem, toggleVariants }
