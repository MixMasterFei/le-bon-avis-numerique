import type { Metadata } from "next"
import dynamicImport from "next/dynamic"
import { permanentRedirect, notFound } from "next/navigation"
import { parseCataloguePage } from "@/lib/pagination"
import { fetchSeries, countAnalyzedMedia } from "@/lib/media-queries"
import { auth } from "@/lib/auth"
import { v2Enabled } from "@/lib/v2-flag"
import { prisma } from "@/lib/prisma"
import { getMemberAge } from "@/lib/age-utils"
import { ApercuFilmsList } from "@/components/home-v2/ApercuFilmsList"
import { runSmartFilter } from "@/lib/smart-filter"

// Admin-only V2 catalogue, code-split so its chunk + fonts stay out of the
// public bundle. Classic /series is unchanged for anon/non-admin.
const CatalogueRedesign = dynamicImport(() =>
  import("@/components/home-redesign/catalogue/CatalogueRedesign").then(
    (m) => m.CatalogueRedesign,
  ),
)

// Force dynamic rendering to ensure notFound() returns HTTP 404 (not 200 with 404 UI).
// ISR caches the 404 page HTML but may serve it with status 200; force-dynamic avoids this.
export const dynamic = "force-dynamic"

const DEFAULT_MIN_AGE = 2
const DEFAULT_MAX_AGE = 18
const PAGE_SIZE = 24

interface SeriesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function get(
  params: Record<string, string | string[] | undefined>,
  key: string
): string | undefined {
  const v = params[key]
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined
}

function parseList(raw: string | undefined): string[] {
  if (!raw) return []
  return raw.split(",").map((s) => s.trim()).filter(Boolean)
}

function parseInt2(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const n = parseInt(raw)
  return Number.isFinite(n) ? n : fallback
}

function parseSort(raw: string | undefined): string {
  return raw === "quality" || raw === "title" ? raw : "releaseDate"
}

export async function generateMetadata({
  searchParams,
}: SeriesPageProps): Promise<Metadata> {
  const params = await searchParams
  const maxAge = get(params, "maxAge") ? parseInt(get(params, "maxAge")!) : undefined
  const rawPage = get(params, "page")
  const page = rawPage ? parseInt(rawPage) : 1
  const q = get(params, "q")
  const hasFilters = !!(
    get(params, "topics") ||
    get(params, "platforms") ||
    get(params, "minAge") ||
    maxAge ||
    q
  )

  let title = "Séries TV — Avis et âges recommandés pour la famille"
  // Lengthened from 109 to 142 chars (target 120+) — Google penalises
  // sub-120 descriptions because they're too thin to give SERP context.
  let description =
    "Les meilleures séries TV pour votre famille : analyses de contenu sur 8 dimensions, recommandations d'âge, avis de parents et filtres par plateforme de streaming."

  if (q) {
    title = `Recherche « ${q} » — Séries TV pour la famille`
  } else if (maxAge && maxAge <= 7) {
    title = "Séries TV pour les enfants — Avis et âges recommandés"
    description = `Séries TV adaptées aux enfants de ${maxAge} ans et moins.`
  } else if (maxAge) {
    title = `Séries TV pour les ${maxAge} ans et moins`
  }

  if (page > 1) {
    title += ` — Page ${page}`
  }

  // Canonical: page 1 (or missing) → clean hub URL; page 2+ → self
  let canonical = "/series"
  if (!hasFilters && page > 1) {
    canonical = `/series?page=${page}`
  }

  // SEO: noindex for pagination pages 2+ to avoid thin/duplicate content
  const robots = page > 1 ? { index: false, follow: true } : undefined

  return {
    title,
    description,
    alternates: { canonical },
    robots,
    openGraph: {
      title: `${title} | Totem Avisé`,
      description,
      url: `https://totemavise.com${canonical}`,
      images: [
        { url: "/icon.png", width: 620, height: 606, alt: "Totem Avisé" },
      ],
    },
  }
}

export default async function SeriesPage({ searchParams }: SeriesPageProps) {
  const params = await searchParams
  const session = await auth()
  const userId = (session?.user as { id?: string } | undefined)?.id
  const isAdmin =
    (session?.user as { role?: string } | undefined)?.role === "ADMIN"
  const showV2 = v2Enabled(isAdmin) && get(params, "v") !== "classic"

  // Pagination validation: reject non-integer, negative, or zero pages with 404
  const rawPage = get(params, "page")
  if (rawPage !== undefined) {
    const parsedPage = parseCataloguePage(rawPage)
    if (parsedPage === null) {
      notFound()
    }
    // Redirect page=1 to clean URL (avoid duplicate content)
    // Uses 301 (permanent) for SEO; middleware also handles this, this is a fallback.
    if (parsedPage === 1) {
      const sp = new URLSearchParams()
      for (const [k, v] of Object.entries(params)) {
        if (k !== "page" && typeof v === "string") sp.set(k, v)
      }
      const qs = sp.toString()
      permanentRedirect(qs ? `/series?${qs}` : "/series")
    }
  }

  const page = Math.max(1, parseInt2(get(params, "page"), 1))
  const search = (get(params, "q") ?? "").trim()
  const sortKey = parseSort(get(params, "sort") || get(params, "sortBy"))
  const memberIds = parseList(get(params, "members"))
  const platforms = parseList(get(params, "platforms"))
  const topics = parseList(get(params, "topics"))

  const familyMembers = userId
    ? await prisma.familyMember.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          birthYear: true,
          birthMonth: true,
          avatarEmoji: true,
          avatarStyle: true,
          avatarSeed: true,
          avatarOptions: true,
        },
      })
    : []

  let effectiveMinAge = parseInt2(get(params, "minAge"), DEFAULT_MIN_AGE)
  let effectiveMaxAge = parseInt2(get(params, "maxAge"), DEFAULT_MAX_AGE)

  if (memberIds.length > 0) {
    const selectedAges = memberIds
      .map((id) => familyMembers.find((m) => m.id === id))
      .filter((m): m is NonNullable<typeof m> => !!m)
      .map((m) => getMemberAge(m.birthYear, m.birthMonth))
      .filter((a): a is number => a !== null)
    if (selectedAges.length > 0) {
      const youngest = Math.min(...selectedAges)
      if (!get(params, "maxAge")) {
        effectiveMaxAge = Math.min(DEFAULT_MAX_AGE, youngest)
      }
      if (!get(params, "minAge")) {
        effectiveMinAge = Math.max(DEFAULT_MIN_AGE, youngest - 3)
      }
    }
  }

  const parseMetric = (key: string): number | undefined => {
    const raw = get(params, key)
    if (!raw) return undefined
    const n = parseInt(raw)
    return Number.isFinite(n) ? n : undefined
  }

  // Soft personalization: a selected member re-ORDERS by family fit (nothing
  // hidden — strictMode=false, minScore=0). Explicit sorts keep the DB order.
  // See films/page.tsx + src/lib/smart-filter.ts.
  const useSmartRerank =
    !!userId && memberIds.length > 0 && sortKey === "releaseDate"

  const smart = useSmartRerank
    ? await runSmartFilter({
        userId: userId!,
        familyMemberIds: memberIds,
        mediaType: "TV",
        offset: (page - 1) * PAGE_SIZE,
        limit: PAGE_SIZE,
        strictMode: false,
        minScore: 0,
        platforms: platforms.length > 0 ? platforms : undefined,
        topics: topics.length > 0 ? topics : undefined,
        search: search || undefined,
        language: "fr,en",
        minAge: effectiveMinAge > DEFAULT_MIN_AGE ? effectiveMinAge : undefined,
        maxAge: effectiveMaxAge <= DEFAULT_MAX_AGE ? effectiveMaxAge : undefined,
      })
    : null

  const result = useSmartRerank
    ? null
    : await fetchSeries({
        page,
        limit: PAGE_SIZE,
        minAge: effectiveMinAge > DEFAULT_MIN_AGE ? effectiveMinAge : undefined,
        // <= (not <) — see films/page.tsx note: keeps the homepage "16+"
        // age tile from being silently a no-op when maxAge equals the default cap.
        maxAge: effectiveMaxAge <= DEFAULT_MAX_AGE ? effectiveMaxAge : undefined,
        platforms: platforms.length > 0 ? platforms : undefined,
        topics: topics.length > 0 ? topics : undefined,
        search: search || undefined,
        sortBy: sortKey !== "releaseDate" ? sortKey : undefined,
        requirePoster: true,
        language: "fr,en",
        maxViolence: parseMetric("maxViolence"),
        maxSexual: parseMetric("maxSexual"),
        maxLanguage: parseMetric("maxLanguage"),
        maxSubstance: parseMetric("maxSubstance"),
        maxConsumerism: parseMetric("maxConsumerism"),
      })

  const num = (v: unknown): number | null => (typeof v === "number" ? v : null)
  const dbItems = (result?.items ?? []).map((m) => {
    const cm = m.contentMetrics as
      | {
          violence?: number | null
          sexNudity?: number | null
          language?: number | null
          substanceUse?: number | null
        }
      | null
    return {
      id: m.id,
      type: m.type as "MOVIE" | "TV" | "GAME",
      title: m.title,
      posterUrl: m.posterUrl ?? null,
      expertAgeRec: m.expertAgeRec,
      genres: m.genres,
      releaseDate: m.releaseDate,
      contentMetrics: cm
        ? {
            violence: cm.violence ?? null,
            sexNudity: cm.sexNudity ?? null,
            language: cm.language ?? null,
            substanceUse: cm.substanceUse ?? null,
          }
        : null,
    }
  })
  const smartItems = (smart?.results ?? []).map((m) => ({
    id: m.mediaId,
    type: m.type as "MOVIE" | "TV" | "GAME",
    title: m.title,
    posterUrl: m.posterUrl ?? null,
    expertAgeRec: m.expertAgeRec,
    genres: m.genres,
    releaseDate: m.releaseDate ? m.releaseDate.toISOString().split("T")[0] : null,
    contentMetrics: m.contentMetrics
      ? {
          violence: num(m.contentMetrics.violence),
          sexNudity: num(m.contentMetrics.sexNudity),
          language: num(m.contentMetrics.language),
          substanceUse: num(m.contentMetrics.substanceUse),
        }
      : null,
  }))
  const items = useSmartRerank ? smartItems : dbItems
  const totalItems = useSmartRerank ? smart?.total ?? 0 : result?.pagination.total ?? 0
  const totalPages = useSmartRerank
    ? Math.max(1, Math.ceil((smart?.total ?? 0) / PAGE_SIZE))
    : result?.pagination.totalPages ?? 1

  // 404 for page beyond last page (after we know totalPages)
  if (page > totalPages) {
    notFound()
  }

  // Catalogue-scale count for the "X séries analysées" headline (unfiltered by
  // the fr/en browse gate that shrinks totalItems).
  const catalogTotal = await countAnalyzedMedia("TV")

  const filterSp = new URLSearchParams()
  if (search) filterSp.set("q", search)
  if (sortKey !== "releaseDate") filterSp.set("sort", sortKey)
  if (effectiveMinAge > DEFAULT_MIN_AGE)
    filterSp.set("minAge", String(effectiveMinAge))
  if (effectiveMaxAge < DEFAULT_MAX_AGE)
    filterSp.set("maxAge", String(effectiveMaxAge))
  if (platforms.length > 0) filterSp.set("platforms", platforms.join(","))
  if (topics.length > 0) filterSp.set("topics", topics.join(","))
  if (memberIds.length > 0) filterSp.set("members", memberIds.join(","))
  const variant = get(params, "v")
  if (variant) filterSp.set("v", variant)

  const baseUrl = "https://totemavise.com"
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: baseUrl },
      {
        "@type": "ListItem",
        position: 2,
        name: "Séries",
        item: `${baseUrl}/series`,
      },
    ],
  }

  const itemListLd = items.length
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Séries TV pour la famille",
        numberOfItems: items.length,
        itemListElement: items.slice(0, 20).map((item, idx) => ({
          "@type": "ListItem",
          position: (page - 1) * PAGE_SIZE + idx + 1,
          url: `${baseUrl}/media/tv:${encodeURIComponent(item.id)}`,
          name: item.title,
        })),
      }
    : null

  const notice =
    useSmartRerank && smart?.capped
      ? "Vue personnalisée limitée aux titres les plus pertinents — affinez les filtres pour en voir plus."
      : undefined

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />
      {itemListLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
        />
      )}
      {(() => {
        const listProps = {
          items,
          total: totalItems,
          catalogTotal,
          page,
          totalPages,
          serifClass: "font-serif",
          familyMembers: familyMembers.map((m) => ({
            id: m.id,
            name: m.name,
            birthYear: m.birthYear,
            birthMonth: m.birthMonth,
            avatarEmoji: m.avatarEmoji,
            avatarStyle: m.avatarStyle,
            avatarSeed: m.avatarSeed,
            avatarOptions: m.avatarOptions as Record<string, unknown> | null,
          })),
          initialFilters: {
            search,
            sort: sortKey,
            minAge: effectiveMinAge,
            maxAge: effectiveMaxAge,
            platforms,
            topics,
            familyMemberIds: memberIds,
          },
          filterQuery: filterSp.toString(),
          route: "/series",
          notice,
          eyebrow: "Catalogue",
          titlePrefix: "Toutes les",
          titleAccent: "séries",
          itemNoun: { singular: "série", plural: "séries", feminine: true },
          emptyTitle: "Aucune série à afficher",
          mediaType: "TV" as const,
        }
        return showV2 ? (
          <CatalogueRedesign {...listProps} defaultSort="releaseDate" />
        ) : (
          <ApercuFilmsList {...listProps} />
        )
      })()}
    </>
  )
}
