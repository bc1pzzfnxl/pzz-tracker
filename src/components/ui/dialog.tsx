"use client"

// Vendored from Panelo UI (components/panelo/ui/dialog.tsx), MIT.
// Adaptations: cn from @/lib/utils, the slot helper inlined from
// components/panelo/lib/slot, and surface tokens mapped to this project's
// (bg-surface-white / text-fg-loud / bg-scrim) instead of stock shadcn ones.

import * as React from "react"
import {
  Dialog as DialogPrimitive,
  DialogBackdrop,
  DialogClose as DialogClosePrimitive,
  DialogContent as DialogContentPrimitive,
  DialogDescription as DialogDescriptionPrimitive,
  DialogTitle as DialogTitlePrimitive,
  DialogTrigger as DialogTriggerPrimitive,
} from "@ui-sdk/react/dialog"

import { cn } from "@/lib/utils"

// `asChild` on top of the primitive's `render`: the child becomes the rendered element and keeps
// its own content, so existing `<Trigger asChild><Link /></Trigger>` call sites work unchanged.
function slot<C>(asChild: boolean | undefined, children: C): { children: C } | { render: React.ReactElement<Record<string, any>>; children: React.ReactNode } {
  if (!asChild || !React.isValidElement<{ children?: React.ReactNode }>(children)) return { children }
  return { render: children as React.ReactElement<Record<string, any>>, children: children.props.children }
}

// An agent's approval prompt (`data-agent-approval`) stays usable over a modal, so a person can approve
// the step that's waiting on this dialog without the press closing it.
function Dialog({ persistentElements = ["[data-agent-approval]"], ...props }: React.ComponentProps<typeof DialogPrimitive>) {
  return <DialogPrimitive persistentElements={persistentElements} {...props} />
}

// These dialogs need no portal; kept so existing call sites still compile.
function DialogPortal({ children }: { children?: React.ReactNode }) {
  return <>{children}</>
}

function DialogTrigger({ asChild, children, ...props }: React.ComponentProps<typeof DialogTriggerPrimitive> & { asChild?: boolean }) {
  return <DialogTriggerPrimitive {...props} {...slot(asChild, children)} />
}

function DialogClose({ asChild, children, ...props }: React.ComponentProps<typeof DialogClosePrimitive> & { asChild?: boolean }) {
  return <DialogClosePrimitive {...props} {...slot(asChild, children)} />
}

// `data-closed:opacity-0` on the backdrop and the content: UI SDK drops `data-ending-style` two frames after a part's
// own exit ends, but keeps the popup shown until the slower part (backdrop or content) finishes. Without the closed
// floor, the faster part fades back in for those frames and the dialog closes, reopens and closes.
function DialogOverlay({ className, ...props }: React.ComponentProps<typeof DialogBackdrop>) {
  return (
    <DialogBackdrop
      className={cn(
        "fixed inset-0 z-50 bg-scrim supports-backdrop-filter:backdrop-blur-xs transition-opacity duration-200 data-closed:opacity-0 data-ending-style:opacity-0 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    />
  )
}

// `overlayClassName` styles the backdrop, as on SheetContent (e.g. a plain dim instead of the blur).
// Reduced motion keeps the 200 ms opacity fade (matching the overlay) but drops the 0.95 scale movement.
function DialogContent({
  className,
  overlayClassName,
  children,
  ...props
}: React.ComponentProps<typeof DialogContentPrimitive> & { overlayClassName?: string }) {
  return (
    <>
      <DialogOverlay className={overlayClassName} />
      <DialogContentPrimitive
        className={cn(
          "bg-surface-white text-fg-loud fixed inset-0 z-50 m-auto grid h-fit max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] gap-4 overflow-y-auto rounded-xl p-6 shadow-[0_12px_40px_rgb(0_0_0/0.16)] outline-none transition-[opacity,scale] duration-200 data-closed:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-[opacity] motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 sm:max-w-lg",
          className,
        )}
        {...props}
      >
        {children}
      </DialogContentPrimitive>
    </>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-2 text-center sm:text-left", className)} {...props} />
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-footer" className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogTitlePrimitive>) {
  return <DialogTitlePrimitive className={cn("text-lg font-medium leading-none", className)} {...props} />
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogDescriptionPrimitive>) {
  return <DialogDescriptionPrimitive className={cn("text-fg-soft text-sm", className)} {...props} />
}

export { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger }
