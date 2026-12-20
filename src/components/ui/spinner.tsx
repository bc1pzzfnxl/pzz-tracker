import * as React from "react"
import { LoaderCircle } from "lucide-react"

import { cn } from "@/lib/utils"

// Vendored from shadcn/ui (new-york-v4 spinner), MIT.
// Adaptations: cn from @/lib/utils, LoaderCircle from lucide-react and the
// reduced-motion stop this project keeps on every spin.

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <LoaderCircle
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin motion-reduce:animate-none", className)}
      {...props}
    />
  )
}

export { Spinner }
