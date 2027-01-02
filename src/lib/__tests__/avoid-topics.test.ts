import { describe, expect, it } from "vitest"
import {
  AVOID_TOPIC_WARNINGS,
  avoidedTopicsIn,
  avoidTopicScore,
  SUGGESTED_AVOID_TOPICS,
  topicsWithoutEffect,
} from "../avoid-topics"
import { QUIZ_AVOID_TOPICS } from "../preference-quiz-config"
import { VALID_TOPICS } from "../enrichment-analysis"
import { VALID_SENSITIVE_WARNINGS } from "../sensitive-warnings"
import { buildFamilyRecsFilters } from "@/app/api/recommendations/family/filters"

const title = (sensitiveWarnings: string[], topics: string[] = []) => ({ topics, sensitiveWarnings })

describe("topics to avoid", () => {
  // Zombies is a topic of 56 titles (2 Jan 2027) without being in the enrichment list.
  const known = [...VALID_TOPICS.map((t) => t.toLowerCase()), "zombies"]

  it("every quiz choice and every suggestion filters something", () => {
    expect(topicsWithoutEffect([...QUIZ_AVOID_TOPICS, ...SUGGESTED_AVOID_TOPICS], known)).toEqual([])
  })

  it("spots the words that filter nothing, whatever the case", () => {
    expect(topicsWithoutEffect(["Mort d'un parent", " GUERRE ", "mort", "Fantômes"], known)).toEqual([
      "Mort d'un parent",
      "Fantômes",
    ])
  })

  it("only points to warnings that exist", () => {
    for (const w of Object.values(AVOID_TOPIC_WARNINGS)) expect(VALID_SENSITIVE_WARNINGS).toContain(w)
  })

  it("reads Drogue, Maladie grave and Suicide from the warnings", () => {
    expect(avoidedTopicsIn(title(["Consommation de drogues"]), ["Drogue", "Suicide"])).toEqual(["Drogue"])
    expect(avoidTopicScore(title(["Maladie grave ou cancer"]), ["Maladie grave"])).toBe(0)
    expect(avoidTopicScore(title(["Automutilation ou suicide"]), ["suicide"])).toBe(0)
  })

  it("does not stretch to a neighbouring warning", () => {
    expect(avoidTopicScore(title(["Consommation d'alcool ou de tabac", "Thèmes de mort ou de deuil"]), ["Drogue", "Suicide"])).toBe(1)
  })

  it("still matches catalogue topics, and copes without an analysis", () => {
    expect(avoidTopicScore(title([], ["guerre"]), ["Guerre"])).toBe(0)
    expect(avoidTopicScore({ topics: [], sensitiveWarnings: undefined }, ["Drogue"])).toBe(1)
  })

  it("excludes the warnings in the query too", () => {
    const filter = (avoidTopics: string[]) =>
      buildFamilyRecsFilters({ youngestAge: 10, dislikedGenres: [], avoidTopics }).exclusionFilter.NOT
    expect(filter(["Drogue", "Guerre"])).toContainEqual({
      contentMetrics: { is: { sensitiveWarnings: { hasSome: ["Consommation de drogues"] } } },
    })
    expect(filter(["Guerre"])).toHaveLength(2)
  })
})
