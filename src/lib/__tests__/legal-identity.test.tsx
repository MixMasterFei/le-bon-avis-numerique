import { readFileSync } from "fs"
import path from "path"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  LEGAL_IDENTITY,
  legalIdentityDetails,
  publicationDirectorName,
  publisherLabel,
  type LegalIdentity,
} from "@/lib/legal-identity"

const COMPANY: LegalIdentity = {
  publisherName: "Société Exemple",
  statusLine: "SAS",
  contactEmail: "bonjour@exemple.test",
  legalForm: "Société par actions simplifiée (SAS)",
  shareCapital: "1 000 €",
  siren: "123456789",
  rcs: "RCS Paris 123 456 789",
  registeredOffice: "1 rue Exemple, 75000 Paris",
  publicationDirector: "Directrice Exemple",
}

afterEach(() => {
  cleanup()
  vi.doUnmock("@/lib/legal-identity")
  vi.resetModules()
})

describe("legal identity formatter", () => {
  it("describes today's publisher as a natural person, with no company field", () => {
    expect(publisherLabel()).toBe("Xavier Manzanares (personne physique)")
    expect(legalIdentityDetails()).toEqual([])
    // A natural-person publisher is their own directeur de la publication.
    expect(publicationDirectorName()).toBe("Xavier Manzanares")
  })

  it("lists only the company fields that are filled in", () => {
    expect(legalIdentityDetails({ ...COMPANY, shareCapital: null, rcs: null })).toEqual([
      { label: "Forme juridique", value: "Société par actions simplifiée (SAS)" },
      { label: "SIREN", value: "123456789" },
      { label: "Siège social", value: "1 rue Exemple, 75000 Paris" },
    ])
  })

  it("prints no directeur de la publication for a company that names none", () => {
    expect(publicationDirectorName(COMPANY)).toBe("Directrice Exemple")
    expect(publicationDirectorName({ ...COMPANY, publicationDirector: null })).toBeNull()
  })
})

describe("legal pages read their identity from the module", () => {
  const pages = ["src/app/mentions-legales/page.tsx", "src/app/confidentialite/page.tsx"]

  it.each(pages)("%s hard-codes neither the publisher nor the contact e-mail", (file) => {
    const source = readFileSync(path.resolve(process.cwd(), file), "utf8")
    expect(source).toContain("@/lib/legal-identity")
    expect(source).not.toContain(LEGAL_IDENTITY.publisherName)
    expect(source).not.toContain(LEGAL_IDENTITY.contactEmail)
  })

  it("both pages render today's identity", async () => {
    const { default: Mentions } = await import("@/app/mentions-legales/page")
    const { default: Confidentialite } = await import("@/app/confidentialite/page")
    for (const Page of [Mentions, Confidentialite]) {
      const { container } = render(<Page />)
      const text = container.textContent ?? ""
      expect(text).toContain("Xavier Manzanares (personne physique)")
      expect(text).toContain("contact@totemavise.com")
      expect(text).not.toMatch(/SIREN|Siège social|Capital social|Association/)
      cleanup()
    }
  })

  it("both pages switch to a company by editing the module alone", async () => {
    vi.resetModules()
    vi.doMock("@/lib/legal-identity", async () => {
      const actual = await vi.importActual<typeof import("@/lib/legal-identity")>("@/lib/legal-identity")
      return {
        ...actual,
        LEGAL_IDENTITY: COMPANY,
        publisherLabel: () => actual.publisherLabel(COMPANY),
        legalIdentityDetails: () => actual.legalIdentityDetails(COMPANY),
        publicationDirectorName: () => actual.publicationDirectorName(COMPANY),
      }
    })
    const { default: Mentions } = await import("@/app/mentions-legales/page")
    const { default: Confidentialite } = await import("@/app/confidentialite/page")
    for (const Page of [Mentions, Confidentialite]) {
      const { container } = render(<Page />)
      const text = container.textContent ?? ""
      expect(text).toContain("Société Exemple (SAS)")
      expect(text).toContain("RCS Paris 123 456 789")
      expect(text).toContain("bonjour@exemple.test")
      expect(text).not.toContain("Xavier Manzanares")
      expect(text).not.toContain("contact@totemavise.com")
      cleanup()
    }
  })
})
