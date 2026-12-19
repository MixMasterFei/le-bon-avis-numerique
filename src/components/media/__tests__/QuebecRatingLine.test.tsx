import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QuebecRatingLine } from "../QuebecRatingLine"

afterEach(cleanup)

describe("QuebecRatingLine", () => {
  it("shows the Québec title, the rating and a link to the government registry", () => {
    render(
      <QuebecRatingLine
        variant="classic"
        view={{
          title: "Origine",
          summary: "Général (déconseillé aux jeunes enfants)",
          sourceUrl: "https://repertoire.cinema.mcc.gouv.qc.ca/film/332609",
        }}
      />,
    )
    const line = screen.getByTestId("quebec-rating")
    expect(line).toHaveTextContent("Au Québec : Origine · Général (déconseillé aux jeunes enfants) · classement officiel")
    expect(line.querySelector("cite")).toHaveTextContent("Origine")
    const link = screen.getByRole("link", { name: /classement officiel/ })
    expect(link).toHaveAttribute("href", "https://repertoire.cinema.mcc.gouv.qc.ca/film/332609")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer")
    // The registry is named for screen readers too.
    expect(link).toHaveAccessibleName(/Répertoire des films classés du gouvernement du Québec/)
  })

  it("leaves the title out when it is ours, and the link out when there is no source", () => {
    render(<QuebecRatingLine variant="v3" view={{ title: null, summary: "13 ans et plus (violence)", sourceUrl: null }} />)
    const line = screen.getByTestId("quebec-rating")
    expect(line).toHaveTextContent(/^Au Québec : 13 ans et plus \(violence\)$/)
    expect(line.querySelector("cite")).toBeNull()
    expect(screen.queryByRole("link")).toBeNull()
  })

  it("never says the rating is French or Totem's own", () => {
    render(<QuebecRatingLine variant="classic" view={{ title: null, summary: "Général", sourceUrl: null }} />)
    expect(screen.getByTestId("quebec-rating").textContent).not.toMatch(/France|CNC|Arcom|CSA|Totem|conseillé dès/i)
  })
})
