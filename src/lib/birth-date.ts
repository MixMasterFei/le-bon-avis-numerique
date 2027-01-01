/**
 * Birth month + year of a family member (shared by every profile form and by
 * the API). The two go together: with the year alone, every child would look
 * one year older from 1 January until their birthday, and get titles meant
 * for older children.
 */
export const BIRTH_MONTHS_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
] as const

export const BIRTH_MONTH_REQUIRED_MESSAGE =
  "Indiquez aussi le mois de naissance : sans lui, l'âge peut être faux d'un an."

/** Form or API value → 1–12, or null when absent or out of range. */
export function parseBirthMonth(value: unknown): number | null {
  const month = typeof value === "number" ? value : parseInt(String(value ?? ""), 10)
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : null
}

/** A birth year is known but its month is not: the age can be off by one. */
export function isBirthMonthMissing(birthYear: unknown, birthMonth: unknown): boolean {
  return Boolean(birthYear) && parseBirthMonth(birthMonth) === null
}
