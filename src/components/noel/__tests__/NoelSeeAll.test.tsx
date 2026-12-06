import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import { NoelSeeAll } from "../NoelSeeAll"
import type { NoelCard } from "@/lib/noel/queries"

// The Noël « Voir tout » shell: the guard line is always there, the age chips
// and pagination stay on the route and under the cap, and an unreadable list
// shows a calm message and no title at all (fail-closed).

const card = (id: string, over: Partial<NoelCard> = {}): NoelCard => ({
  id,
  type: "MOVIE",
  title: `Film ${id}`,
  disambiguationYear: null,
  posterUrl: null,
  expertAgeRec: 6,
  officialRating: null,
  platforms: [],
  guideKey: null,
  inGamePurchases: false,
  ...over,
})

const base = {
  path: "/noel/au-cinema",
  cap: 10,
  age: 10,
  title: "Au cinéma avec les enfants",
  intro: "Intro",
  crumbs: [{ name: "Noël en famille", path: "/noel" }],
  emptyText: "Aucun film.",
  footerLinks: [],
}

describe("NoelSeeAll", () => {
  it("shows the guard line, chips under the cap on the same route, and the cards", () => {
    const items = [card("a"), card("b", { releaseNote: "Avant-première · sortie le 9 décembre" })]
    render(
      <NoelSeeAll {...base} result={{ status: "ok", items }} page={{ items, number: 1 }} totalPages={1} />,
    )
    expect(screen.getByText(/Sélection de Noël : sans film qui fait peur ni film violent/)).toBeInTheDocument()
    const chips = screen.getAllByRole("link", { name: /^Jusqu'à \d+ ans$/ })
    expect(chips.map((c) => c.getAttribute("href"))).toEqual([
      "/noel/au-cinema?age=5",
      "/noel/au-cinema?age=8",
      "/noel/au-cinema",
    ])
    expect(screen.getByText("Film a")).toBeInTheDocument()
    expect(screen.getByText("Avant-première · sortie le 9 décembre")).toBeInTheDocument()
  })

  it("keeps the age in the pagination links", () => {
    const items = [card("a")]
    render(
      <NoelSeeAll
        {...base}
        age={8}
        result={{ status: "ok", items: Array.from({ length: 30 }, (_, i) => card(`x${i}`)) }}
        page={{ items, number: 1 }}
        totalPages={2}
      />,
    )
    expect(screen.getByRole("link", { name: "Suivant →" })).toHaveAttribute("href", "/noel/au-cinema?age=8&page=2")
  })

  it("fails closed: an unreadable list shows a calm message and no title", () => {
    render(<NoelSeeAll {...base} result={{ status: "unavailable" }} page={{ items: [], number: 1 }} totalPages={1} />)
    expect(screen.getByText(/momentanément indisponible/)).toBeInTheDocument()
    const fiches = screen.queryAllByRole("link").filter((l) => l.getAttribute("href")?.startsWith("/media/"))
    expect(fiches).toHaveLength(0)
    expect(screen.getByText(/Sélection de Noël/)).toBeInTheDocument()
  })
})
