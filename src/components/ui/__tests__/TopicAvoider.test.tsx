import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { TopicAvoider } from "../TopicAvoider"

const catalogue = (res: Partial<Response>) => vi.stubGlobal("fetch", vi.fn(async () => res))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("TopicAvoider — note on topics that filter nothing", () => {
  it("names only the topics without effect", async () => {
    catalogue({ ok: true, json: async () => ({ topics: ["guerre"] }) })
    render(<TopicAvoider topics={["Guerre", "Suicide", "Fantômes"]} onChange={() => {}} />)
    const note = await screen.findByRole("status")
    expect(note.textContent).toBe(
      "Ce thème ne filtre rien pour l'instant, car aucun titre du catalogue n'y est associé : « Fantômes ».",
    )
  })

  it("stays silent when the list cannot be loaded", async () => {
    catalogue({ ok: false })
    render(<TopicAvoider topics={["Fantômes"]} onChange={() => {}} />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("no longer suggests topics without effect", () => {
    catalogue({ ok: false })
    render(<TopicAvoider topics={[]} onChange={() => {}} />)
    screen.getByPlaceholderText("Ajouter un thème...").focus()
    expect(screen.queryByText("Cruauté animale")).toBeNull()
    expect(screen.queryByText("Fantômes")).toBeNull()
  })
})
