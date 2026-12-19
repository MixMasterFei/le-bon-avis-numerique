// Revalidate every hour — balances freshness with performance
export const revalidate = 3600

import { frenchGenres } from "@/lib/genre-label"
import { Suspense } from "react"
import type { Metadata } from "next"
import { buildFicheDescription, buildFicheTitle, ficheTypicalAgeRange, pickVersionContrast, storedSeoTitleUsable } from "@/lib/fiche-title"
import { getEditorialClusterEntries } from "@/lib/media-versions"
import { isKnownAge } from "@/lib/age-label"
import { buildFicheReasons } from "@/lib/fiche-reasons"
import { BookOpen } from "lucide-react"
import { guideKeyForTitle } from "@/lib/game-guides"
import { guideVisible } from "@/lib/game-guide-flag"
import Link from "next/link"
import { BackButton } from "@/components/ui/BackButton"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { MethodBadge } from "@/components/ui/MethodBadge"
import { ContentGrid } from "@/components/media/ContentGrid"
import { DualMetricsDisplay } from "@/components/media/DualMetricsDisplay"
import { WhatParentsNeedToKnow } from "@/components/media/WhatParentsNeedToKnow"
import { SensitiveWarnings } from "@/components/media/SensitiveWarnings"
import { ReviewsSection } from "@/components/media/ReviewsSection"
import { MediaPageClient } from "@/components/media/MediaPageClient"
import { WatchProvidersClient } from "@/components/media/WatchProvidersClient"
import { FamilyReactions } from "@/components/media/FamilyReactions"
import { FamilyFitHero } from "@/components/media/FamilyFitHero"
import { FicheDataProvider } from "@/components/media/FicheDataContext"
import { MediaDashboardBar } from "@/components/media/MediaDashboardBar"
import { FamilyQuickAnswer } from "@/components/media/FamilyQuickAnswer"
import { AccountChip } from "@/components/media/AccountChip"
import { ApercuSimilarMedia } from "@/components/home-v2/ApercuSimilarMedia"
import { AgeAlternativesGames } from "@/components/media/AgeAlternativesGames"

import { ReportCorrectionButton } from "@/components/media/ReportCorrectionButton"
import { PlatformIcons } from "@/components/media/PlatformIcons"
import { TalkToYourKids } from "@/components/media/TalkToYourKids"
import { GameInfoCard } from "@/components/media/GameInfoCard"
import { GameMetricsDisplay } from "@/components/media/GameMetricsDisplay"
import { AdminScreenshotsWrapper } from "@/components/media/AdminScreenshotsWrapper"
import { MediaHeroEditable } from "@/components/media/MediaHeroEditable"
import { BlurredPoster } from "@/components/media/BlurredPoster"
import { MediaV3Toggle } from "@/components/media-v3/MediaV3Toggle"
import { MediaDashboard } from "@/components/media-v3/MediaDashboard"
import { DashboardBreadcrumb } from "@/components/media-v3/DashboardBreadcrumb"
import { HomonymNotice } from "@/components/media/HomonymNotice"
import { NoelFicheLink } from "@/components/noel/NoelFicheLink"
import { MediaVersions } from "@/components/media/MediaVersions"
import { FicheBlogLink } from "@/components/blog/FicheBlogLink"
import { findHomonyms } from "@/lib/homonyms"
import { mediaV3Enabled } from "@/lib/media-v3-flag"
import { isAdmin } from "@/lib/auth"
import { getDashboardMedia } from "@/lib/media-dashboard-data"
import { buildAggregateRating } from "@/lib/aggregate-rating"
import { mediaTypeLabels, formatDateFr } from "@/lib/utils"
import { verifiedOfficialRatingLabel } from "@/lib/official-rating"
import { ficheAlternateNames } from "@/lib/regional-ratings"
import { QuebecRatingLine } from "@/components/media/QuebecRatingLine"
import { notFound, permanentRedirect } from "next/navigation"
import { parseMediaRouteId, toMediaRouteId } from "@/lib/media-route"
import { buildQuickAnswer } from "@/lib/quick-answer"
import { buildAgeRationale } from "@/lib/age-rationale"
import { buildPilotPegiFaq } from "@/lib/game-pilot-faq"
import { AGE_GUIDE_POST_SLUG, isBlogPostLive } from "@/lib/published-blog"
import { shouldHideContentAnalysis, isUnreleased, isUnreleasedStatus } from "@/lib/release-status"
import {
  getMovieDetails,
  getTVDetails,
  getImageUrl,
  ImageSize,
  getFrenchCertification,
  getDirector,
  getTVFrenchRating,
  mapCertificationToInternal,
} from "@/lib/tmdb"
import { getGameDetails, transformGame } from "@/lib/igdb"

interface MediaPageProps {
  params: Promise<{ id: string }>
}

import { fetchFromDatabase, isPureInteger, type DatabaseMediaItem } from "./media-data"

// Type label mapping for SEO
const typeLabels: Record<string, string> = {
  MOVIE: "Film",
  TV: "Série",
  GAME: "Jeu vidéo",
  BOOK: "Livre",
  APP: "Application",
  MANGA: "Manga",
}

const typeCategoryPaths: Record<string, { path: string; label: string }> = {
  MOVIE: { path: "/films", label: "Films" },
  TV: { path: "/series", label: "Séries" },
  GAME: { path: "/jeux", label: "Jeux vidéo" },
  BOOK: { path: "/livres", label: "Livres" },
  APP: { path: "/apps", label: "Applications" },
  MANGA: { path: "/mangas", label: "Mangas" },
}

// Generate dynamic metadata for SEO
export async function generateMetadata({ params }: MediaPageProps): Promise<Metadata> {
  const { id } = await params
  const { type, id: rawId } = parseMediaRouteId(id)

  const media = await fetchFromDatabase(rawId, type)
  if (!media) {
    return {
      title: "Média familial — avis par âge",
      description:
        "Découvrez les repères Totem Avisé pour choisir des films, séries, jeux et livres adaptés à votre famille.",
      alternates: { canonical: `/media/${id}` },
    }
  }

  // Canonical route id is always the normalized `<type>:<id>` form, so every
  // URL-encoding variant (movie:603 vs movie%3A603) resolves to ONE canonical
  // and Google stops reporting "duplicate without user-selected canonical".
  const routeId = toMediaRouteId(media.type, media.id)

  // Pre-release/provisional: the age is an estimate, so the SERP wording must
  // not assert a definitive verdict. See @/lib/release-status.
  const hide = shouldHideContentAnalysis({
    releaseDate: media.releaseDate,
    isProvisional: media.isProvisional,
    releaseStatus: media.releaseStatus,
  })

  // The striking-distance agent can set a `seoTitle` override that puts a
  // ranking keyword in the SERP <title> WITHOUT renaming the work (the H1,
  // cards and structured-data name all stay `media.title`). See seo-autofix.
  // `buildFicheTitle` carries the "âge" wording that every click-earning query
  // contains. It is the FLOOR: a hand-tuned `seoTitle` from the striking-
  // distance agent still wins where one exists — UNLESS the age it embeds no
  // longer matches the current verdict (seoTitleMatchesAge): a stale override
  // asserting "dès 6 ans" over an 8-ans fiche is self-healed back to the
  // default here, whatever wrote it. While the age is only an estimate, an
  // override stating it without « à confirmer » waits for the analysis
  // (storedSeoTitleUsable, 18 Dec 2026).
  const storedSeoTitle = media.seoTitle?.trim()
  const title =
    (storedSeoTitle && storedSeoTitleUsable(storedSeoTitle, media.expertAgeRec, hide)
      ? storedSeoTitle
      : null) ||
    buildFicheTitle({
      title: media.title,
      age: media.expertAgeRec,
      provisional: hide,
    })

  const typeLabel = typeLabels[media.type] || "Média"

  // Verdict first (answers « [titre] à partir de quel âge » in the SERP), then
  // the analysis' own reasons — the same ones the FAQ answer gives
  // (src/lib/fiche-reasons.ts) — instead of a plot summary. Provisional /
  // pre-release fiches say their age is an estimate (buildProvisionalDescription);
  // never-analysed fiches without an age keep the synopsis description.
  const analysis =
    !hide && media.hasContentAnalysis ? buildFicheReasons({ type: media.type, contentMetrics: media.contentMetrics }) : null
  // Growth test approved by Xavier on 11 Dec 2026: the description echoes the
  // searcher's question (« à partir de quel âge ? ») and, when another version
  // of the same work has a different age (Scrooge 1951 dès 8 / 2026 dès 12),
  // says so. Kill switch: FICHE_DESCRIPTION_QUESTION="false" (the question
  // only — the version contrast is a plain fact and stays). Since 18 Dec 2026
  // the same switch drives the question on estimate descriptions.
  const versionContrast =
    analysis && isKnownAge(media.expertAgeRec)
      ? pickVersionContrast(
          { title: media.title, type: media.type, age: media.expertAgeRec, releaseDate: media.releaseDate },
          await getEditorialClusterEntries(media.id),
        )
      : null
  const description = buildFicheDescription({
    age: media.expertAgeRec,
    provisional: hide,
    synopsis: media.synopsisFr,
    typeLabel,
    releaseDate: media.releaseDate,
    title: media.title,
    analysis,
    question: process.env.FICHE_DESCRIPTION_QUESTION !== "false",
    versionContrast,
  })

  const ogType = media.type === "MOVIE" ? "video.movie"
    : media.type === "TV" ? "video.tv_show"
    : "website"

  return {
    title,
    description,
    alternates: {
      canonical: `/media/${routeId}`,
      types: { "text/markdown": `/md/media/${routeId}` },
    },
    keywords: [
      ...frenchGenres(media.genres).slice(0, 5),
      typeLabel,
      "avis parents",
      // Cover the real query variants by rating system: games skew PEGI,
      // films/séries skew CSA + "parents guide".
      "à partir de quel âge",
      ...(media.type === "GAME"
        ? ["pegi", `${media.title} pegi`, "âge pour jouer"]
        : ["age minimum", "age conseillé", "parents guide"]),
      media.title,
    ],
    // OG/Twitter images come from the branded 1200×630 card at
    // ./opengraph-image.tsx (Next injects it automatically) — no explicit
    // `images` here, which would duplicate the tag with the raw portrait poster.
    openGraph: {
      title: `${title} | Totem Avisé`,
      description,
      type: ogType as "video.movie" | "video.tv_show" | "website",
      locale: "fr_FR",
      siteName: "Totem Avisé",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  }
}

// Build JSON-LD structured data for a media item.
// `hideContentAnalysis` = pre-release/provisional: we suppress the
// AggregateRating (a rating on an unwatched title reads like a full "avis")
// and keep the FAQ answer an honest estimate.
// `withPilotPegiFaq` = the V3 dashboard body is rendered — the only body that
// shows the PEGI comparison, so the only one whose FAQ may carry it.
function buildJsonLd(
  media: DatabaseMediaItem,
  routeId: string,
  hideContentAnalysis: boolean,
  withPilotPegiFaq = false,
) {
  const baseUrl = "https://totemavise.com"
  const pageUrl = `${baseUrl}/media/${routeId}`
  const category = typeCategoryPaths[media.type]

  // Breadcrumb
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: baseUrl },
      ...(category ? [{ "@type": "ListItem", position: 2, name: category.label, item: `${baseUrl}${category.path}` }] : []),
      { "@type": "ListItem", position: category ? 3 : 2, name: media.title, item: pageUrl },
    ],
  }

  // AggregateRating: our families' own star ratings only, and only once there
  // are enough of them — never a third-party (TMDB/IGDB) score, which Google's
  // review-snippet guidelines forbid. Omitted otherwise. See @/lib/aggregate-rating.
  const aggregateRating = buildAggregateRating({
    reviewCount: media.reviewCount ?? 0,
    averageRating: media.reviewAvgRating ?? null,
    hideContentAnalysis,
  })

  // Totem's recommended age as a schema.org age range ("10-" = 10 and up,
  // "0-" = « Tous publics »). Omitted for hidden/provisional analyses — we
  // don't assert unconfirmed ages to machines any more than to humans.
  const typicalAgeRange = ficheTypicalAgeRange({ age: media.expertAgeRec, provisional: hideContentAnalysis })
  // Official rating for machines: CNC / PEGI codes only. A raw certification
  // copied at import (« 16 », « U », « NR ») is never published as one.
  const contentRating = verifiedOfficialRatingLabel(media.officialRating, media.type)
  // Other names of the work: the original title and, on films, the Québec
  // title (« Origine » for Inception) — so a search on either finds the fiche.
  const alternateName = ficheAlternateNames(media.title, media.originalTitle, media.quebecRating?.title)

  // Main entity based on type
  let mainEntity: Record<string, unknown>

  switch (media.type) {
    case "MOVIE":
      mainEntity = {
        "@context": "https://schema.org",
        "@type": "Movie",
        name: media.title,
        ...(alternateName && { alternateName }),
        description: media.synopsisFr || undefined,
        ...(media.posterUrl && media.posterUrl !== "/placeholder-poster.jpg" && { image: media.posterUrl }),
        url: pageUrl,
        inLanguage: "fr",
        ...(media.releaseDate && { datePublished: media.releaseDate }),
        ...(media.contentUpdatedAt && { dateModified: media.contentUpdatedAt }),
        ...(media.director && { director: { "@type": "Person", name: media.director } }),
        ...(media.genres.length > 0 && { genre: frenchGenres(media.genres) }),
        ...(contentRating && { contentRating }),
        // Totem's own verdict, machine-readable — the answer to "à partir de
        // quel âge", which is the query family these pages rank on.
        ...(typicalAgeRange && { typicalAgeRange }),
        ...(media.duration && { duration: `PT${media.duration}M` }),
        ...(aggregateRating && { aggregateRating }),
      }
      break
    case "TV":
      mainEntity = {
        "@context": "https://schema.org",
        "@type": "TVSeries",
        name: media.title,
        ...(alternateName && { alternateName }),
        description: media.synopsisFr || undefined,
        ...(media.posterUrl && media.posterUrl !== "/placeholder-poster.jpg" && { image: media.posterUrl }),
        url: pageUrl,
        inLanguage: "fr",
        ...(media.releaseDate && { datePublished: media.releaseDate }),
        ...(media.contentUpdatedAt && { dateModified: media.contentUpdatedAt }),
        ...(media.genres.length > 0 && { genre: frenchGenres(media.genres) }),
        ...(contentRating && { contentRating }),
        ...(typicalAgeRange && { typicalAgeRange }),
        ...(media.numberOfSeasons && { numberOfSeasons: media.numberOfSeasons }),
        ...(aggregateRating && { aggregateRating }),
      }
      break
    case "GAME":
      mainEntity = {
        "@context": "https://schema.org",
        "@type": "VideoGame",
        name: media.title,
        ...(alternateName && { alternateName }),
        description: media.synopsisFr || undefined,
        ...(media.posterUrl && media.posterUrl !== "/placeholder-poster.jpg" && { image: media.posterUrl }),
        url: pageUrl,
        inLanguage: "fr",
        ...(media.releaseDate && { datePublished: media.releaseDate }),
        ...(media.contentUpdatedAt && { dateModified: media.contentUpdatedAt }),
        ...(media.genres.length > 0 && { genre: frenchGenres(media.genres) }),
        ...(media.platforms.length > 0 && { gamePlatform: media.platforms }),
        ...(contentRating && { contentRating }),
        ...(typicalAgeRange && { typicalAgeRange }),
        ...(aggregateRating && { aggregateRating }),
      }
      break
    case "BOOK":
      mainEntity = {
        "@context": "https://schema.org",
        "@type": "Book",
        name: media.title,
        ...(alternateName && { alternateName }),
        description: media.synopsisFr || undefined,
        ...(media.posterUrl && media.posterUrl !== "/placeholder-poster.jpg" && { image: media.posterUrl }),
        url: pageUrl,
        inLanguage: "fr",
        ...(media.releaseDate && { datePublished: media.releaseDate }),
        ...(media.contentUpdatedAt && { dateModified: media.contentUpdatedAt }),
        ...(media.genres.length > 0 && { genre: frenchGenres(media.genres) }),
        ...(aggregateRating && { aggregateRating }),
      }
      break
    default:
      mainEntity = {
        "@context": "https://schema.org",
        "@type": "CreativeWork",
        name: media.title,
        description: media.synopsisFr || undefined,
        url: pageUrl,
      }
  }

  // FAQPage — answers the dominant "[titre] à partir de quel âge ?" intent
  // with the SAME wording as the on-page "Réponse rapide" (single source via
  // buildQuickAnswer). For pre-release/provisional titles the answer stays an
  // honest age estimate with zero content claims (hideContentAnalysis).
  const qa = buildQuickAnswer({ ...media, hideContentAnalysis })
  // Second Q&A: the age RATIONALE ("pourquoi cet âge ?"). Same wording as the
  // on-page "Pourquoi cet âge ?" panel (single source via buildAgeRationale),
  // so answer engines can cite the reasoning, not just the number.
  const rationale = buildAgeRationale({ ...media, hideContentAnalysis })
  // Third Q&A, TREATED game-pilot fiches only (src/lib/game-pilot-faq.ts):
  // the PEGI comparison sentence shown under « Pourquoi cet âge ? ».
  const pegiFaq = withPilotPegiFaq ? buildPilotPegiFaq({ ...media, hideContentAnalysis }) : null
  const faqPage = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: qa.question,
        acceptedAnswer: { "@type": "Answer", text: qa.answer },
      },
      ...(rationale.show && rationale.faqQuestion
        ? [
            {
              "@type": "Question",
              name: rationale.faqQuestion,
              acceptedAnswer: { "@type": "Answer", text: rationale.plainText },
            },
          ]
        : []),
      ...(pegiFaq
        ? [
            {
              "@type": "Question",
              name: pegiFaq.question,
              acceptedAnswer: { "@type": "Answer", text: pegiFaq.answer },
            },
          ]
        : []),
    ],
  }

  return { breadcrumb, mainEntity, faqPage }
}

// Single source for the three JSON-LD scripts — both the dashboard and the
// classic body must emit identical structured data.
function MediaJsonLd({ data }: { data: ReturnType<typeof buildJsonLd> }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data.breadcrumb) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data.mainEntity) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data.faqPage) }}
      />
    </>
  )
}

export default async function MediaPage({ params }: MediaPageProps) {
  const { id } = await params
  const { type, id: rawId } = parseMediaRouteId(id)

  let media: DatabaseMediaItem | null = null
  let source: "external" | "database" | null = null
  let dbId: string | null = null // Track actual database UUID for reactions

  // First, try to fetch from database (works with UUID or external IDs)
  // Pass expectedType to enforce type matching and prevent cross-type collisions
  media = await fetchFromDatabase(rawId, type)
  if (media) {
    source = "database"
    dbId = media.id // This is the actual database UUID

    // SEO: 301 redirect non-canonical URLs to the canonical form
    // 1. Unprefixed URLs → add type prefix
    // 2. TMDB/IGDB numeric IDs → redirect to UUID
    // 3. UUID prefixes → redirect to full UUID
    const canonicalId = toMediaRouteId(media.type, media.id)
    let decodedId = id
    try {
      decodedId = decodeURIComponent(id)
    } catch { /* keep original */ }

    if (decodedId !== canonicalId) {
      permanentRedirect(`/media/${canonicalId}`)
    }
  }

  // Not in the database: with a type prefix, try the external APIs — only for
  // a pure-integer rawId (not a truncated UUID or hex string). Anything else
  // is a 404 below, never a demo fiche.
  if (!media && type && isPureInteger(rawId)) {
    source = "external"
    try {
      if (type === "MOVIE") {
        const movieId = parseInt(rawId, 10)
        if (Number.isNaN(movieId)) throw new Error("Invalid movie id")
        const movie = await getMovieDetails(movieId)
        const certification = getFrenchCertification(movie.release_dates)
        const director = getDirector(movie.credits)
        media = {
          id: movie.id.toString(),
          title: movie.title,
          originalTitle: movie.original_title,
          type: "MOVIE",
          releaseDate: movie.release_date || null,
          posterUrl: getImageUrl(movie.poster_path, ImageSize.poster.large),
          synopsisFr: movie.overview || null,
          officialRating: mapCertificationToInternal(certification),
          expertAgeRec: null,
          communityAgeRec: null,
          duration: movie.runtime || undefined,
          director: director || undefined,
          genres: movie.genres.map((g) => g.name),
          platforms: [],
          topics: [],
          contentMetrics: {
            violence: 0,
            sexNudity: 0,
            language: 0,
            consumerism: 0,
            substanceUse: 0,
            positiveMessages: 0,
            roleModels: 0,
            whatParentsNeedToKnow: [],
          },
          reviews: [],
        }
      } else if (type === "TV") {
        const tvId = parseInt(rawId, 10)
        if (Number.isNaN(tvId)) throw new Error("Invalid tv id")
        const show = await getTVDetails(tvId)
        const rating = getTVFrenchRating(show.content_ratings)
        media = {
          id: show.id.toString(),
          title: show.name,
          originalTitle: show.original_name,
          type: "TV",
          releaseDate: show.first_air_date || null,
          posterUrl: getImageUrl(show.poster_path, ImageSize.poster.large),
          synopsisFr: show.overview || null,
          officialRating: mapCertificationToInternal(rating),
          expertAgeRec: null,
          communityAgeRec: null,
          duration: show.episode_run_time?.[0] || undefined,
          genres: show.genres.map((g) => g.name),
          platforms: show.networks?.map((n) => n.name) || [],
          topics: [],
          contentMetrics: {
            violence: 0,
            sexNudity: 0,
            language: 0,
            consumerism: 0,
            substanceUse: 0,
            positiveMessages: 0,
            roleModels: 0,
            whatParentsNeedToKnow: [],
          },
          reviews: [],
        }
      } else if (type === "GAME") {
        const gameId = parseInt(rawId, 10)
        if (Number.isNaN(gameId)) throw new Error("Invalid game id")
        const game = await getGameDetails(gameId)
        if (!game) throw new Error("Game not found")
        const g = transformGame(game)
        media = {
          id: g.id,
          title: g.title,
          type: "GAME",
          releaseDate: g.releaseDate,
          posterUrl: g.posterUrl,
          synopsisFr: g.synopsisFr,
          officialRating: g.officialRating,
          pegiDescriptors: g.pegiDescriptors ?? [],
          expertAgeRec: g.expertAgeRec,
          communityAgeRec: null,
          director: g.developer || undefined,
          genres: g.genres,
          platforms: g.platforms,
          topics: g.themes,
          gameModes: g.gameModes,
          contentMetrics: {
            violence: 0,
            sexNudity: 0,
            language: 0,
            consumerism: 0,
            substanceUse: 0,
            positiveMessages: 0,
            roleModels: 0,
            whatParentsNeedToKnow: [],
          },
          reviews: [],
        }
      } else {
        // Books and apps aren't part of the catalogue: no live lookup, which
        // would spend third-party API quota on an anonymous request.
        media = null
      }
    } catch {
      media = null
    }
  }

  if (!media) {
    notFound()
  }

  // Watch providers and trailer are now fetched client-side via /api/media/[id]/extras
  // This eliminates the 1-5s TMDB blocking from server render

  // Most admin state is resolved client-side (useSession) inside the widgets.
  // This route is dynamic anyway (dynamic [id] segment + the root layout's
  // auth()), so the one server-side isAdmin() read below — gating the V3
  // dashboard body — is free; `revalidate` here was already inert.

  // Pre-release / provisional fiches: we have NOT evaluated the title, so
  // every content-analysis surface (réponse rapide, metric bars, parent
  // prompts, AggregateRating, content JSON-LD) must stay silent — only the
  // age estimate (badged "à confirmer") shows. See @/lib/release-status.
  const hideContentAnalysis = shouldHideContentAnalysis({
    releaseDate: media.releaseDate,
    isProvisional: media.isProvisional,
    releaseStatus: media.releaseStatus,
  })

  // Games only, and only when a guide has actually been written for this
  // title. Admin-gated behind the same flag as the guide pages themselves, so
  // the button never points at a 404 for the public.
  const matchedGuideKey = media.type === "GAME" ? guideKeyForTitle(media.title) : null
  const guideKey =
    matchedGuideKey && guideVisible(matchedGuideKey, await isAdmin()) ? matchedGuideKey : null

  // Film fiches: « Comment lire cet âge ? » from the age block to the blog
  // article (draft 12) — only once that post is live, never a dead link.
  const ageGuideHref =
    media.type === "MOVIE" && (await isBlogPostLive(AGE_GUIDE_POST_SLUG))
      ? `/blog/${AGE_GUIDE_POST_SLUG}`
      : null

  // JSON-LD structured data
  const jsonLd = buildJsonLd(media, toMediaRouteId(media.type, media.id), hideContentAnalysis)
  const quickAnswer = buildQuickAnswer({ ...media, hideContentAnalysis })
  // "Pourquoi cet âge ?" rationale — shown on hover/focus of the age badge in
  // the hero (MediaHeroEditable) and mirrored into the FAQ JSON-LD so answer
  // engines can cite the reasoning. Single source: buildAgeRationale.
  const ageRationale = buildAgeRationale({ ...media, hideContentAnalysis })

  // ===== V3 dashboard as the public fiche — same URL, same metadata/JSON-LD,
  // new body. Admins get it now (real-URL preview); everyone once
  // MEDIA_V3_PUBLIC flips on (mediaV3Enabled = flag || isAdmin). Reading auth
  // here is free: this route is already dynamic (dynamic [id] segment + the
  // root layout's auth()), so there is no ISR to lose. Movies, TV and games
  // only — books/manga and off-catalog titles keep the classic body below.
  const wantsDashboard =
    source === "database" &&
    dbId !== null &&
    (media.type === "MOVIE" || media.type === "TV" || media.type === "GAME") &&
    mediaV3Enabled(await isAdmin())

  // « Ne pas confondre » — same-type works sharing this exact title (catalogue
  // fiches only). One cheap query; an error just hides the notice.
  const homonyms =
    source === "database" && dbId ? await findHomonyms({ id: dbId, type: media.type, title: media.title }) : []
  const releaseYear = media.releaseDate ? new Date(media.releaseDate).getUTCFullYear() : null
  const homonymNotice = (
    <HomonymNotice homonyms={homonyms} type={media.type} year={Number.isFinite(releaseYear) ? releaseYear : null} />
  )

  if (wantsDashboard) {
    const dash = await getDashboardMedia(rawId)
    if (dash) {
      return (
        <>
          {/* Same JSON-LD, plus the pilot PEGI Q&A — the dashboard shows that
              sentence only when the content analysis exists (dash.metrics). */}
          <MediaJsonLd
            data={buildJsonLd(media, toMediaRouteId(media.type, media.id), hideContentAnalysis, dash.metrics != null)}
          />
          <FicheDataProvider mediaId={dash.id} mediaType={dash.type}>
            <MediaDashboard
              media={dash}
              dbId={dash.id}
              hideAnalysis={hideContentAnalysis}
              quickAnswer={{ question: quickAnswer.question, answer: quickAnswer.answer }}
              breadcrumb={
                <>
                  <DashboardBreadcrumb type={dash.type} title={dash.title} />
                  {homonymNotice}
                </>
              }
              guideKey={guideKey}
              ageGuideHref={ageGuideHref}
              quebecRating={media.quebecRating ?? null}
              versionsBlock={
                <Suspense fallback={null}>
                  <MediaVersions mediaId={dash.id} title={dash.title} variant="v3" className="mb-[13px]" />
                </Suspense>
              }
              blogLink={
                <Suspense fallback={null}>
                  <FicheBlogLink
                    mediaId={dash.id}
                    media={{
                      type: dash.type,
                      title: dash.title,
                      genres: dash.genres,
                      expertAgeRec: dash.expertAgeRec,
                      sensitiveWarnings: hideContentAnalysis ? [] : dash.metrics?.sensitiveWarnings,
                      enrichmentConfidence: dash.metrics?.enrichmentConfidence,
                      toneTags: hideContentAnalysis ? [] : dash.metrics?.toneTags,
                    }}
                    ageGuideHref={ageGuideHref}
                    variant="v3"
                    className="mb-[13px] block"
                  />
                </Suspense>
              }
              seasonalLink={
                <Suspense fallback={null}>
                  <NoelFicheLink
                    mediaId={dash.id}
                    type={dash.type}
                    title={dash.title}
                    genres={dash.genres}
                    topics={dash.topics}
                    variant="v3"
                    className="mt-[13px]"
                  />
                </Suspense>
              }
            />
          </FicheDataProvider>
        </>
      )
    }
  }

  // Shared white-card styling for the warm page (cards float on the cream bg).
  const warmCard = {
    background: "var(--color-warm-card)",
    border: "1px solid var(--color-warm-line)",
    boxShadow: "0 1px 2px rgba(58,46,34,.05), 0 14px 34px -18px rgba(58,46,34,.18)",
  } as const

  // Not-yet-released: surface "Au cinéma / Sortie le {date}" in the bar.
  const isUpcoming = isUnreleased(media.releaseDate) || isUnreleasedStatus(media.releaseStatus)
  const releaseDateLabel = media.releaseDate ? formatDateFr(media.releaseDate) : null

  // "Vous l'avez vu ?" — phrased per media type so it reads naturally.
  const seenQuestion =
    media.type === "GAME"
      ? "Vous y avez joué ?"
      : media.type === "BOOK" || media.type === "MANGA"
        ? "Vous l'avez lu ?"
        : "Vous l'avez vu ?"

  // Every review on the fiche, not just the 10 loaded for display — the same
  // total the JSON-LD AggregateRating declares.
  const familyReviewCount = media.reviewCount ?? media.reviews.length

  return (
    <div className="min-h-screen" style={{ background: "var(--color-warm-bg)" }}>
      {/* JSON-LD Structured Data */}
      <MediaJsonLd data={jsonLd} />

      <FicheDataProvider mediaId={dbId} mediaType={media.type}>
        {/* Collapsing summary bar — slides in once the hero scrolls behind
            the header (fixed overlay, no layout shift). */}
        <MediaDashboardBar
          mediaId={dbId}
          mediaType={media.type}
          title={media.title}
          posterUrl={media.posterUrl}
          expertAgeRec={media.expertAgeRec}
          isProvisional={media.isProvisional}
          hideContentAnalysis={hideContentAnalysis}
          releaseDateLabel={releaseDateLabel}
          director={media.director || null}
          isUpcoming={isUpcoming}
        />

      {/* ===== HERO — verdict-first horizontal card on a warm wash ===== */}
      <section id="fiche-hero" className="relative" style={{ background: "var(--color-warm-bg)" }}>
        {/* Decorative warm wash at the top. Replaces the old per-hero blurred
            backdrop: the redesign favours a clean, contained hero card. The
            poster's own sensitivity blur (BlurredPoster) is unchanged. */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-72"
          style={{
            background:
              "linear-gradient(180deg, rgba(209, 106, 74, 0.08) 0%, transparent 70%)",
          }}
        />

        <div className="container mx-auto px-4 pt-6 pb-10 relative">
          <BackButton className="mb-5" />
          {homonymNotice}

          <div
            className="rounded-2xl p-5 sm:p-6 lg:p-7"
            style={{
              ...warmCard,
              boxShadow:
                "0 1px 2px rgba(58,46,34,.05), 0 18px 40px -22px rgba(58,46,34,.28)",
            }}
          >
            {/* poster · main · family panel — collapses to 2-col then stacked */}
            <div className="grid gap-6 lg:gap-7 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[210px_minmax(0,1fr)_320px] lg:items-start">
              {/* Poster */}
              <div className="mx-auto w-40 sm:w-48 lg:mx-0 lg:w-full">
                <div
                  className="relative aspect-[2/3] rounded-xl overflow-hidden"
                  style={{ boxShadow: "0 18px 36px rgba(0,0,0,0.16)" }}
                >
                  <BlurredPoster
                    src={media.posterUrl}
                    alt={media.title}
                    expertAgeRec={media.expertAgeRec}
                    violenceScore={media.contentMetrics?.violence}
                    mediaType={media.type}
                    genres={media.genres}
                    sizes="(max-width: 640px) 160px, (max-width: 1024px) 192px, 210px"
                    priority
                  />
                </div>
              </div>

              {/* Main column */}
              <div className="min-w-0" style={{ color: "var(--color-warm-ink)" }}>
                <MediaHeroEditable
                  mediaId={media.id}
                  type={media.type}
                  officialRating={media.officialRating}
                  title={media.title}
                  synopsisFr={media.synopsisFr}
                  expertAgeRec={media.expertAgeRec}
                  genres={media.genres}
                  director={media.director || null}
                  duration={media.duration || null}
                  releaseDate={media.releaseDate}
                  originalTitle={media.originalTitle || null}
                  reviews={media.reviews}
                  isProvisional={media.isProvisional}
                  ageRationale={ageRationale}
                  ageGuideHref={ageGuideHref}
                  regionalNote={media.quebecRating ? <QuebecRatingLine view={media.quebecRating} variant="classic" /> : null}
                />

                {/* Platforms for games */}
                {media.type === "GAME" && media.platforms.length > 0 && (
                  <div className="mt-1 mb-2">
                    <PlatformIcons platforms={media.platforms} variant="hero" />
                  </div>
                )}

                {/* "Guide parents" — the entry point for a parent who does not
                    know the game at all. Sits above the watch/action row and
                    below the age verdict, so it reads as "still lost? start
                    here" rather than competing with the verdict itself.
                    Deliberately NOT styled as the primary CTA: the signup hook
                    is the conversion path, this is discovery that feeds it. */}
                {guideKey && (
                  <Link
                    href={`/jeux/guide/${guideKey}`}
                    className="mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition-opacity hover:opacity-90"
                    style={{ background: "var(--gold, #D89B2A)", color: "#23201C" }}
                  >
                    <BookOpen className="h-4 w-4" />
                    Guide parents : comprendre {media.title}
                  </Link>
                )}

                {/* Où le regarder + bande-annonce — loaded client-side */}
                <WatchProvidersClient mediaId={dbId} mediaType={media.type} className="mt-4" />

                {/* Favori · à voir · avis */}
                <div className="mt-4">
                  <MediaPageClient mediaId={media.id} mediaTitle={media.title} showActions={!!dbId} />
                </div>
              </div>

              {/* Family panel — "Repères pour ma famille". Hidden pre-release:
                  the fit verdict leans on content we haven't evaluated yet.
                  Spans full width on lg (2-col), own column on xl (3-col). */}
              {dbId && !hideContentAnalysis && (
                <div className="lg:col-span-2 xl:col-span-1">
                  <FamilyFitHero mediaId={dbId} />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===== CONTENT — single full-width column of cards ===== */}
      <div className="container mx-auto px-4 pb-16">
        <div className="flex flex-col gap-5 lg:gap-6">
          {/* Réponse rapide — generic answer (kept in the DOM as the FAQ
              rich-result source) + the personalized "Adapté à ma famille ?"
              companion when logged in (collapses to full width otherwise). */}
          <div className="rounded-2xl p-5 sm:p-6" style={warmCard}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <p
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--color-warm-accent)" }}
              >
                Réponse rapide
              </p>
              <AccountChip />
            </div>
            <div className="flex flex-col md:flex-row gap-4">
              <div
                className="flex-1 rounded-xl p-4"
                style={{ background: "var(--color-warm-card)", border: "1px solid var(--color-warm-line)" }}
              >
                <h2
                  className="font-serif text-lg sm:text-xl font-medium mb-1"
                  style={{ color: "var(--color-warm-ink)", letterSpacing: "-0.02em" }}
                >
                  {quickAnswer.question}
                </h2>
                <p className="text-xs mb-2" style={{ color: "var(--color-warm-ink2)" }}>
                  Réponse générale
                </p>
                <p className="text-sm leading-relaxed" style={{ color: "var(--color-warm-ink2)" }}>
                  {quickAnswer.answer}
                </p>
              </div>
              {dbId && !hideContentAnalysis && <FamilyQuickAnswer mediaId={dbId} />}
            </div>
          </div>

          {hideContentAnalysis ? (
            /* Pas encore sorti / fiche provisoire : aucune évaluation de
               contenu inventée. On reste factuel et honnête, l'âge affiché
               est une estimation à confirmer. */
            <div className="rounded-2xl p-5 sm:p-6" style={warmCard}>
              <p
                className="text-[11px] font-semibold uppercase tracking-wide mb-1"
                style={{ color: "var(--color-warm-accent)" }}
              >
                À venir
              </p>
              <h2
                className="font-serif text-lg font-medium mb-2"
                style={{ color: "var(--color-warm-ink)", letterSpacing: "-0.02em" }}
              >
                {media.releaseDate
                  ? `Sortie prévue le ${formatDateFr(media.releaseDate)}`
                  : "Pas encore sorti"}
              </h2>
              <p className="text-sm leading-relaxed" style={{ color: "var(--color-warm-ink2)" }}>
                {`Ce ${mediaTypeLabels[media.type]?.toLowerCase() || "contenu"} n'est pas encore sorti. `}
                {media.expertAgeRec
                  ? `L'âge indiqué (dès ${media.expertAgeRec} ans) est une estimation à confirmer. `
                  : ""}
                {"L'évaluation détaillée du contenu (violence, langage, messages…) sera publiée après sa sortie, une fois le titre visionné."}
              </p>
            </div>
          ) : (
            <>
              {/* Ce que les parents doivent savoir */}
              <WhatParentsNeedToKnow items={media.contentMetrics.whatParentsNeedToKnow} />

              {/* Ce qui peut marquer — jeux inclus quand l'enrichissement est fiable */}
              {(media.contentMetrics.enrichmentConfidence ?? 0) >= 0.6 && (
                <SensitiveWarnings items={media.contentMetrics.sensitiveWarnings ?? []} mediaId={dbId} />
              )}

              {/* Talk to Your Kids — actuellement désactivé (rend null). */}
              <TalkToYourKids
                title={media.title}
                type={media.type}
                metrics={media.contentMetrics}
                genres={media.genres}
                topics={media.topics}
              />

              {/* Évaluation du contenu :
                  - jeux        → GameInfoCard
                  - en base     → DualMetricsDisplay (Totem vs Communauté)
                  - hors base   → ContentGrid (analyse seule, pas de communauté) */}
              {media.type === "GAME" ? (
                <>
                  <GameInfoCard
                    platforms={media.platforms}
                    genres={media.genres}
                    gameModes={"gameModes" in media ? (media as DatabaseMediaItem).gameModes : undefined}
                    topics={media.topics}
                    consumerism={media.contentMetrics.consumerism}
                    officialRating={media.officialRating}
                    pegiDescriptors={"pegiDescriptors" in media ? (media as DatabaseMediaItem).pegiDescriptors : []}
                    expertAgeRec={media.expertAgeRec}
                  />
                  <GameMetricsDisplay
                    expertMetrics={media.contentMetrics}
                    topics={media.topics}
                  />
                </>
              ) : dbId ? (
                <DualMetricsDisplay
                  mediaId={dbId}
                  mediaTitle={media.title}
                  expertMetrics={media.contentMetrics}
                  topics={media.topics}
                />
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Analyse du contenu</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ContentGrid metrics={media.contentMetrics} topics={media.topics} />
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {/* À lire aussi — one blog article chosen for this fiche (@/lib/blog-links),
              under the age / analysis block, streamed: off the LCP path. */}
          {dbId && (
            <Suspense fallback={null}>
              <FicheBlogLink
                mediaId={dbId}
                media={{
                  type: media.type,
                  title: media.title,
                  genres: media.genres,
                  expertAgeRec: media.expertAgeRec,
                  sensitiveWarnings: hideContentAnalysis ? [] : media.contentMetrics.sensitiveWarnings,
                  enrichmentConfidence: media.contentMetrics.enrichmentConfidence,
                  toneTags: hideContentAnalysis ? [] : media.toneTags,
                }}
                ageGuideHref={ageGuideHref}
              />
            </Suspense>
          )}

          {/* ===== Contribution zone — réactions famille + avis ===== */}
          {dbId && (
            <>
              <div className="pt-3">
                <h2
                  className="font-serif text-xl sm:text-2xl font-medium"
                  style={{ color: "var(--color-warm-ink)", letterSpacing: "-0.02em" }}
                >
                  {seenQuestion}
                </h2>
                <p className="text-sm mt-1 max-w-xl" style={{ color: "var(--color-warm-ink2)" }}>
                  Partagez les réactions de votre famille et votre avis — vous aiderez les autres parents à décider.
                </p>
              </div>
              <FamilyReactions mediaId={dbId} mediaTitle={media.title} mediaType={media.type} />
            </>
          )}

          {/* Avis des familles — standalone (Détails tab removed: type/date/
              durée/réalisateur already live in the hero). */}
          <div>
            <h2
              className="font-serif text-xl sm:text-2xl font-medium mb-4"
              style={{ color: "var(--color-warm-ink)", letterSpacing: "-0.01em" }}
            >
              Avis des familles{familyReviewCount > 0 ? ` (${familyReviewCount})` : ""}
            </h2>
            <ReviewsSection
              reviews={media.reviews}
              mediaId={dbId ?? undefined}
              mediaTitle={media.title}
            />
          </div>

          {/* Fiche technique — only facts not already shown in the hero:
              auto-detected themes + manga format. */}
          {(media.topics.length > 0 ||
            (media.type === "MANGA" &&
              (media.volumeCount || media.chapterCount || media.demographic || media.status))) && (
            <div className="rounded-2xl p-5 sm:p-6" style={warmCard}>
              <h2
                className="font-serif text-xl sm:text-2xl font-medium mb-4"
                style={{ color: "var(--color-warm-ink)", letterSpacing: "-0.01em" }}
              >
                {media.type === "MANGA" &&
                (media.volumeCount || media.chapterCount || media.demographic || media.status)
                  ? "Fiche technique"
                  : "Thèmes"}
              </h2>

              {media.type === "MANGA" &&
                (media.volumeCount || media.chapterCount || media.demographic || media.status) && (
                  <div className="grid sm:grid-cols-2 gap-4 mb-4">
                    {(media.volumeCount || media.chapterCount) && (
                      <div>
                        <h4 className="text-xs font-semibold mb-1 uppercase tracking-wide" style={{ color: "var(--color-warm-ink2)" }}>
                          Volumes
                        </h4>
                        <p className="font-medium" style={{ color: "var(--color-warm-ink)" }}>
                          {media.volumeCount
                            ? `${media.volumeCount} tome${media.volumeCount > 1 ? "s" : ""}`
                            : `${media.chapterCount} chapitres`}
                        </p>
                      </div>
                    )}
                    {media.demographic && (
                      <div>
                        <h4 className="text-xs font-semibold mb-1 uppercase tracking-wide" style={{ color: "var(--color-warm-ink2)" }}>
                          Public cible
                        </h4>
                        <p className="font-medium capitalize" style={{ color: "var(--color-warm-ink)" }}>
                          {media.demographic}
                        </p>
                      </div>
                    )}
                    {media.status && (
                      <div>
                        <h4 className="text-xs font-semibold mb-1 uppercase tracking-wide" style={{ color: "var(--color-warm-ink2)" }}>
                          Statut
                        </h4>
                        <p className="font-medium" style={{ color: "var(--color-warm-ink)" }}>
                          {media.status === "ongoing"
                            ? "En cours"
                            : media.status === "completed"
                              ? "Terminé"
                              : media.status === "hiatus"
                                ? "Pause"
                                : media.status}
                        </p>
                      </div>
                    )}
                  </div>
                )}

              {media.topics.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <h4 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--color-warm-ink2)" }}>
                      Thèmes
                    </h4>
                    <MethodBadge
                      iconOnly
                      size="xs"
                      anchor="themes-detectes"
                      label="Détectés automatiquement"
                      description="Les thèmes sont détectés automatiquement à partir du contenu (synopsis, classifications, genres). Ils sont indicatifs et peuvent être affinés par les signalements de la communauté."
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {media.topics.map((topic) => (
                      <span
                        key={topic}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
                        style={{ background: "var(--color-warm-bg2)", color: "var(--color-warm-ink)" }}
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Captures d'écran — renders its own section heading */}
          {media.screenshots && media.screenshots.length > 0 && (
            <AdminScreenshotsWrapper
              screenshots={media.screenshots}
              title={media.title}
            />
          )}

          {/* Autres versions et suites — editorial clusters (remakes, suites),
              every entry with its own age; hidden when there are none. */}
          {dbId && (
            <Suspense fallback={null}>
              <MediaVersions mediaId={dbId} title={media.title} />
            </Suspense>
          )}

          {/* Dans le même genre — streamed via Suspense to avoid blocking render */}
          {dbId && (
            <Suspense fallback={
              <div className="rounded-2xl p-5 sm:p-6 animate-pulse" style={warmCard}>
                <div className="h-6 w-48 rounded mb-4" style={{ background: "var(--color-warm-bg2)" }} />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-[2/3] rounded-lg"
                      style={{ background: "var(--color-warm-placeholder)" }}
                    />
                  ))}
                </div>
              </div>
            }>
              <div className="rounded-2xl p-5 sm:p-6" style={warmCard}>
                <h2
                  className="font-serif text-xl md:text-2xl font-medium mb-4"
                  style={{ color: "var(--color-warm-ink)", letterSpacing: "-0.02em" }}
                >
                  Titres{" "}
                  <em className="italic" style={{ color: "var(--color-warm-accent)" }}>
                    similaires
                  </em>
                </h2>
                <ApercuSimilarMedia
                  mediaId={dbId}
                  mediaType={media.type}
                  genres={media.genres}
                  topics={media.topics}
                  serifClass="font-serif"
                />
              </div>
            </Suspense>
          )}

          {/* Noël en famille — in season only (Nov–Dec), Christmas films/series
              and gift-list games. Low on the page, streamed: off the LCP path. */}
          {dbId && (
            <Suspense fallback={null}>
              <NoelFicheLink
                mediaId={dbId}
                type={media.type}
                title={media.title}
                genres={media.genres}
                topics={media.topics}
              />
            </Suspense>
          )}

          {/* Alternatives plus jeunes — mature game fiches only, streamed */}
          {dbId && media.type === "GAME" && media.expertAgeRec != null && media.expertAgeRec >= 14 && (
            <Suspense fallback={null}>
              <AgeAlternativesGames
                mediaId={dbId}
                title={media.title}
                genres={media.genres}
                topics={media.topics}
                currentAge={media.expertAgeRec}
              />
            </Suspense>
          )}

          {/* Signaler une correction */}
          {dbId && (
            <div className="flex justify-center pt-2">
              <ReportCorrectionButton mediaId={dbId} mediaTitle={media.title} />
            </div>
          )}

        </div>
      </div>

      {/* Admin-only: jump to the V3 scoreboard dashboard preview. Self-hides
          for non-admins, so it's safe on this public/ISR page. */}
      <MediaV3Toggle variant="classic" routeId={toMediaRouteId(media.type, media.id)} />
      </FicheDataProvider>
    </div>
  )
}


