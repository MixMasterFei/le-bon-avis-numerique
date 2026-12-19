import { describe, expect, it } from "vitest"
import { compactTitle, escapeLike, titleMatchTier, wordStartPattern } from "../search-normalize"

describe("compactTitle", () => {
  it("normalizes French ligatures like Postgres unaccent", () => {
    expect(compactTitle("Mon cœur")).toBe(compactTitle("Mon coeur"))
    expect(compactTitle("Æon Flux")).toBe(compactTitle("Aeon Flux"))
  })
  it("makes a query match a title typed without its leading article", () => {
    // The reported failure: searching "odyssée" for "L'Odyssée".
    expect(compactTitle("odyssée")).toBe("odyssee")
    expect(compactTitle("L'Odyssée")).toBe("odyssee")
    expect(compactTitle("odyssee")).toBe(compactTitle("L'Odyssée"))
  })

  it("strips punctuation entirely, not to a space", () => {
    // Collapsing to a space would leave "spider man", which "%spiderman%"
    // still misses. Verified live: "spiderman" matched 0 rows, "spider-man" 18.
    expect(compactTitle("Spider-Man")).toBe("spiderman")
    expect(compactTitle("spider man")).toBe("spiderman")
    expect(compactTitle("spiderman")).toBe("spiderman")
    expect(compactTitle("S.O.S. Fantômes")).toBe("sosfantomes")
    expect(compactTitle("WALL·E")).toBe("walle")
  })

  it("handles the French articles and their elided forms", () => {
    expect(compactTitle("Le Corniaud")).toBe("corniaud")
    expect(compactTitle("La Boum")).toBe("boum")
    expect(compactTitle("Les Goonies")).toBe("goonies")
    expect(compactTitle("Un Indien dans la ville")).toBe("indiendanslaville")
    expect(compactTitle("The Goonies")).toBe("goonies")
  })

  it("only strips an article at the START", () => {
    // "de l'espace" keeps its article — stripping mid-string would collide
    // unrelated titles.
    // The title starts with "2001", so its "L'" is mid-string and stays put.
    expect(compactTitle("2001 : L'Odyssée de l'espace")).toBe("2001lodysseedelespace")
    // Still CONTAINS the query, so it remains findable — just at the lowest
    // relevance tier, below the film actually called "L'Odyssée".
    expect(compactTitle("2001 : L'Odyssée de l'espace")).toContain("odyssee")
  })

  it("does not strip a word that merely begins with an article's letters", () => {
    expect(compactTitle("Lassie")).toBe("lassie")
    expect(compactTitle("Angel")).toBe("angel")
    expect(compactTitle("Une vie")).toBe("vie")
  })

  it("yields empty for input with nothing alphanumeric", () => {
    expect(compactTitle("!!!")).toBe("")
    expect(compactTitle("   ")).toBe("")
  })

  it("cannot smuggle LIKE wildcards (they are non-alphanumeric)", () => {
    expect(compactTitle("%_%")).toBe("")
    expect(compactTitle("a%b_c")).toBe("abc")
  })
})

describe("relevance tiers (as applied in SQL)", () => {
  // Mirrors the CASE in relevanceOrderSql so the intent is pinned in TS.
  const tier = (title: string, query: string): number => {
    const t = compactTitle(title)
    const q = compactTitle(query)
    if (t === q) return 0
    if (t.startsWith(q)) return 1
    return 2
  }

  it("ranks the exact work above longer titles containing it", () => {
    // The live bug: "L'Odyssée" (2026) came 6th of 6, behind 2001 and Narnia,
    // purely because it had 0 votes.
    expect(tier("L'Odyssée", "odyssée")).toBe(0)
    expect(tier("2001 : L'Odyssée de l'espace", "odyssée")).toBe(2)
    expect(tier("Le Monde de Narnia : L'Odyssée du passeur d'aurore", "odyssée")).toBe(2)
  })

  it("ranks a sequel as a prefix match, above an unrelated containing title", () => {
    expect(tier("Spider-Man", "spider man")).toBe(0)
    expect(tier("Spider-Man: Brand New Day", "spider man")).toBe(1)
    expect(tier("The Amazing Spider-Man", "spider man")).toBe(2)
    expect(tier("Les chroniques de Spiderwick", "spiderman")).toBe(2)
  })
})

describe("escapeLike", () => {
  it("neutralises LIKE wildcards for the fallback path", () => {
    expect(escapeLike("100%")).toBe("100\\%")
    expect(escapeLike("a_b")).toBe("a\\_b")
    expect(escapeLike("back\\slash")).toBe("back\\\\slash")
  })
})

describe("titleMatchTier (TS mirror of the SQL match + tiers)", () => {
  // The five titles « gta » returned on 6 Dec 2026: the compact form hid the
  // three letters across a word boundary (« Terrifyin|g Ta|les »).
  it.each([
    ["LEGO Star Wars : Histoires terrifiantes", "LEGO Star Wars Terrifying Tales"],
    ["L'Amour à vingt ans", "L'Amour à vingt ans"],
    ["Conjuring Tapes", "Conjuring Tapes"],
    ["Elden Ring: Tarnished Edition", null],
    ["Artdink Game Log: Tail of the Sun", null],
  ])("no longer returns « %s » for « gta »", (title, original) => {
    expect(titleMatchTier(title, original, "gta")).toBeNull()
  })

  it("still finds every case compacting was introduced for", () => {
    expect(titleMatchTier("Spider-Man", "Spider-Man", "spiderman")).toBe(0)
    expect(titleMatchTier("The Amazing Spider-Man", null, "spiderman")).toBe(2)
    expect(titleMatchTier("S.O.S. Fantômes", "Ghostbusters", "sos fantomes")).toBe(0)
    expect(titleMatchTier("WALL·E", null, "wall e")).toBe(0)
    expect(titleMatchTier("L'Odyssée", null, "odyssée")).toBe(0)
    expect(titleMatchTier("2001 : L'Odyssée de l'espace", null, "odyssee")).toBe(2)
    expect(titleMatchTier("Le Fabuleux Destin d'Amélie Poulain", null, "amelie poulain")).toBe(2)
    expect(titleMatchTier("La Pat' Patrouille", "PAW Patrol", "pat patrouille")).toBe(0)
    expect(titleMatchTier("La Pat’ Patrouille : Le film mission Dino", null, "pat patrouille")).toBe(1)
  })

  it("ranks exact, then prefix, then word start, then inside a word", () => {
    expect(titleMatchTier("Grand Theft Auto V", null, "grand theft auto v")).toBe(0)
    expect(titleMatchTier("Grand Theft Auto: Vice City", null, "grand theft auto v")).toBe(1)
    expect(titleMatchTier("Commandos: Beyond the Call of Duty", null, "call of duty")).toBe(2)
    // Five letters or more may still match inside a word, at the bottom.
    expect(titleMatchTier("Les chroniques de Spiderwick", null, "derwick")).toBe(3)
  })

  it("keeps short queries to word starts (the « cod » / « gta » noise)", () => {
    expect(titleMatchTier("CODA", null, "cod")).toBe(1)
    expect(titleMatchTier("Code Lyoko", null, "cod")).toBe(1)
    expect(titleMatchTier("Toy Story", null, "ysto")).toBeNull()
    expect(titleMatchTier("Pokémon", null, "kemo")).toBeNull()
  })

  it("finds a film by its Québec title (media_regional_ratings, migration 017)", () => {
    // Real rows: Inception is « Origine » in Québec, Vice-versa « Sens dessus dessous ».
    expect(titleMatchTier("Inception", "Inception", "origine")).toBeNull()
    expect(titleMatchTier("Inception", "Inception", "origine", "Origine")).toBe(0)
    expect(titleMatchTier("Vice-versa", "Inside Out", "sens dessus dessous", "Sens dessus dessous")).toBe(0)
    expect(titleMatchTier("Vice-versa 2", "Inside Out 2", "sens dessus dessous", "Sens dessus dessous 2")).toBe(1)
    expect(titleMatchTier("Pulp Fiction", "Pulp Fiction", "pulpeuse", "Fiction pulpeuse")).toBe(2)
  })
})

describe("wordStartPattern", () => {
  it("lets punctuation sit between the letters, from a word start only", () => {
    const re = new RegExp(wordStartPattern("spiderman"))
    expect(re.test("the amazing spider-man")).toBe(true)
    expect(re.test("spider man")).toBe(true)
    expect(re.test("xspiderman")).toBe(false)
    expect(wordStartPattern("gta")).toBe("(^|[^a-z0-9])g[^a-z0-9]*t[^a-z0-9]*a")
  })
})
