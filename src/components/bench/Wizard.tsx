"use client"

import * as React from "react"
import { STEPS, stepDirection, type BenchStep } from "@/lib/bench/steps"

/**
 * The step panel's motion. One curve for everything, and two durations: the
 * outgoing card leaves fast, the incoming one arrives slower. They never show
 * together — the swap happens while the card is invisible, which is what keeps
 * one React tree and therefore one set of DOM ids inside the panel.
 */
const EASE = "cubic-bezier(0.2, 0, 0, 1)"
const OUT_MS = 110
const IN_MS = 210
const HEIGHT_MS = 200
/** Far enough to read the direction, short enough not to look like a carousel. */
const TRAVEL = 28

function prefersReduced(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

/**
 * The four steps as a stepper. Buttons rather than a tablist: these are stops on
 * a path, not panels of one view, and every stop stays reachable — an invalid
 * parameter must never lock someone out of the step that fixes it.
 */
export function Stepper({ step, onStep }: { step: BenchStep; onStep: (step: BenchStep) => void }) {
  return (
    <nav aria-label="Benchmark setup" className="mb-3">
      <ol className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {STEPS.map((entry, index) => {
          const current = entry.id === step
          return (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onStep(entry.id)}
                aria-current={current ? "step" : undefined}
                className={`typo-label-02-medium pointer-coarse:h-11 flex h-9 items-center gap-2 rounded-full px-3 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-focus ${
                  current
                    ? "bg-surface-loud text-fg-white"
                    : "bg-surface-white text-fg-normal pointer-fine:hover:text-fg-loud"
                }`}
              >
                <span aria-hidden className="typo-label-01-semibold tabular-nums">
                  {index + 1}
                </span>
                {/* Only the current step names itself on a phone; four labels
                    would not fit, and the number still carries the order. */}
                <span className={current ? "" : "sr-only sm:not-sr-only"}>{entry.label}</span>
                <span className="sr-only">{`, step ${index + 1} of ${STEPS.length}`}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * One step's card. The heading is the focus target after a step change, so a
 * screen reader and a keyboard user both land at the top of the new content
 * instead of being told about it by the animation alone.
 */
export function StepCard({
  title,
  description,
  action,
  bordered = true,
  headingRef,
  children,
}: {
  title: string
  description?: string
  /** A single secondary control for the step, e.g. its reset link. */
  action?: React.ReactNode
  /** `false` for a step made of several cards of its own, such as Results. */
  bordered?: boolean
  headingRef?: React.Ref<HTMLHeadingElement>
  children: React.ReactNode
}) {
  const head = (
    <header className="mb-6 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="typo-heading-01-semibold rounded-sm leading-tight text-fg-loud outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {title}
        </h2>
        {description ? (
          <p className="typo-description-02-medium mt-2 max-w-2xl leading-relaxed text-fg-soft">{description}</p>
        ) : null}
      </div>
      {action}
    </header>
  )

  return bordered ? (
    <section className="rounded-3xl bg-surface-white p-6 sm:p-8">
      {head}
      {children}
    </section>
  ) : (
    <section>
      {head}
      {children}
    </section>
  )
}

/**
 * The wizard's state: `step` is where the stepper points (it answers the click
 * immediately), `shown` is what is actually painted. They differ for the 110 ms
 * of the exit, and that gap is the whole trick — the content swaps while the
 * card is at opacity 0, so nothing remounts twice and no id is duplicated.
 */
export function useStepFlow() {
  const [step, setStep] = React.useState<BenchStep>("strategy")
  const [shown, setShown] = React.useState<BenchStep>("strategy")
  const cardRef = React.useRef<HTMLDivElement | null>(null)
  const wrapRef = React.useRef<HTMLDivElement | null>(null)
  const headingRef = React.useRef<HTMLHeadingElement | null>(null)

  const stepRef = React.useRef<BenchStep>("strategy")
  const shownRef = React.useRef<BenchStep>("strategy")
  const dirRef = React.useRef<1 | -1>(1)
  /** Wrapper height before the swap, captured while the old card is still up. */
  const fromHeightRef = React.useRef<number | null>(null)
  const runRef = React.useRef(0)
  const firstRender = React.useRef(true)

  const stop = React.useCallback(() => {
    cardRef.current?.getAnimations().forEach((a) => a.cancel())
  }, [])

  const go = React.useCallback(
    (next: BenchStep) => {
      if (next === stepRef.current) return
      stepRef.current = next
      setStep(next)

      const token = ++runRef.current
      const card = cardRef.current

      // Clicking the panel that is still painted cancels the exit instead of
      // replaying it — the answer to an interrupted sequence.
      if (next === shownRef.current) {
        stop()
        fromHeightRef.current = null
        return
      }

      if (!card || prefersReduced()) {
        fromHeightRef.current = null
        shownRef.current = next
        setShown(next)
        return
      }

      // Start from where the card actually is, so a re-trigger mid-flight does
      // not snap to full opacity first.
      const computed = getComputedStyle(card)
      const from = {
        opacity: computed.opacity,
        transform: computed.transform === "none" ? "translateX(0px)" : computed.transform,
      }
      stop()
      dirRef.current = stepDirection(shownRef.current, next)

      const exit = card.animate(
        [from, { opacity: 0, transform: `translateX(${-TRAVEL * dirRef.current}px)` }],
        { duration: OUT_MS, easing: EASE, fill: "forwards" },
      )
      exit.finished
        .then(() => {
          if (runRef.current !== token) return
          fromHeightRef.current = wrapRef.current?.getBoundingClientRect().height ?? null
          shownRef.current = next
          setShown(next)
        })
        .catch(() => {
          // Cancelled: a newer step owns the panel.
        })
    },
    [stop],
  )

  // Runs after the content swap: grow the wrapper to the new card's height while
  // the card slides in, then hand focus to the new heading.
  React.useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      fromHeightRef.current = null
      return
    }
    const card = cardRef.current
    const wrap = wrapRef.current
    if (!card) return

    card.getAnimations().forEach((a) => a.cancel())
    const to = wrap ? wrap.getBoundingClientRect().height : 0
    const from = fromHeightRef.current
    fromHeightRef.current = null
    const reduced = prefersReduced()

    if (wrap && from != null && Math.abs(from - to) > 1 && !reduced) {
      wrap.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: HEIGHT_MS,
        easing: EASE,
      })
    }
    // Reduced motion collapses the choreography: no travel, no height growth,
    // just a short fade so the panel does not blink.
    card.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: `translateX(${TRAVEL * dirRef.current}px)` },
            { opacity: 1, transform: "translateX(0px)" },
          ],
      { duration: reduced ? 120 : IN_MS, easing: EASE },
    )

    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ block: "nearest" })
  }, [shown])

  return { step, shown, go, wrapRef, cardRef, headingRef }
}
