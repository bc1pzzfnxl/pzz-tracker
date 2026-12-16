// The UI is English-only for now (<html lang="en">): one locale constant keeps
// dates, numbers, plurals and lists consistent and leaves one seam for translation.

export const APP_LOCALE = "en-US"

const pluralRules = new Intl.PluralRules(APP_LOCALE)
const listFormatter = new Intl.ListFormat(APP_LOCALE, { style: "long", type: "conjunction" })
const countFormatter = new Intl.NumberFormat(APP_LOCALE)

/** Plural form for a count: `1 coin`, `2 coins`. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return pluralRules.select(count) === "one" ? one : many
}

/** Natural list for screen-reader summaries: `A, B, and C`. */
export function formatList(items: string[]): string {
  return listFormatter.format(items)
}

/** Grouped count in the app locale. */
export function formatCount(value: number): string {
  return countFormatter.format(value)
}
