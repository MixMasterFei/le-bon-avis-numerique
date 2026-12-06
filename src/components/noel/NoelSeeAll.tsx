import Link from "next/link"
import { ChevronRight, ShieldCheck } from "lucide-react"
import { APERCU_PALETTE } from "@/components/home-v2/apercuTheme"
import { NoelCardGrid } from "@/components/noel/NoelBandSections"
import { NOEL_GUARD_LINE, noelAgeChoices, noelSeeAllHref } from "@/lib/noel/see-all"
import type { NoelCard, NoelListResult } from "@/lib/noel/queries"
import type { NoelPage } from "@/lib/noel/pages"

/**
 * Shell of the Noël « Voir tout » pages (/noel/au-cinema,
 * /noel/films-en-famille/tous): breadcrumb, the guard line, age chips and
 * pagination that never leave the route, the grid, and a calm message when
 * the list could not be read (fail-closed: nothing is listed then).
 * Server component — the list must be in the crawled HTML.
 */
export function NoelSeeAll({
  path,
  cap,
  age,
  title,
  intro,
  crumbs,
  result,
  page,
  totalPages,
  emptyText,
  footerLinks,
}: {
  path: string
  /** The origin's age cap: chips and links never go past it. */
  cap: number
  age: number
  title: string
  intro: string
  /** Breadcrumb trail between « Accueil » and the current page. */
  crumbs: { name: string; path: string }[]
  result: NoelListResult
  /** Items of the current page (already guarded, ranked and sliced). */
  page: { items: NoelCard[]; number: number }
  totalPages: number
  emptyText: string
  footerLinks: NoelPage[]
}) {
  const p = APERCU_PALETTE
  return (
    <div className="flex flex-col flex-1" style={{ background: p.bg, color: p.ink }}>
      <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
        <nav aria-label="Fil d'Ariane" className="mb-8">
          <ol className="flex flex-wrap items-center gap-1 text-sm" style={{ color: p.ink2 }}>
            <li>
              <Link href="/" className="hover:opacity-70">Accueil</Link>
            </li>
            {crumbs.map((c) => (
              <li key={c.path} className="flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                <Link href={c.path} className="hover:opacity-70">{c.name}</Link>
              </li>
            ))}
          </ol>
        </nav>

        <header className="mb-8 max-w-3xl">
          <h1
            className="font-serif text-3xl md:text-5xl font-medium leading-[1.05] mb-4"
            style={{ color: p.ink, letterSpacing: "-0.02em" }}
          >
            {title}
          </h1>
          <p className="text-base md:text-lg mb-4" style={{ color: p.ink }}>
            {intro}
          </p>
          <p
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm"
            style={{ background: p.bg2, border: `1px solid ${p.line}`, color: p.ink }}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: p.accent }} aria-hidden />
            {NOEL_GUARD_LINE}.
          </p>
        </header>

        <nav aria-label="Âge" className="mb-8 flex flex-wrap gap-2">
          {noelAgeChoices(cap).map((choice) => {
            const active = choice === age
            return (
              <Link
                key={choice}
                href={noelSeeAllHref(path, cap, { age: choice })}
                aria-current={active ? "page" : undefined}
                className="rounded-full px-4 py-1.5 text-sm font-semibold hover:opacity-80"
                style={{
                  background: active ? p.ink : p.bg2,
                  color: active ? p.bg : p.ink,
                  border: `1px solid ${active ? p.ink : p.line}`,
                }}
              >
                Jusqu&apos;à {choice} ans
              </Link>
            )
          })}
        </nav>

        {result.status === "unavailable" ? (
          <p className="text-sm" style={{ color: p.ink2 }}>
            Cette sélection est momentanément indisponible. Revenez dans quelques minutes.
          </p>
        ) : page.items.length === 0 ? (
          <p className="text-sm" style={{ color: p.ink2 }}>
            {emptyText}
          </p>
        ) : (
          <>
            <p className="mb-5 text-sm" style={{ color: p.ink2 }}>
              {result.items.length} {result.items.length > 1 ? "films" : "film"} jusqu&apos;à {age} ans
              {totalPages > 1 ? ` · page ${page.number} sur ${totalPages}` : null}
            </p>
            <NoelCardGrid items={page.items} />
            {totalPages > 1 && (
              <nav aria-label="Pagination" className="mt-10 flex items-center justify-between text-sm font-semibold">
                {page.number > 1 ? (
                  <Link
                    href={noelSeeAllHref(path, cap, { age, page: page.number - 1 })}
                    className="hover:opacity-70"
                    style={{ color: p.accent }}
                  >
                    ← Précédent
                  </Link>
                ) : (
                  <span />
                )}
                {page.number < totalPages ? (
                  <Link
                    href={noelSeeAllHref(path, cap, { age, page: page.number + 1 })}
                    className="hover:opacity-70"
                    style={{ color: p.accent }}
                  >
                    Suivant →
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </>
        )}

        <footer className="mt-16 border-t pt-8 text-sm" style={{ borderColor: p.line, color: p.ink2 }}>
          <p className="mb-4 max-w-3xl">
            L&apos;âge indiqué est un repère, pas une règle : vous connaissez votre enfant mieux que
            personne. Chaque affiche mène à la fiche du film et à la raison de l&apos;âge retenu.
          </p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 font-semibold" style={{ color: p.accent }}>
            {footerLinks.map((link) => (
              <li key={link.path}>
                <Link href={link.path} className="hover:opacity-70">
                  {link.title}
                </Link>
              </li>
            ))}
          </ul>
        </footer>
      </div>
    </div>
  )
}
