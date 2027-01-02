import { computeAvoidScore } from "@/lib/family-fit-score"
import type { VALID_SENSITIVE_WARNINGS } from "@/lib/sensitive-warnings"

/**
 * Topics to avoid that no title carries as a topic: the catalogue only records
 * them as « Ce qui peut marquer » warnings. Without this table, ticking
 * « Suicide » in the quiz filtered nothing at all.
 *
 * The warning counts whatever its confidence: a parent asked to avoid the
 * subject, so a doubtful flag is enough to hold the title back.
 */
export const AVOID_TOPIC_WARNINGS: Record<string, (typeof VALID_SENSITIVE_WARNINGS)[number]> = {
  drogue: "Consommation de drogues",
  "maladie grave": "Maladie grave ou cancer",
  suicide: "Automutilation ou suicide",
  mort: "Thèmes de mort ou de deuil",
  abandon: "Séparation ou abandon",
  maladie: "Maladie grave ou cancer",
  catastrophes: "Catastrophe naturelle",
  "araignées": "Araignées, serpents ou insectes",
  "violence familiale": "Violence domestique",
  clowns: "Clowns effrayants",
}

/**
 * Suggestions of the « Thèmes à éviter » editor. Like the quiz choices, each one
 * must filter something (test-enforced). « Cruauté animale » and « Fantômes »
 * were removed on 2 Jan 2027: no title carries either.
 */
export const SUGGESTED_AVOID_TOPICS = [
  "Guerre",
  "Mort",
  "Divorce",
  "Maladie",
  "Abandon",
  "Clowns",
  "Zombies",
  "Araignées",
  "Violence familiale",
  "Deuil",
  "Harcèlement",
  "Catastrophes",
]

const warningFor = (topic: string) => AVOID_TOPIC_WARNINGS[topic.toLowerCase().trim()]

/** The member's avoided topics found in this title, as the parent wrote them. */
export function avoidedTopicsIn(
  media: { topics: string[]; sensitiveWarnings?: string[] | null },
  avoidTopics: string[],
): string[] {
  const warnings = media.sensitiveWarnings ?? []
  return avoidTopics.filter((topic) => {
    if (computeAvoidScore(media.topics, [topic]) === 0) return true
    const warning = warningFor(topic)
    return warning !== undefined && warnings.includes(warning)
  })
}

/** 0 = the title contains a topic to avoid, 1 = it doesn't. */
export function avoidTopicScore(
  media: { topics: string[]; sensitiveWarnings?: string[] | null },
  avoidTopics: string[],
): number {
  return avoidedTopicsIn(media, avoidTopics).length > 0 ? 0 : 1
}

/** Topics that filter nothing today, given the topics and genres present in the catalogue (lowercase). */
export function topicsWithoutEffect(avoidTopics: string[], catalogueTopics: string[]): string[] {
  const known = new Set(catalogueTopics)
  return avoidTopics.filter((t) => !known.has(t.toLowerCase().trim()) && warningFor(t) === undefined)
}

/** Warnings to exclude in SQL for these topics. */
export function warningsForAvoidTopics(avoidTopics: string[]): string[] {
  return [...new Set(avoidTopics.map(warningFor).filter((w) => w !== undefined))]
}
