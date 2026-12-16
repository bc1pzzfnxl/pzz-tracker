"use client"

import * as React from "react"
import { Skeleton } from "skullet/react"

import { cn } from "@/lib/utils"

/** Spread onto an element that skullet should draw as one solid block. */
export const SKULLET_BLOCK = { "skullet-block": "" } as const

const SampleMode = React.createContext(false)

/** True while a component is being rendered only to measure its loading skeleton. */
export function useSampleMode(): boolean {
  return React.useContext(SampleMode)
}

type LoadingProps = {
  loading: boolean
  /** Markup shaped like the loaded content; skullet measures it into the skeleton. */
  sample: React.ReactElement
  /** Read to screen readers while loading, in place of the skeleton. */
  label: string
  /** Pass the grid cell's height through skullet's wrapper and panes. */
  fill?: boolean
  className?: string
  children: React.ReactNode
}

/**
 * One measured loading state around real content. While `loading` is true,
 * skullet renders `sample` invisibly, measures it and draws the skeleton in its
 * exact space; when the content arrives it reveals over the same box, so
 * nothing moves. Charts read `useSampleMode` to mark their plot as one block,
 * since an SVG cannot be measured leaf by leaf. Skullet keys remembered shapes
 * by position when no `id` is given, and AppShell clears the stored shapes on
 * entry and pagehide, so nothing persists across visits.
 */
export function Loading({ loading, sample, label, fill, className, children }: LoadingProps) {
  return (
    <Skeleton
      data={loading ? null : <>{children}</>}
      sample={<SampleMode.Provider value>{sample}</SampleMode.Provider>}
      label={label}
      className={cn(fill && "skeleton-fill", className)}
    >
      {(content) => content}
    </Skeleton>
  )
}
