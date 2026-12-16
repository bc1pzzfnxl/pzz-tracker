"use client"

import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

/**
 * The shared modal shell for Sources, the transaction drawer and the
 * consolidation simulator, built on Panelo's Dialog (UI SDK): focus trapping,
 * Escape/backdrop dismissal, scroll locking and focus restore are the
 * primitive's job. The panel is a fixed-height column: the title, its badge
 * and Close stay pinned, only the body scrolls, so a long list can never take
 * the way out of the dialog with it.
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  initialFocus,
  title,
  badge,
  description,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  labelledBy: string
  initialFocus?: React.RefObject<HTMLElement | null>
  /** The pinned heading; it carries the dialog's accessible name. */
  title: React.ReactNode
  /** Optional pill after the title (a count, a status). */
  badge?: React.ReactNode
  /** Optional line under the title; stays pinned with it. */
  description?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        initialFocus={initialFocus ? () => initialFocus.current ?? undefined : undefined}
        overlayClassName="bg-scrim backdrop-blur-sm"
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-3xl bg-surface-white p-0 text-fg-loud sm:max-w-xl",
          className,
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
              <DialogTitle id={labelledBy} className="typo-heading-01-semibold text-[20px] font-semibold text-fg-loud">
                {title}
              </DialogTitle>
              {badge}
            </div>
            {description ? (
              <DialogDescription className="typo-label-01-regular text-fg-soft">{description}</DialogDescription>
            ) : null}
          </div>
          <DialogClose
            aria-label={typeof title === "string" ? `Close ${title.toLowerCase()}` : "Close dialog"}
            className="typo-label-02-medium h-8 shrink-0 rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Close
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </DialogContent>
    </Dialog>
  )
}
