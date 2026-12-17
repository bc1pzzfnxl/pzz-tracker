// Copy the static boot skeleton in index.astro repeats from the live shell.
// The page renders these at build time; the React components render the same
// values, so a rename cannot leave the first paint showing stale wording.

export const BRAND_NAME = "pzz-tracker"

export const SHELL_LABELS = {
  sources: "Sources",
  wallet: "Wallet",
  benchmark: "Benchmark",
} as const

export const EMPTY_HERO_COPY = {
  label: "Portfolio value",
  value: "No source tracked yet",
  title: "Track your first source",
  description:
    "Paste a Bitcoin address or an extended pubkey (xpub, ypub or zpub). We check its addresses up to the last one that has activity. No keys, no login; everything stays in this browser.",
  action: "Add a source",
  chips: ["Allocation", "PnL", "Activity"],
  chipHint: "Fills once you track a source.",
} as const
