/**
 * Nicknames families type for a well-known title, rewritten to the catalogue's
 * own title BEFORE the title search runs.
 *
 * Why: the title search matches the name of the work. Nobody types « Grand
 * Theft Auto » — they type « gta », which is in no title at all, so the search
 * used to return whatever happened to hide those three letters across a word
 * boundary (« Terrifyin|g Ta|les », « vin|gt a|ns »). An alias resolves to a
 * SEARCH STRING, never to an id: the catalogue stays the source of truth, a
 * new GTA is found the day it is imported, and a title we don't have still
 * returns nothing.
 *
 * Rules for this table (keep it short and obvious):
 * - only nicknames that point to ONE franchise for a French family (« lol » is
 *   NOT here: League of Legends, LOL Surprise, the film « LOL »…);
 * - a key matches the whole query or its first words (« gta san andreas »,
 *   « cod black ops »), and the rest of the query is kept;
 * - when the nickname is also a real title prefix worth keeping (« cod » →
 *   « Code Lyoko »), list the raw form too, after the expansion;
 * - targets were checked against the live catalogue (6 Dec 2026).
 */

export interface SearchAlias {
  /** Normalized keys (see `aliasKeyForm`): lower case, no accents, single spaces. */
  keys: readonly string[]
  /** Search strings to run, in order; results are concatenated, de-duplicated. */
  queries: readonly string[]
}

export const SEARCH_ALIASES: readonly SearchAlias[] = [
  // Grand Theft Auto — the catalogue holds the roman numerals (« Grand Theft Auto VI »).
  { keys: ["gta 4"], queries: ["grand theft auto iv"] },
  { keys: ["gta 5"], queries: ["grand theft auto v"] },
  { keys: ["gta 6"], queries: ["grand theft auto vi"] },
  { keys: ["gta"], queries: ["grand theft auto"] },
  { keys: ["cod"], queries: ["call of duty", "cod"] },
  // FIFA became « EA Sports FC » in 2023; the old « FIFA 18…23 » fiches stay findable.
  { keys: ["fifa"], queries: ["ea sports fc", "fifa"] },
  { keys: ["ea fc", "eafc"], queries: ["ea sports fc"] },
  // « Pat' Patrouille » already matches with or without the apostrophe, and
  // « paw patrol » through the original title; these are the usual misspellings.
  {
    keys: ["pat patrouile", "pat patrouil", "pat patroulle", "pat patrol", "patpatrouille", "paw patrouille"],
    queries: ["pat patrouille"],
  },
  { keys: ["lotr", "sda"], queries: ["seigneur des anneaux"] },
  { keys: ["rdr 2"], queries: ["red dead redemption 2"] },
  { keys: ["rdr"], queries: ["red dead redemption"] },
  { keys: ["botw"], queries: ["breath of the wild"] },
  { keys: ["totk"], queries: ["tears of the kingdom"] },
  { keys: ["mk 8"], queries: ["mario kart 8"] },
]

/**
 * Accent-, case- and punctuation-insensitive form of a search text: every run
 * of non-alphanumerics becomes one space (« La Pat' Patrouille » →
 * « la pat patrouille », « Pokémon » → « pokemon »). Mirrors what Postgres
 * `unaccent(lower(…))` does to letters.
 */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/** Key form: `normalizeSearchText` + a space between letters and digits, so « gta5 » = « gta 5 ». */
export function aliasKeyForm(input: string): string {
  return normalizeSearchText(input).replace(/([a-z])(\d)/g, "$1 $2")
}

const KEY_INDEX: ReadonlyArray<{ key: string; alias: SearchAlias }> = SEARCH_ALIASES
  .flatMap((alias) => alias.keys.map((key) => ({ key, alias })))
  // Longest key first: « gta 5 » must win over « gta ».
  .sort((a, b) => b.key.length - a.key.length)

/**
 * The search strings to run for a query. No alias → `[query]` untouched (the
 * title search does its own normalisation). An alias → its expansions, each
 * followed by the rest of the query (« gta san andreas » →
 * « grand theft auto san andreas »).
 */
export function resolveSearchAliases(query: string): string[] {
  const form = aliasKeyForm(query)
  for (const { key, alias } of KEY_INDEX) {
    if (form === key) return [...alias.queries]
    if (form.startsWith(key + " ")) {
      const rest = form.slice(key.length + 1)
      return alias.queries.map((q) => `${q} ${rest}`)
    }
  }
  return [query]
}
