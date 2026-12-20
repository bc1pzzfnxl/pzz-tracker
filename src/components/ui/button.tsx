"use client"

// Vendored from Panelo UI (components/panelo/ui/button.tsx), MIT, on the
// @ui-sdk/react Button primitive. Adaptations: cn from @/lib/utils, the slot
// helper inlined, pill radii, this project's typo roles and semantic tokens,
// and the coarse-pointer 44 px touch target.

import * as React from "react"
import { Button as ButtonPrimitive, type ButtonActionDetails } from "@ui-sdk/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent outline-none transition-[transform,background-color,border-color,color,opacity] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 data-pending:cursor-progress motion-reduce:transition-[background-color,border-color,color,opacity] motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-accent text-accent-on hover:bg-accent-strong active:scale-[0.97]",
        outline:
          "border-border-soft bg-surface-white text-fg-normal hover:border-border-normal hover:text-fg-loud active:scale-[0.97]",
        secondary: "bg-surface-soft text-fg-normal hover:bg-surface-subdued hover:text-fg-loud active:scale-[0.97]",
        ghost: "text-fg-normal hover:bg-surface-soft hover:text-fg-loud active:scale-[0.97]",
        destructive: "bg-danger text-danger-on hover:bg-danger-strong active:scale-[0.97]",
        contrast: "bg-fg-loud text-fg-white hover:opacity-85 active:scale-[0.97]",
        link: "rounded-sm px-0 text-accent-strong underline underline-offset-4 hover:text-accent",
        // Escape hatch for bespoke pressed/selected skins (profile cards, heatmap cells):
        // base geometry and focus ring only, no colour or hover opinions.
        none: "",
      },
      size: {
        default: "h-9 px-4 typo-label-02-medium pointer-coarse:h-11",
        sm: "h-8 px-3 typo-label-02-medium pointer-coarse:h-11",
        xs: "h-7 px-2.5 typo-label-01-medium pointer-coarse:h-11",
        lg: "h-11 px-6 typo-label-02-semibold",
        icon: "size-9 pointer-coarse:size-11",
        "icon-sm": "size-8 pointer-coarse:size-11",
        inline: "h-auto px-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

function slot(asChild: boolean | undefined, children: unknown) {
  if (!asChild || !React.isValidElement<{ children?: React.ReactNode }>(children)) {
    return { children: children as React.ReactNode }
  }
  return { render: children, children: children.props.children }
}

// `onClick` keeps the plain HTMLButtonElement event so existing handlers type-check; the primitive adds `details` (who pressed it).
type ButtonProps = Omit<React.ComponentProps<typeof ButtonPrimitive>, "onClick"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    onClick?: (event: React.MouseEvent<HTMLButtonElement>, details?: ButtonActionDetails) => unknown
  }

function Button({ className, variant, size, asChild = false, children, onClick, ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size }), className)}
      onClick={onClick as React.ComponentProps<typeof ButtonPrimitive>["onClick"]}
      {...props}
      {...slot(asChild, children)}
    />
  )
}

export { Button, buttonVariants, type ButtonProps }
