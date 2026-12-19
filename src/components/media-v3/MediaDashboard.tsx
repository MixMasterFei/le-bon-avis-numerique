import { Suspense } from "react"
import { ageSentenceLabel } from "@/lib/age-label"
import Link from "next/link"
import { BookOpen } from "lucide-react"
import { BackButton } from "@/components/ui/BackButton"
import { DashboardScreenshots } from "./DashboardScreenshots"
import { DashboardSensitiveWarnings } from "./DashboardSensitiveWarnings"
import { BlurredPoster } from "@/components/media/BlurredPoster"
import { PlatformIcons } from "@/components/media/PlatformIcons"
import { GameInfoCard } from "@/components/media/GameInfoCard"
import { ReportCorrectionButton } from "@/components/media/ReportCorrectionButton"
import { MediaPageClient } from "@/components/media/MediaPageClient"
import { DashboardScoreboard } from "./DashboardScoreboard"
import { DashboardTrailerButton } from "./DashboardTrailerButton"
import { AgeVoteButton } from "@/components/media/AgeVoteButton"
import { DashboardFamilyPanel } from "./DashboardFamilyPanel"
import { DashboardWhereToWatch } from "./DashboardWhereToWatch"
import { DashboardFamilyFeedback } from "./DashboardFamilyFeedback"
import { DashboardSimilar } from "./DashboardSimilar"
import type { DashboardMedia } from "@/lib/media-dashboard-data"
import { frenchGenreLabel } from "@/lib/genre-label"
import { aiWarningsState } from "@/lib/sensitive-warnings"
import { verifiedOfficialRatingLabel } from "@/lib/official-rating"
import type { QuebecRatingView } from "@/lib/regional-ratings"
import { QuebecRatingLine } from "@/components/media/QuebecRatingLine"
import { AgeAlternativesGames } from "@/components/media/AgeAlternativesGames"
import { DashboardAgeRationale, DashboardPracticalSheet } from "./DashboardGamePilot"
import { buildAgeRationale, buildPegiComparison } from "@/lib/age-rationale"
import { buildPracticalSheet } from "@/lib/game-practical-sheet"
import { isGamePilot } from "@/lib/game-pilot"

// Handoff palette (already matches the site's warm art direction).
const C = {
  page: "var(--f-page)",
  card: "var(--f-card)",
  border: "var(--f-border)",
  divider: "var(--f-divider)",
  ink: "var(--f-ink)",
  body: "var(--f-body)",
  muted: "var(--f-muted)",
  faint: "var(--f-faint)",
  accent: "var(--f-accent)",
  numberSoft: "var(--f-number)",
} as const

const TYPE_LABEL: Record<string, string> = {
  MOVIE: "Film",
  TV: "Série",
  GAME: "Jeu vidéo",
  BOOK: "Livre",
  APP: "Application",
  MANGA: "Manga",
}

const TYPE_LISTING: Record<string, string> = {
  MOVIE: "/films",
  TV: "/series",
  GAME: "/jeux",
  BOOK: "/livres",
  MANGA: "/mangas",
}

const SECTION_LABEL =
  "text-[10px] font-bold uppercase tracking-[.13em]"

function metaLine(media: DashboardMedia): string {
  const year = media.releaseDate ? new Date(media.releaseDate).getFullYear() : null
  const parts: string[] = []
  if (year) parts.push(String(year))
  if (media.duration) parts.push(`${media.duration} min`)
  // A game is developed, not directed (« Réalisé par PORTANIS », audit 6 Dec 2026).
  if (media.director) parts.push(`${media.type === "GAME" ? "Développé par" : "Réalisé par"} ${media.director}`)
  return parts.join(" · ")
}

export function MediaDashboard({
  media,
  dbId,
  hideAnalysis,
  quickAnswer,
  breadcrumb,
  guideKey,
  ageGuideHref,
  versionsBlock,
  blogLink,
  seasonalLink,
  quebecRating = null,
}: {
  media: DashboardMedia
  dbId: string
  hideAnalysis: boolean
  /** Visible FAQ-backing block ("à partir de quel âge ?") — same wording as the FAQPage JSON-LD. */
  quickAnswer?: { question: string; answer: string }
  /** Visible breadcrumb matching the BreadcrumbList JSON-LD; falls back to the BackButton (admin preview). */
  breadcrumb?: React.ReactNode
  /** Parents' Guide slug when one exists for this game. Resolved server-side. */
  guideKey?: string | null
  /** « Comment lire cet âge ? » article (film fiches, once it is published). Resolved server-side. */
  ageGuideHref?: string | null
  /** « Autres versions et suites » (editorial clusters), rendered just above the similar titles. */
  versionsBlock?: React.ReactNode
  /** « À lire aussi » blog article card, rendered under the analysis block — below the fold. */
  blogLink?: React.ReactNode
  /** In-season link card (e.g. « Noël en famille »), rendered under the similar titles — below the fold. */
  seasonalLink?: React.ReactNode
  /** Official rating in Québec, under the meta line (films with a row only). @/lib/regional-ratings */
  quebecRating?: QuebecRatingView | null
}) {
  // 0 = « Tous publics » — a REAL verdict (CSA TP / CNC U), never « Non
  // évalué » (that reading is the Oak-Street bug, see @/lib/age-label).
  const hasAge = typeof media.expertAgeRec === "number" && media.expertAgeRec >= 0
  const verdict = ageSentenceLabel(media.expertAgeRec) ?? "Non évalué"
  const verdictNote = hideAnalysis
    ? "Estimation · à confirmer après la sortie"
    : media.isProvisional
      ? "Âge provisoire · à confirmer"
      : "Analyse automatisée · critères publiés"

  const isFilmOrTv = media.type === "MOVIE" || media.type === "TV"
  const officialLabel = verifiedOfficialRatingLabel(media.officialRating, media.type)
  // Confidence-gated AI flags + whether an empty list means « rien relevé »
  // or « pas encore de données » (@/lib/sensitive-warnings).
  const aiWarnings = aiWarningsState({
    warnings: media.metrics?.sensitiveWarnings,
    assessedAt: media.metrics?.sensitiveWarningsAt,
    confidence: media.metrics?.enrichmentConfidence,
  })
  const listing = TYPE_LISTING[media.type] ?? "/recherche"
  // Public, indexable catalog filter — `topics` matches both genres[] and
  // topics[] server-side (media-queries.ts), unlike the admin-only
  // /films/recherche route this used to point at.
  const genreHref = (g: string) => `${listing}?topics=${encodeURIComponent(g)}`
  const seeAllHref = media.genres[0] ? genreHref(media.genres[0]) : listing

  const cardStyle = { background: C.card, border: `1px solid ${C.border}` } as const

  // Game « augmentation » pilot (src/lib/game-pilot.ts): only the TREATED
  // fiches change; control fiches render exactly like every other game.
  const pilot = media.type === "GAME" && isGamePilot(media.id)
  const rationale =
    pilot && !hideAnalysis && media.metrics
      ? buildAgeRationale({
          title: media.title,
          type: media.type,
          expertAgeRec: media.expertAgeRec,
          officialRating: media.officialRating,
          genres: media.genres,
          topics: media.topics,
          contentMetrics: media.metrics,
          hideContentAnalysis: hideAnalysis,
        })
      : null
  const pegiComparison = rationale
    ? buildPegiComparison({
        expertAgeRec: media.expertAgeRec,
        officialRating: media.officialRating,
        drivers: rationale.drivers,
        hideContentAnalysis: hideAnalysis,
      })
    : null
  const practicalSheet = pilot
    ? buildPracticalSheet({ ...media.gameFacts, pegiDescriptors: media.pegiDescriptors })
    : null
  const parentPoints = media.metrics?.whatParentsNeedToKnow ?? []
  const shownParentPoints = pilot ? parentPoints : parentPoints.slice(0, 3)

  return (
    <div data-fiche="v3" className="min-h-screen" style={{ background: C.page }}>
      <div className="mx-auto max-w-[1280px] px-4 pb-12 pt-5 sm:px-6 lg:px-8">
        {breadcrumb ?? <BackButton className="mb-4 text-[color:var(--f-muted)] hover:text-[color:var(--f-ink)]" />}

        {/* ===== Scoreboard hero ===== */}
        <div className="mb-[13px] overflow-hidden rounded-2xl" style={cardStyle}>
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:gap-5 sm:px-6">
            {/* poster */}
            <div
              className="relative h-[160px] w-[106px] flex-none overflow-hidden rounded-[12px] sm:h-[188px] sm:w-[126px]"
              style={{ boxShadow: "0 6px 20px rgba(42,37,31,.28)" }}
            >
              <BlurredPoster
                src={media.posterUrl ?? "/placeholder-poster.jpg"}
                alt={media.title}
                expertAgeRec={media.expertAgeRec}
                violenceScore={media.metrics?.violence}
                mediaType={media.type}
                genres={media.genres}
                sizes="(max-width: 640px) 106px, 126px"
                priority
              />
            </div>

            {/* middle */}
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                <span
                  className="rounded-full px-2 py-[3px] text-[10.5px] font-semibold"
                  style={{ color: "var(--f-accent-deep)", background: "var(--f-accent-soft)" }}
                >
                  {TYPE_LABEL[media.type] ?? media.type}
                </span>
                {media.genres.slice(0, 3).map((g) => (
                  <Link
                    key={g}
                    href={genreHref(g)}
                    className="rounded-full px-2 py-[3px] text-[10.5px] font-medium transition-colors hover:text-[color:var(--f-ink)]"
                    style={{ color: "var(--f-mid)", background: C.page }}
                  >
                    {frenchGenreLabel(g)}
                  </Link>
                ))}
                {/* Only a CNC / PEGI code is « officielle »: a raw certification
                    copied at import stays internal (@/lib/official-rating).
                    Next to the Québec rating, it names France. */}
                {officialLabel && (
                  <span
                    className="rounded-full px-2 py-[3px] text-[10.5px] font-medium"
                    style={{ color: C.muted, background: C.page }}
                  >
                    {officialLabel} · classif. officielle{quebecRating ? " en France" : ""}
                  </span>
                )}
              </div>
              <h1
                className="font-serif text-[22px] font-semibold leading-tight sm:text-[27px]"
                style={{ color: C.ink, letterSpacing: "-.01em" }}
              >
                {media.title}
              </h1>
              {metaLine(media) && (
                <div className="mt-1.5 text-[12px]" style={{ color: C.muted }}>
                  {metaLine(media)}
                </div>
              )}
              {quebecRating && <QuebecRatingLine view={quebecRating} variant="v3" />}
              {media.synopsisFr && (
                <p
                  className="mt-2 max-w-2xl text-[12.5px] leading-[1.5] line-clamp-3"
                  style={{ color: C.body }}
                >
                  {media.synopsisFr}
                </p>
              )}
              {/* Steam-style tags for games (2D, Pixel art, Metroidvania…) */}
              {media.type === "GAME" && media.topics.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {media.topics.slice(0, 8).map((t) => (
                    <Link
                      key={t}
                      href={`/jeux?topics=${encodeURIComponent(t)}`}
                      className="rounded-full px-2 py-[3px] text-[10.5px] font-medium transition-colors hover:opacity-80"
                      style={{ color: "var(--f-accent-deep)", background: "var(--f-accent-soft)" }}
                    >
                      {t}
                    </Link>
                  ))}
                </div>
              )}

              {/* "Guide parents" — for a parent who does not know the game at
                  all. The V3 body returns before the classic body renders, so
                  this button has to exist here too: putting it only in the
                  classic hero made it dead code for every admin, who are
                  exactly the people the flag lets through today. */}
              {guideKey && (
                <Link
                  href={`/jeux/guide/${guideKey}`}
                  className="mt-3 inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-bold transition-opacity hover:opacity-90"
                  style={{ background: "var(--gold, #D89B2A)", color: "#23201C" }}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Guide parents : comprendre {media.title}
                </Link>
              )}
            </div>

            {/* verdict + trailer */}
            <div className="flex flex-none flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
              <div className="sm:text-right">
                <div className={SECTION_LABEL} style={{ color: C.faint }}>
                  Notre recommandation
                </div>
                <div className="font-serif text-[34px] font-semibold leading-tight sm:text-[40px]" style={{ color: C.accent }}>
                  {verdict}
                </div>
                <div className="text-[10.5px]" style={{ color: C.faint }}>
                  {verdictNote}
                </div>
                {ageGuideHref && (
                  <Link
                    href={ageGuideHref}
                    className="mt-1 inline-block text-[11.5px] font-semibold underline underline-offset-2 transition-opacity hover:opacity-75"
                    style={{ color: C.accent }}
                  >
                    Comment lire cet âge ?
                  </Link>
                )}
                {/* Community trust signal — parents agree / disagree with the
                    recommended age (was only on the classic hero; restored on
                    the V3 public fiche). */}
                {hasAge && !hideAnalysis && (
                  <div className="mt-2 flex sm:justify-end">
                    <AgeVoteButton mediaId={dbId} />
                  </div>
                )}
              </div>
              {isFilmOrTv && <DashboardTrailerButton mediaId={dbId} mediaType={media.type} />}
            </div>
          </div>

          {/* Actions + Totem/Communauté toggle + KPI strip. Hidden metrics
              (pre-release) fall back to just the actions row. */}
          {!hideAnalysis && media.metrics ? (
            <DashboardScoreboard
              mediaId={media.id}
              mediaTitle={media.title}
              expertMetrics={media.metrics}
              topics={media.topics}
              reviewCount={media.reviews.length}
            />
          ) : (
            <div className="px-5 py-3 sm:px-6" style={{ borderTop: "1px solid var(--f-divider)" }}>
              <MediaPageClient mediaId={media.id} mediaTitle={media.title} showActions reviewCount={media.reviews.length} />
            </div>
          )}
        </div>

        {/* ===== Réponse rapide — visible source of the FAQPage JSON-LD ===== */}
        {quickAnswer && (
          <div className="mb-[13px] rounded-2xl p-4 sm:p-[18px]" style={cardStyle}>
            <div className={`${SECTION_LABEL} mb-2`} style={{ color: C.faint }}>
              Réponse rapide
            </div>
            <h2
              className="font-serif text-[15px] font-semibold leading-snug sm:text-[16px]"
              style={{ color: C.ink, letterSpacing: "-.01em" }}
            >
              {quickAnswer.question}
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-[1.55]" style={{ color: C.body }}>
              {quickAnswer.answer}
            </p>
            {/* Freshness signal — trust for parents, citability for answer
                engines (mirrors the JSON-LD dateModified). Server-rendered,
                so the fr-FR formatting can't cause hydration mismatches. */}
            {media.contentUpdatedAt && (
              <p className="mt-2 text-[11px]" style={{ color: C.faint }}>
                Fiche mise à jour le{" "}
                {new Date(media.contentUpdatedAt).toLocaleDateString("fr-FR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
                {" · "}
                <Link href="/notre-methode" className="underline underline-offset-2 hover:opacity-70">
                  notre méthode
                </Link>
              </p>
            )}
            {media.topics.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3" style={{ borderColor: C.divider }}>
                {media.topics.slice(0, 8).map((t) => (
                  <Link
                    key={t}
                    href={`${listing}?topics=${encodeURIComponent(t)}`}
                    className="rounded-full px-2 py-[3px] text-[10.5px] font-medium transition-colors hover:text-[color:var(--f-ink)]"
                    style={{ color: "var(--f-mid)", background: C.page }}
                  >
                    {t}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== Pourquoi cet âge ? — pilot game fiches (visible source of
            the FAQ JSON-LD rationale, plus the PEGI comparison) ===== */}
        {rationale && <DashboardAgeRationale rationale={rationale} pegiComparison={pegiComparison} />}

        {/* ===== three-column row ===== */}
        <div className="mb-[13px] grid gap-[13px] lg:grid-cols-[1fr_1.25fr_1fr]">
          {/* Pour ma famille */}
          {!hideAnalysis ? (
            <DashboardFamilyPanel mediaId={dbId} recommendedAge={media.expertAgeRec} />
          ) : (
            <div className="rounded-2xl p-4 sm:p-[18px]" style={cardStyle}>
              <div className={`${SECTION_LABEL} mb-3`} style={{ color: C.faint }}>
                Pour ma famille
              </div>
              <p className="text-[12.5px] leading-relaxed" style={{ color: C.body }}>
                L&apos;adéquation par membre sera disponible une fois le titre sorti et analysé.
              </p>
            </div>
          )}

          {/* Ce que les parents doivent savoir */}
          <div className="rounded-2xl p-4 sm:p-[18px]" style={cardStyle}>
            <div className={`${SECTION_LABEL} mb-3`} style={{ color: C.faint }}>
              Ce que les parents doivent savoir
            </div>
            {!hideAnalysis && shownParentPoints.length > 0 ? (
              <>
                <div className="flex flex-col gap-2.5">
                  {shownParentPoints.map((item, i) => (
                    <div key={i} className="flex items-baseline gap-2.5">
                      <span
                        className="flex-none w-4 font-serif text-[15px] font-bold tabular-nums"
                        style={{ color: C.numberSoft }}
                      >
                        {i + 1}
                      </span>
                      <span className="text-[12.5px] leading-[1.5]" style={{ color: C.body }}>
                        {item}
                      </span>
                    </div>
                  ))}
                </div>
                {/* Sensitive warnings moved to the dedicated collapsible
                    "Ce qui peut marquer" card below (opt-in reveal — the
                    labels are mild spoilers). */}
              </>
            ) : (
              <p className="text-[12.5px] leading-relaxed" style={{ color: C.body }}>
                {hideAnalysis
                  ? "L'analyse détaillée du contenu sera publiée après la sortie."
                  : "Analyse de contenu à venir pour ce titre."}
              </p>
            )}
          </div>

          {/* Où regarder (film/TV, segmented) / plateformes (jeux) */}
          <div className="rounded-2xl p-4 sm:p-[18px]" style={cardStyle}>
            {isFilmOrTv ? (
              <DashboardWhereToWatch mediaId={dbId} mediaType={media.type} />
            ) : (
              <>
                <div className={`${SECTION_LABEL} mb-2.5`} style={{ color: C.faint }}>
                  Plateformes
                </div>
                {media.platforms.length > 0 ? (
                  <PlatformIcons platforms={media.platforms} variant="hero" />
                ) : (
                  <p className="text-[12.5px]" style={{ color: C.muted }}>
                    Disponibilités bientôt.
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* ===== Ce qui peut marquer — community trigger warnings (film/TV;
            trigger votes are gated off for games in FicheDataContext) ===== */}
        {!hideAnalysis && isFilmOrTv && (
          <DashboardSensitiveWarnings mediaId={dbId} aiItems={aiWarnings.items} aiState={aiWarnings.state} />
        )}

        {/* ===== À lire aussi — one blog article for this fiche, streamed ===== */}
        {blogLink}

        {/* ===== screenshots (dedup by URL + admin delete) ===== */}
        {media.screenshots.length > 0 && (
          <div className="mb-[13px] rounded-2xl p-4 sm:p-5" style={cardStyle}>
            <div className={`${SECTION_LABEL} mb-3`} style={{ color: C.faint }}>
              Captures d&apos;écran
            </div>
            <DashboardScreenshots screenshots={media.screenshots} title={media.title} />
          </div>
        )}

        {/* ===== game specifics (PEGI descriptors, modes, online/purchases) ===== */}
        {practicalSheet && <DashboardPracticalSheet sheet={practicalSheet} />}
        {media.type === "GAME" && (
          <div className="mb-[13px]">
            <GameInfoCard
              platforms={media.platforms}
              genres={media.genres}
              topics={media.topics}
              consumerism={media.metrics?.consumerism}
              officialRating={media.officialRating}
              pegiDescriptors={media.pegiDescriptors}
              expertAgeRec={media.expertAgeRec}
            />
          </div>
        )}

        {/* ===== Alternatives plus jeunes — pilot game fiches, streamed ===== */}
        {pilot && !hideAnalysis && typeof media.expertAgeRec === "number" && (
          <Suspense fallback={null}>
            <AgeAlternativesGames
              mediaId={dbId}
              title={media.title}
              genres={media.genres}
              topics={media.topics}
              currentAge={media.expertAgeRec}
              className="mb-[13px]"
            />
          </Suspense>
        )}

        {/* ===== Vous l'avez vu ? — reactions + written avis (collapsible) ===== */}
        <DashboardFamilyFeedback mediaId={dbId} mediaTitle={media.title} mediaType={media.type} reviews={media.reviews} />

        {/* ===== Autres versions et suites — every entry with its own age ===== */}
        {versionsBlock}

        {/* ===== similar titles — compact single row ===== */}
        <div className="rounded-2xl p-4 sm:p-5" style={cardStyle}>
          <div className="mb-3 flex items-baseline justify-between">
            <div className={SECTION_LABEL} style={{ color: C.faint }}>
              Dans le même genre
            </div>
            <Link href={seeAllHref} className="text-[11px] font-semibold" style={{ color: C.accent }}>
              Tout voir →
            </Link>
          </div>
          <Suspense
            fallback={
              <div className="flex gap-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-14 flex-1 animate-pulse rounded-md" style={{ background: C.page }} />
                ))}
              </div>
            }
          >
            <DashboardSimilar
              mediaId={dbId}
              mediaType={media.type}
              genres={media.genres}
              topics={media.topics}
            />
          </Suspense>
        </div>

        {/* ===== Seasonal link (Noël in Nov–Dec) — low on the page, off the LCP path ===== */}
        {seasonalLink}

        {/* ===== Signaler une correction ===== */}
        <div className="flex justify-center pt-4">
          <ReportCorrectionButton mediaId={dbId} mediaTitle={media.title} />
        </div>
      </div>
    </div>
  )
}
