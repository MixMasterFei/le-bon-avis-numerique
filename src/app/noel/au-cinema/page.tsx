import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { NoelSeeAll } from "@/components/noel/NoelSeeAll"
import { parseCataloguePage } from "@/lib/pagination"
import { fetchHolidayCinema, NOEL_CINEMA_MAX_AGE } from "@/lib/noel/queries"
import { NOEL_HUB_PATH, NOEL_HUB, noelCrossLinks } from "@/lib/noel/pages"
import { NOEL_CINEMA_PATH, paginateNoel, parseNoelAge } from "@/lib/noel/see-all"

// « Voir tout » of the /noel hub's cinema block: every film now in theatres
// with a verified age up to 10 ans, through the Christmas guard — the hub's
// list without its limit. Replaces the old link to /films?sort=cinema, which
// never ran the guard (src/lib/noel/see-all.ts says why a route, not a param).
// A « Voir tout » list: noindex, follow (the hub is the indexed page).

const TITLE = "Au cinéma avec les enfants pendant les vacances de Noël"

export const metadata: Metadata = {
  title: "Films au cinéma avec les enfants : la sélection des vacances de Noël",
  description:
    "Tous les films à l'affiche dont nous avons vérifié l'âge, jusqu'à 10 ans, sans film qui fait peur ni film violent.",
  robots: { index: false, follow: true },
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function get(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key]
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined
}

export default async function NoelCinemaPage({ searchParams }: PageProps) {
  const params = await searchParams
  const age = parseNoelAge(get(params, "age"), NOEL_CINEMA_MAX_AGE)
  const pageNumber = parseCataloguePage(get(params, "page"))
  if (pageNumber === null) notFound()

  const result = await fetchHolidayCinema(age)
  const slice = paginateNoel(result.status === "ok" ? result.items : [], pageNumber)
  if (slice.outOfRange && pageNumber > 1) notFound()

  return (
    <NoelSeeAll
      path={NOEL_CINEMA_PATH}
      cap={NOEL_CINEMA_MAX_AGE}
      age={age}
      title={TITLE}
      intro="Les films à l'affiche dont nous avons vérifié l'âge, jusqu'à 10 ans. Choisissez l'âge du plus jeune spectateur."
      crumbs={[{ name: "Noël en famille", path: NOEL_HUB_PATH }]}
      result={result}
      page={{ items: slice.items, number: pageNumber }}
      totalPages={slice.totalPages}
      emptyText="Aucun film à l'affiche ne correspond à cet âge en ce moment. Les films de Noël à regarder à la maison sont sur la page dédiée."
      footerLinks={[NOEL_HUB, ...noelCrossLinks(NOEL_HUB_PATH)]}
    />
  )
}
