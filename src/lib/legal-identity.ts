/**
 * Who publishes Totem Avisé and controls its personal data — the single source
 * for /mentions-legales and /confidentialite.
 *
 * Today (6 Dec 2026) the publisher is Xavier Manzanares, a natural person: no
 * company, so every company field is null. When the company that will own the
 * site exists, fill in the fields here (publisherName = the company's name,
 * statusLine = its form, etc.) — both pages follow without other edits.
 *
 * A null field renders nothing. Never put a placeholder in a field: a legal
 * page that shows « SIREN : à compléter » is worse than one that omits it.
 */
export interface LegalIdentity {
  /** Natural person's full name, or the company's name. */
  publisherName: string
  /** Shown in brackets after the name: « personne physique », « SAS »… */
  statusLine: string
  /** Contact for the site, the publisher and the exercise of GDPR rights. */
  contactEmail: string
  /** Company only, e.g. « Société par actions simplifiée (SAS) ». */
  legalForm: string | null
  /** Company only, e.g. « 1 000 € ». */
  shareCapital: string | null
  /** Company only, 9 digits. */
  siren: string | null
  /** Company only, e.g. « RCS Paris 123 456 789 ». */
  rcs: string | null
  /** Company only: full postal address of the registered office. */
  registeredOffice: string | null
  /**
   * Directeur de la publication. Null for a natural person means the
   * publisher themself (LCEN); a company must name one, or nothing renders.
   */
  publicationDirector: string | null
}

export const LEGAL_IDENTITY: LegalIdentity = {
  publisherName: "Xavier Manzanares",
  statusLine: "personne physique",
  contactEmail: "contact@totemavise.com",
  legalForm: null,
  shareCapital: null,
  siren: null,
  rcs: null,
  registeredOffice: null,
  publicationDirector: null,
}

/** « Xavier Manzanares (personne physique) ». */
export function publisherLabel(identity: LegalIdentity = LEGAL_IDENTITY): string {
  return `${identity.publisherName} (${identity.statusLine})`
}

/** True while the publisher is a natural person (no company form recorded). */
export function isNaturalPersonPublisher(identity: LegalIdentity = LEGAL_IDENTITY): boolean {
  return identity.legalForm == null
}

/** Directeur de la publication to print, or null to print nothing. */
export function publicationDirectorName(identity: LegalIdentity = LEGAL_IDENTITY): string | null {
  if (identity.publicationDirector) return identity.publicationDirector
  return isNaturalPersonPublisher(identity) ? identity.publisherName : null
}

/** Company registration lines, in display order; null fields are left out. */
export function legalIdentityDetails(
  identity: LegalIdentity = LEGAL_IDENTITY,
): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string | null }> = [
    { label: "Forme juridique", value: identity.legalForm },
    { label: "Capital social", value: identity.shareCapital },
    { label: "SIREN", value: identity.siren },
    { label: "RCS", value: identity.rcs },
    { label: "Siège social", value: identity.registeredOffice },
  ]
  return rows.filter((row): row is { label: string; value: string } => Boolean(row.value))
}
