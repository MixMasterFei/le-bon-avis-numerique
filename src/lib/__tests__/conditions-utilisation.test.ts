// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const source = readFileSync(join(process.cwd(), "src/app/conditions-utilisation/page.tsx"), "utf8")
// Rendered text only: drop the leading comment block and other comments.
const rendered = source.replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "")

describe("conditions d'utilisation", () => {
  it("never names a third-party service or credits the CSA (CLAUDE.md naming rules)", () => {
    expect(rendered).not.toMatch(/\b(OpenAI|ChatGPT|Claude|Anthropic|Mistral|Le Chat|TMDB|IGDB|Google|Vercel|Supabase)\b/)
    expect(rendered).not.toMatch(/\bCSA\b/)
  })

  it("is linked from both footers, the sitemap and the signup consent", () => {
    for (const file of [
      "src/components/layout/SiteFooter.tsx",
      "src/components/home-v2/ApercuFooter.tsx",
      "src/lib/sitemap.ts",
      "src/components/home-v2/ApercuInscription.tsx",
    ]) {
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).toContain("/conditions-utilisation")
    }
  })
})
