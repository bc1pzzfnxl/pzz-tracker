"use client"

// Field parts from @ui-sdk/react/field, styled with this project's label,
// description and error roles. The primitive owns the id, htmlFor and
// aria-describedby wiring between the field and the control inside it.

import * as React from "react"
import {
  Field as FieldPrimitive,
  FieldControl as FieldControlPrimitive,
  FieldDescription as FieldDescriptionPrimitive,
  FieldError as FieldErrorPrimitive,
  FieldGroup as FieldGroupPrimitive,
  FieldLabel as FieldLabelPrimitive,
} from "@ui-sdk/react/field"

import { cn } from "@/lib/utils"

function Field({ className, ...props }: React.ComponentProps<typeof FieldPrimitive>) {
  return <FieldPrimitive className={cn("flex min-w-0 flex-col gap-1.5", className)} {...props} />
}

function FieldLabel({ className, ...props }: React.ComponentProps<typeof FieldLabelPrimitive>) {
  return (
    <FieldLabelPrimitive
      className={cn("block select-none typo-label-02-medium leading-snug text-fg-normal", className)}
      {...props}
    />
  )
}

function FieldDescription({ className, ...props }: React.ComponentProps<typeof FieldDescriptionPrimitive>) {
  return (
    <FieldDescriptionPrimitive
      className={cn("typo-body-02-regular leading-snug text-fg-soft", className)}
      {...props}
    />
  )
}

function FieldError({ className, ...props }: React.ComponentProps<typeof FieldErrorPrimitive>) {
  return (
    <FieldErrorPrimitive
      className={cn("flex items-start gap-1.5 typo-label-02-regular leading-snug text-danger-strong", className)}
      {...props}
    />
  )
}

function FieldControl({ className, ...props }: React.ComponentProps<typeof FieldControlPrimitive>) {
  return <FieldControlPrimitive className={cn("min-w-0", className)} {...props} />
}

function FieldGroup({ className, ...props }: React.ComponentProps<typeof FieldGroupPrimitive>) {
  return <FieldGroupPrimitive className={cn("grid gap-3", className)} {...props} />
}

export { Field, FieldControl, FieldDescription, FieldError, FieldGroup, FieldLabel }
