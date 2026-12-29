// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  CREDITS_HREF,
  JUSTWATCH_NOTICE_FR,
  STREAMING_SOURCE_LABEL,
  TMDB_LOGO_HEIGHT,
  TMDB_LOGO_SRC,
  TMDB_LOGO_WIDTH,
  TMDB_NOTICE_EN,
  TMDB_NOTICE_FR,
} from "@/lib/tmdb-credit"

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8")

describe("TMDB credit (API terms § 3, approved by Xavier on 17 Dec 2026)", () => {
  it("quotes the notice word for word, with « website » chosen in the bracket", () => {
    const fromTerms =
      "This [website, program, service, application, product] uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB."
    expect(TMDB_NOTICE_EN).toBe(
      fromTerms.replace("[website, program, service, application, product]", "website"),
    )
    expect(TMDB_NOTICE_FR).toMatch(/^Ce site utilise TMDB .* validé par TMDB\.$/)
  })

  it("shows the French notice in the footer of every page, linking to the credits", () => {
    const footer = read("src/components/layout/SiteFooter.tsx")
    expect(footer).toContain("{TMDB_NOTICE_FR}")
    expect(footer).toContain("href={CREDITS_HREF}")
    // The root layout renders this footer on every page.
    expect(read("src/app/layout.tsx")).toContain("<SiteFooter")
  })

  it("gives the logo and both notices in the « Crédits » section the footer points to", () => {
    const about = read("src/app/a-propos/page.tsx")
    expect(CREDITS_HREF).toBe("/a-propos#credits")
    expect(about).toContain('id="credits"')
    for (const piece of ["{TMDB_NOTICE_EN}", "{TMDB_NOTICE_FR}", "src={TMDB_LOGO_SRC}"]) {
      expect(about).toContain(piece)
    }
  })

  it("credits JustWatch wherever platforms are listed (approved 29 Dec 2026)", () => {
    expect(STREAMING_SOURCE_LABEL).toBe("Source : JustWatch")
    expect(JUSTWATCH_NOTICE_FR).toContain("JustWatch")
    for (const file of [
      "src/components/media-v3/DashboardWhereToWatch.tsx",
      "src/components/media/WatchProviders.tsx",
      "src/components/media/MediaDashboardBar.tsx",
      "src/components/home-redesign/PlatformsSection.tsx",
      "src/components/home-v2/ApercuStreaming.tsx",
    ]) {
      expect(read(file), file).toContain("{STREAMING_SOURCE_LABEL}")
    }
    expect(read("src/components/layout/SiteFooter.tsx")).toContain("{JUSTWATCH_NOTICE_FR}")
    expect(read("src/app/a-propos/page.tsx")).toContain("{JUSTWATCH_NOTICE_FR}")
  })

  it("ships the official logo untouched, with no script and the size it is drawn at", () => {
    const svg = read(join("public", TMDB_LOGO_SRC))
    expect(svg.startsWith("<svg")).toBe(true)
    expect(svg).not.toMatch(/<script|\bon[a-z]+\s*=|javascript:|href="http/i)
    const viewBox = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
    expect(viewBox).not.toBeNull()
    const [w, h] = [Number(viewBox![1]), Number(viewBox![2])]
    expect(Math.abs(TMDB_LOGO_WIDTH * (h / w) - TMDB_LOGO_HEIGHT)).toBeLessThan(1)
  })
})
