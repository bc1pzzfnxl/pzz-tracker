"use client"

// Date picker parts on the @ui-sdk/react date-picker primitive (the same kit
// the rest of the app uses). Styling follows the app's pill fields, surfaces
// and focus rings; the calendar uses the accent ramp for the selected range.

import * as React from "react"
import {
  CalendarDay as CalendarDayPrimitive,
  CalendarGrid as CalendarGridPrimitive,
  CalendarHeading as CalendarHeadingPrimitive,
  CalendarMonthSelect as CalendarMonthSelectPrimitive,
  CalendarNext as CalendarNextPrimitive,
  CalendarPrevious as CalendarPreviousPrimitive,
  CalendarWeekday as CalendarWeekdayPrimitive,
  CalendarWeekdays as CalendarWeekdaysPrimitive,
  CalendarWeeks as CalendarWeeksPrimitive,
  CalendarYearSelect as CalendarYearSelectPrimitive,
  DatePickerContent as DatePickerContentPrimitive,
  DatePickerPreset as DatePickerPresetPrimitive,
  DatePickerTrigger as DatePickerTriggerPrimitive,
} from "@ui-sdk/react/date-picker"

import { cn } from "@/lib/utils"

function DatePickerTrigger({ className, ...props }: React.ComponentProps<typeof DatePickerTriggerPrimitive>) {
  return (
    <DatePickerTriggerPrimitive
      className={cn(
        "group inline-flex h-9 w-full min-w-0 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-full border border-border-soft bg-surface-white px-3 typo-label-02-medium text-fg-loud outline-none transition-colors duration-150 ease-out hover:border-border-sub focus-visible:ring-2 focus-visible:ring-focus data-open:border-accent-border data-open:ring-2 data-open:ring-accent-border pointer-coarse:h-11 pointer-coarse:text-base [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  )
}

function DatePickerContent({ className, ...props }: React.ComponentProps<typeof DatePickerContentPrimitive>) {
  return (
    <DatePickerContentPrimitive
      className={cn(
        "z-50 w-[18rem] max-w-[calc(100vw-1.5rem)] max-h-[var(--available-height)] origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-2xl border border-border-soft bg-surface-white p-3 text-fg-loud shadow-lg outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-[opacity] motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100",
        className,
      )}
      {...props}
    />
  )
}

function CalendarPrevious({ className, children, ...props }: React.ComponentProps<typeof CalendarPreviousPrimitive>) {
  return (
    <CalendarPreviousPrimitive
      className={cn(
        "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-soft bg-surface-white text-fg-normal outline-none transition-colors duration-150 ease-out hover:bg-surface-soft hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-40 pointer-coarse:size-11",
        className,
      )}
      {...props}
    >
      {children ?? (
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </CalendarPreviousPrimitive>
  )
}

function CalendarNext({ className, children, ...props }: React.ComponentProps<typeof CalendarNextPrimitive>) {
  return (
    <CalendarNextPrimitive
      className={cn(
        "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-soft bg-surface-white text-fg-normal outline-none transition-colors duration-150 ease-out hover:bg-surface-soft hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-40 pointer-coarse:size-11",
        className,
      )}
      {...props}
    >
      {children ?? (
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m6 3 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </CalendarNextPrimitive>
  )
}

function CalendarHeading({ className, ...props }: React.ComponentProps<typeof CalendarHeadingPrimitive>) {
  return (
    <CalendarHeadingPrimitive
      className={cn("typo-label-02-semibold text-fg-loud", className)}
      {...props}
    />
  )
}

function calendarSelect(className?: string) {
  return cn(
    "h-7 min-w-0 cursor-pointer rounded-full border border-border-soft bg-surface-white px-2 typo-label-02-medium text-fg-loud outline-none transition-colors duration-150 ease-out hover:border-border-sub focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default disabled:opacity-50 pointer-coarse:h-9",
    className,
  )
}

function CalendarMonthSelect({ className, ...props }: React.ComponentProps<typeof CalendarMonthSelectPrimitive>) {
  return (
    <CalendarMonthSelectPrimitive
      className={calendarSelect(typeof className === "string" ? className : undefined)}
      {...props}
    />
  )
}

function CalendarYearSelect({ className, ...props }: React.ComponentProps<typeof CalendarYearSelectPrimitive>) {
  return (
    <CalendarYearSelectPrimitive
      className={calendarSelect(typeof className === "string" ? className : undefined)}
      {...props}
    />
  )
}

function CalendarGrid({ className, ...props }: React.ComponentProps<typeof CalendarGridPrimitive>) {
  return <CalendarGridPrimitive className={cn("mt-2 w-full table-fixed border-collapse", className)} {...props} />
}

function CalendarWeekdays({ className, ...props }: React.ComponentProps<typeof CalendarWeekdaysPrimitive>) {
  return <CalendarWeekdaysPrimitive className={cn("select-none", className)} {...props} />
}

function CalendarWeekday({ className, ...props }: React.ComponentProps<typeof CalendarWeekdayPrimitive>) {
  return (
    <CalendarWeekdayPrimitive
      className={cn(
        "h-8 p-0 text-center typo-label-01-regular text-fg-soft [&_abbr]:no-underline",
        className,
      )}
      {...props}
    />
  )
}

function CalendarWeeks({ className, ...props }: React.ComponentProps<typeof CalendarWeeksPrimitive>) {
  return <CalendarWeeksPrimitive className={className} {...props} />
}

function CalendarDay({ className, ...props }: React.ComponentProps<typeof CalendarDayPrimitive>) {
  return (
    <CalendarDayPrimitive
      className={cn(
        "relative h-9 w-full cursor-pointer select-none p-0 text-center align-middle typo-label-02-regular tabular-nums outline-none transition-colors duration-150 ease-out",
        "hover:bg-surface-soft data-outside:text-fg-soft data-disabled:cursor-default data-disabled:opacity-40",
        "data-unavailable:cursor-not-allowed data-unavailable:text-fg-soft data-unavailable:line-through",
        "data-today:font-semibold",
        "data-range-middle:rounded-none data-range-middle:bg-accent-tint data-range-middle:text-accent-strong data-range-middle:hover:bg-accent-tint",
        "data-selected:bg-accent data-selected:text-accent-on data-range-start:bg-accent data-range-start:text-accent-on data-range-end:bg-accent data-range-end:text-accent-on",
        "data-range-start:rounded-full data-range-end:rounded-full",
        "focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  )
}

function DatePickerPreset({ className, ...props }: React.ComponentProps<typeof DatePickerPresetPrimitive>) {
  return (
    <DatePickerPresetPrimitive
      className={cn(
        "h-7 cursor-pointer rounded-full border border-border-soft bg-surface-white px-2.5 typo-label-01-medium text-fg-normal outline-none transition-colors duration-150 ease-out hover:bg-surface-soft hover:text-fg-loud focus-visible:ring-2 focus-visible:ring-focus data-selected:border-accent-border data-selected:bg-accent-tint data-selected:text-accent-strong disabled:pointer-events-none disabled:opacity-40 pointer-coarse:h-9",
        className,
      )}
      {...props}
    />
  )
}

export { DatePicker, type DatePickerValue } from "@ui-sdk/react/date-picker"

export {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
  DatePickerContent,
  DatePickerPreset,
  DatePickerTrigger,
}
