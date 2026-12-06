import { describe, expect, it } from "vitest"
import {
  avantPremiereLabel,
  formatFrenchReleaseDay,
  frenchTheatricalReleaseDate,
  type ReleaseDatesByCountry,
} from "../cinema-policy"

// « Avant-première · sortie le <date> » on the Noël cinema lists (6 Dec 2026,
// Xavier). The case behind it: Wildwood sat in the French now_playing list
// with its US date (23 Oct) while France opens on 9 Dec, and read as if it
// were on general release. Fixtures only — the real title is now rated 12 and
// off the « avec les enfants » list.

const NOW = new Date("2026-12-06T12:00:00Z")

const dates = (...entries: [string, string, number][]): ReleaseDatesByCountry => {
  const byCountry = new Map<string, { release_date: string; type: number }[]>()
  for (const [country, date, type] of entries) {
    byCountry.set(country, [...(byCountry.get(country) ?? []), { release_date: `${date}T00:00:00.000Z`, type }])
  }
  return { results: [...byCountry].map(([iso_3166_1, release_dates]) => ({ iso_3166_1, release_dates })) }
}

describe("frenchTheatricalReleaseDate", () => {
  it("reads the earliest French theatrical (type 3) date, ignoring premieres and other countries", () => {
    const d = dates(["US", "2026-10-23", 3], ["FR", "2026-11-28", 1], ["FR", "2026-12-16", 3], ["FR", "2026-12-09", 3])
    expect(frenchTheatricalReleaseDate(d)).toBe("2026-12-09")
  })

  it("is null without a French theatrical date", () => {
    expect(frenchTheatricalReleaseDate(dates(["US", "2026-10-23", 3], ["FR", "2026-11-28", 1]))).toBeNull()
    expect(frenchTheatricalReleaseDate(null)).toBeNull()
    expect(frenchTheatricalReleaseDate({ results: [] })).toBeNull()
  })
})

describe("avantPremiereLabel", () => {
  it("labels a film whose French release is still ahead, with the French date (Wildwood-like)", () => {
    const label = avantPremiereLabel(
      { nowPlayingReleaseDate: "2026-10-23", frReleaseDates: dates(["US", "2026-10-23", 3], ["FR", "2026-12-09", 3]) },
      NOW,
    )
    expect(label).toBe("Avant-première · sortie le 9 décembre")
  })

  it("says nothing for a film already released in France, whatever the now_playing date says", () => {
    expect(
      avantPremiereLabel({ nowPlayingReleaseDate: "2026-12-20", frReleaseDates: dates(["FR", "2026-11-26", 3]) }, NOW),
    ).toBeNull()
    expect(
      avantPremiereLabel({ nowPlayingReleaseDate: "2026-12-06", frReleaseDates: dates(["FR", "2026-12-06", 3]) }, NOW),
    ).toBeNull()
  })

  it("says « En avant-première » without a date when no French date can be vouched for", () => {
    expect(avantPremiereLabel({ nowPlayingReleaseDate: "2026-12-10", frReleaseDates: null }, NOW)).toBe(
      "En avant-première",
    )
    expect(
      avantPremiereLabel({ nowPlayingReleaseDate: "2026-12-10", frReleaseDates: dates(["US", "2026-12-10", 3]) }, NOW),
    ).toBe("En avant-première")
  })

  it("says nothing without any sign of an avant-première", () => {
    expect(avantPremiereLabel({ nowPlayingReleaseDate: "2026-11-20", frReleaseDates: null }, NOW)).toBeNull()
    expect(avantPremiereLabel({ nowPlayingReleaseDate: null, frReleaseDates: null }, NOW)).toBeNull()
  })
})

describe("formatFrenchReleaseDay", () => {
  it("writes the date the French way, with « 1er » and the year only when it changes", () => {
    expect(formatFrenchReleaseDay("2026-12-09", NOW)).toBe("9 décembre")
    expect(formatFrenchReleaseDay("2026-12-01", NOW)).toBe("1er décembre")
    expect(formatFrenchReleaseDay("2027-01-14", NOW)).toBe("14 janvier 2027")
    expect(formatFrenchReleaseDay("2027-08-01T00:00:00.000Z", NOW)).toBe("1er août 2027")
  })
})
