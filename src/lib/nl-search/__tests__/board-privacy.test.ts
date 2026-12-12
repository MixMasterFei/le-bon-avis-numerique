import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import type { NlPlan, NlPlanBlock } from "../blocks"
import {
  boardHeaderFor,
  NEUTRAL_BOARD_HEADING,
  personalTokens,
  redactPlanForRecipient,
} from "../board-privacy"

// A synthetic household: no real family data anywhere in this file.
const QUERY = "Un film pour Lucas, 8 ans, qui fait des cauchemars"

function block(partial: Partial<NlPlanBlock>): NlPlanBlock {
  return {
    block: "mediaGrid",
    eyebrow: null,
    title: null,
    em: null,
    lead: null,
    mediaType: null,
    themes: [],
    variant: "grid",
    ...partial,
  }
}

describe("personalTokens", () => {
  it("picks the child's name out of the question", () => {
    expect(personalTokens(QUERY)).toEqual(["lucas"])
  })

  it("catches a name at the start of the question", () => {
    expect(personalTokens("Lucas adore les dinosaures")).toEqual(["lucas"])
  })

  it("ignores sentence openers anywhere, brands, holidays and the named work", () => {
    expect(personalTokens("Un film de Noël sur Netflix. Pour ce soir")).toEqual([])
    expect(personalTokens("Harry Potter, c'est pour quel âge ?", "Harry Potter")).toEqual([])
    expect(personalTokens("Est-ce que Bluey convient ?", "Bluey")).toEqual([])
  })

  it("compares without case or accents", () => {
    expect(personalTokens("Une série pour Zoé")).toEqual(["zoe"])
  })
})

describe("redactPlanForRecipient", () => {
  const plan: NlPlan = [
    block({ block: "heroMatch", eyebrow: "Pour Lucas", title: "Le film de Lucas ce soir", em: "Lucas" }),
    block({ title: "Pour ce soir en famille", em: "en famille", lead: "Des histoires douces, choisies pour Lucas." }),
    block({ block: "displayTitle", title: "Sans grosses frayeurs" }),
  ]

  it("drops every heading that repeats the child's name, and only those", () => {
    const redacted = redactPlanForRecipient(plan, QUERY)
    expect(redacted[0]).toMatchObject({ eyebrow: null, title: null, em: null })
    expect(redacted[1]).toMatchObject({ title: "Pour ce soir en famille", em: "en famille", lead: null })
    expect(redacted[2]).toMatchObject({ title: "Sans grosses frayeurs" })
  })

  it("keeps the sections, their order and their layout", () => {
    const redacted = redactPlanForRecipient(plan, QUERY)
    expect(redacted.map((b) => [b.block, b.variant])).toEqual(plan.map((b) => [b.block, b.variant]))
    expect(JSON.stringify(redacted)).not.toMatch(/lucas/i)
  })

  it("leaves a plan alone when the question names nobody", () => {
    const plain = redactPlanForRecipient(plan, "un film doux pour ce soir")
    expect(plain).toBe(plan)
  })
})

describe("boardHeaderFor", () => {
  const board = { title: "Films pour Lucas", query: QUERY }

  it("gives the owner their own words", () => {
    expect(boardHeaderFor(board, true)).toEqual({ title: "Films pour Lucas", query: QUERY })
  })

  it("gives anyone else the neutral heading and no question at all", () => {
    expect(boardHeaderFor(board, false)).toEqual({ title: NEUTRAL_BOARD_HEADING, query: null })
    expect(boardHeaderFor({ title: null, query: QUERY }, false)).toEqual({
      title: NEUTRAL_BOARD_HEADING,
      query: null,
    })
  })
})

/**
 * The link preview (page metadata + Open Graph image) is fetched signed out and
 * shown by messaging apps, so it must never read the question or the private
 * title — whoever opens the link, owner included.
 */
describe("board link preview sources", () => {
  const dir = join(process.cwd(), "src/app/tableau/[id]")

  it("the page metadata never reads the question or the private title", () => {
    const page = readFileSync(join(dir, "page.tsx"), "utf8")
    const metadata = page.slice(page.indexOf("export async function generateMetadata"), page.indexOf("export default"))
    expect(metadata).toContain("NEUTRAL_BOARD_HEADING")
    expect(metadata).not.toMatch(/board\.(query|title)/)
  })

  it("the preview image never reads the question, the private title, the age or the themes", () => {
    const og = readFileSync(join(dir, "opengraph-image.tsx"), "utf8")
    expect(og).not.toMatch(/board\??\.(query|title)/)
    expect(og).not.toMatch(/intent\.(maxAge|minAge|themes)/)
  })

  it("the view receives the question only through boardHeaderFor", () => {
    const page = readFileSync(join(dir, "page.tsx"), "utf8")
    const view = page.slice(page.indexOf("<BoardView"))
    expect(view).toContain("query={header.query}")
    expect(view).toContain("title={header.title}")
  })
})
