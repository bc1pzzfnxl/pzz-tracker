"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * The shared modal shell for Sources, the transaction drawer and the
 * consolidation simulator. The panel is a fixed-height column: the title, its
 * badge and Close stay pinned, only the body scrolls, so a long list can never
 * take the way out of the dialog with it. Enter is a short ease-out fade + scale
 * from 0.96 (modals keep a centre origin); a pointer-driven close — backdrop or
 * button — plays a faster 150ms exit, while Escape unmounts instantly because
 * keyboard actions must never wait on animation.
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
  const panelRef = React.useRef<HTMLDivElement>(null)
  const [closing, setClosing] = React.useState(false)
  const timer = React.useRef<number | undefined>(undefined)

  React.useEffect(() => {
    if (open) setClosing(false)
  }, [open])

  React.useEffect(() => () => window.clearTimeout(timer.current), [])

  const requestClose = React.useCallback(() => {
    setClosing(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(onClose, 150)
  }, [onClose])

  // Escape to close (instant), a light focus trap, and no scrolling behind.
  React.useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const focusTimer = window.setTimeout(() => {
      const target = initialFocus?.current ?? panelRef.current?.querySelector<HTMLElement>("button, input, select, a[href]")
      target?.focus()
    }, 0)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== "Tab" || !panelRef.current) return
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.body.style.overflow = previousOverflow
      window.clearTimeout(focusTimer)
      previousFocus?.focus()
    }
  }, [open, onClose, initialFocus])

  if (!open) return null

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-scrim p-3 pt-[8dvh] backdrop-blur-sm transition-opacity duration-200 ease-out starting:opacity-0 sm:p-4",
        closing && "pointer-events-none opacity-0 duration-150",
        "motion-reduce:transition-none",
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <div
        ref={panelRef}
        className={cn(
          "flex max-h-[84dvh] w-full flex-col overflow-hidden rounded-3xl bg-surface-white shadow-[0_12px_40px_rgb(0_0_0/0.16)]",
          "transition-[opacity,transform] duration-200 ease-out starting:scale-[0.96] starting:opacity-0",
          closing && "scale-[0.96] opacity-0 duration-150",
          "motion-reduce:transition-none",
          className,
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-soft px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
              <h2 id={labelledBy} className="typo-heading-01-semibold text-fg-loud">
                {title}
              </h2>
              {badge}
            </div>
            {description ? <p className="typo-label-01-regular text-fg-soft">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="typo-label-02-medium h-8 shrink-0 select-none rounded-full border border-border-soft px-3 text-fg-normal outline-none transition-[transform,color] duration-150 ease-out hover:text-fg-loud active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-focus"
          >
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </div>
  )
}
