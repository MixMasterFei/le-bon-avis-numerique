import { QUEBEC_REGISTRY_NAME, type QuebecRatingView } from "@/lib/regional-ratings"
import { cn } from "@/lib/utils"

/**
 * « Au Québec : Origine · Général (déconseillé aux jeunes enfants) ·
 * classement officiel » — the official Québec rating of a film, under the
 * title on both fiche layouts (classic hero, V3 scoreboard).
 *
 * Shown as Québec's own classification, never as a French one and never as
 * Totem's age. The link opens the film's page in the government's
 * « Répertoire des films classés » (the only host `quebecSourceUrl` allows).
 * Server-rendered: no state, no client code. Data: @/lib/regional-ratings.
 */
export function QuebecRatingLine({
  view,
  variant,
  className,
}: {
  view: QuebecRatingView
  variant: "classic" | "v3"
  className?: string
}) {
  return (
    <p
      data-testid="quebec-rating"
      className={cn(variant === "v3" ? "mt-1 text-[12px] leading-snug" : "mb-3 text-sm leading-snug", className)}
      style={{ color: variant === "v3" ? "var(--f-muted)" : "var(--color-warm-ink2)" }}
    >
      <span className="font-semibold">Au Québec :</span>{" "}
      {view.title && (
        <>
          <cite className="font-medium">{view.title}</cite>
          {" · "}
        </>
      )}
      {view.summary}
      {view.sourceUrl && (
        <>
          {" · "}
          <a
            href={view.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={`${QUEBEC_REGISTRY_NAME} — gouvernement du Québec`}
            className="underline underline-offset-2 transition-opacity hover:opacity-80"
          >
            classement officiel
            <span className="sr-only"> (fiche du film dans le {QUEBEC_REGISTRY_NAME} du gouvernement du Québec, nouvel onglet)</span>
          </a>
        </>
      )}
    </p>
  )
}
