import { describe, expect, it } from "vitest"
import { analysedParticiple } from "../analysed-participle"

describe("analysedParticiple", () => {
  it("agrees in gender and number", () => {
    expect(analysedParticiple(980, true)).toBe("analysées")
    expect(analysedParticiple(1, true)).toBe("analysée")
    expect(analysedParticiple(8912)).toBe("analysés")
    expect(analysedParticiple(1)).toBe("analysé")
  })
})
