import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { NoelSeeAll } from "@/components/noel/NoelSeeAll"
import { parseCataloguePage } from "@/lib/pagination"
import { fetchAllChristmasFilms } from "@/lib/noel/queries"
import { NOEL_FILMS_PATH, NOEL_HUB_PATH, noelCrossLinks } from "@/lib/noel/pages"
import { NOEL_FILMS_ALL_PATH, NOEL_FILMS_MAX_AGE, paginateNoel, parseNoelAge } from "@/lib/noel/see-all"

// « Tous les films de Noël de cet âge » (each band of /noel/films-en-famille):
// every Christmas film up to the chosen age, through the Christmas guard, best
// first — the films page without its 12-per-band cap. Replaces the old link
// to /films/recherche?topics=Noël…, which never ran the guard
// (src/lib/noel/see-all.ts says why a route, not a param). noindex, follow:
// the films page is the indexed one.

export const metadata: Metadata = {
  title: "Tous les films de Noël en famille, par âge",
  description:
    "Tous les films de Noël de notre catalogue jusqu'à l'âge choisi, sans film qui fait peur ni film violent.",
  robots: { index: false, follow: true },
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function get(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key]
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined
}

export default async function NoelAllFilmsPage({ searchParams }: PageProps) {
  const params = await searchParams
  const age = parseNoelAge(get(params, "age"), NOEL_FILMS_MAX_AGE)
  const pageNumber = parseCataloguePage(get(params, "page"))
  if (pageNumber === null) notFound()

  const result = await fetchAllChristmasFilms(age)
  const slice = paginateNoel(result.status === "ok" ? result.items : [], pageNumber)
  if (slice.outOfRange && pageNumber > 1) notFound()

  return (
    <NoelSeeAll
      path={NOEL_FILMS_ALL_PATH}
      cap={NOEL_FILMS_MAX_AGE}
      age={age}
      title={`Tous les films de Noël jusqu'à ${age} ans`}
      intro="Les films de Noël de notre catalogue dont l'âge a été vérifié, les plus appréciés en premier. Choisissez l'âge du plus jeune spectateur."
      crumbs={[
        { name: "Noël en famille", path: NOEL_HUB_PATH },
        { name: "Films de Noël", path: NOEL_FILMS_PATH },
      ]}
      result={result}
      page={{ items: slice.items, number: pageNumber }}
      totalPages={slice.totalPages}
      emptyText="Pas encore de film de Noël vérifié jusqu'à cet âge."
      footerLinks={noelCrossLinks(NOEL_FILMS_ALL_PATH)}
    />
  )
}
