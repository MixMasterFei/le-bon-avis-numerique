import { describe, expect, it } from "vitest"
import { isVerifiedOfficialRating, verifiedOfficialRatingLabel } from "@/lib/official-rating"

describe("isVerifiedOfficialRating", () => {
  it("refuses raw certifications copied at import (Deadpool & Wolverine stored « 16 », the CNC says -12)", () => {
    for (const raw of ["16", "12", "10", "18", "U", "TP", "NR"]) {
      expect(isVerifiedOfficialRating(raw, "MOVIE")).toBe(false)
      expect(isVerifiedOfficialRating(raw, "TV")).toBe(false)
    }
  })

  it("accepts the CNC import codes on films and series", () => {
    for (const code of ["TOUS_PUBLICS", "CSA_10", "CSA_12", "CSA_16", "CSA_18"]) {
      expect(isVerifiedOfficialRating(code, "MOVIE")).toBe(true)
      expect(isVerifiedOfficialRating(code, "TV")).toBe(true)
    }
  })

  it("accepts PEGI codes on games only", () => {
    expect(isVerifiedOfficialRating("PEGI_18", "GAME")).toBe(true)
    expect(isVerifiedOfficialRating("PEGI_3", "APP")).toBe(true)
    expect(isVerifiedOfficialRating("PEGI_18", "MOVIE")).toBe(false)
    expect(isVerifiedOfficialRating("CSA_12", "GAME")).toBe(false)
    expect(isVerifiedOfficialRating("18", "GAME")).toBe(false)
  })

  it("never treats a book's TOUS_PUBLICS (Google Books default) as official", () => {
    expect(isVerifiedOfficialRating("TOUS_PUBLICS", "BOOK")).toBe(false)
    expect(isVerifiedOfficialRating("TOUS_PUBLICS", "MANGA")).toBe(false)
  })

  it("is false for missing values and prototype keys", () => {
    expect(isVerifiedOfficialRating(null, "MOVIE")).toBe(false)
    expect(isVerifiedOfficialRating(undefined, "MOVIE")).toBe(false)
    expect(isVerifiedOfficialRating("", "MOVIE")).toBe(false)
    expect(isVerifiedOfficialRating("toString", "MOVIE")).toBe(false)
  })
})

describe("verifiedOfficialRatingLabel", () => {
  it("reads French, never the legacy CSA code", () => {
    expect(verifiedOfficialRatingLabel("TOUS_PUBLICS", "MOVIE")).toBe("Tous publics")
    expect(verifiedOfficialRatingLabel("CSA_12", "MOVIE")).toBe("-12")
    expect(verifiedOfficialRatingLabel("CSA_10", "TV")).toBe("-10")
    expect(verifiedOfficialRatingLabel("CSA_18", "TV")).toBe("-18")
    expect(verifiedOfficialRatingLabel("PEGI_7", "GAME")).toBe("PEGI 7")
  })

  it("is null for unverified or missing values (callers render nothing)", () => {
    expect(verifiedOfficialRatingLabel("16", "MOVIE")).toBeNull()
    expect(verifiedOfficialRatingLabel("NR", "TV")).toBeNull()
    expect(verifiedOfficialRatingLabel("U", "MOVIE")).toBeNull()
    expect(verifiedOfficialRatingLabel(null, "MOVIE")).toBeNull()
  })
})
