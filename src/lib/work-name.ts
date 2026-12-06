/**
 * Pure name helpers shared by the server (« Autres versions et suites ») and
 * client listings (search results) — no Prisma import, safe in a client bundle.
 */

/**
 * Compares two display names as the same name: case, accents, punctuation and
 * a trailing parenthetical (« Scrooge (Un Conte De Noël) ») don't count.
 * « Beetlejuice Beetlejuice » or « Conjuring 2 : Le Cas Enfield » do.
 */
export function workNameKey(title: string): string {
  return title
    .replace(/\s*\([^)]*\)\s*$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function releaseYear(date: Date | string | null | undefined): number | null {
  if (!date) return null
  const year = typeof date === "string" ? Number(date.slice(0, 4)) : date.getUTCFullYear()
  return Number.isInteger(year) && year >= 1870 && year <= 2100 ? year : null
}

export interface HomonymCardInput {
  type: string
  title: string
  releaseDate?: Date | string | null
}

/**
 * Two cards of the same list that read the same (« Le Grinch » 2000 and 2018,
 * both « dès 6 ans ») send a parent into both fiches to tell them apart. When
 * two or more items of the SAME type share a name (`workNameKey`: case,
 * accents, trailing parenthetical ignored), each dated one gets its release
 * year appended: « Le Grinch (2000) » / « Le Grinch (2018) ». Undated items,
 * lone titles and one name across types (a film and its game) are left as
 * they are; a title already ending with its year is not doubled.
 * Returns new objects for the renamed items only; order is kept.
 */
export function disambiguateHomonymCards<T extends HomonymCardInput>(items: T[]): T[] {
  const keyOf = (it: T): string | null => {
    const name = workNameKey(it.title)
    return name ? `${it.type}\u0000${name}` : null
  }
  const counts = new Map<string, number>()
  for (const it of items) {
    const key = keyOf(it)
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return items.map((it) => {
    const key = keyOf(it)
    if (!key || (counts.get(key) ?? 0) < 2) return it
    const year = releaseYear(it.releaseDate)
    if (year == null) return it
    const title = it.title.trim()
    if (title.endsWith(`(${year})`)) return it
    return { ...it, title: `${title} (${year})` }
  })
}
