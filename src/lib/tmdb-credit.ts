/**
 * TMDB credit — the attribution TMDB's API terms of use require (§ 3
 * « Attribution »: the TMDB logo, less prominent than our own marks, plus the
 * notice below, « prominently in or on Your Application »).
 *
 * The one place the site names TMDB: an exception to the « no third-party
 * names » rule approved by Xavier on 17 Dec 2026 (CLAUDE.md). Rendered by the
 * site footer (`SiteFooter`, French notice + link) and the « Crédits » section
 * of /a-propos (logo + English original + French).
 *
 * JustWatch is deliberately NOT credited (Xavier's decision, 17 Dec 2026),
 * although TMDB's documentation asks for it on the streaming-availability data.
 * Ask him before adding it.
 */

/** Word for word from TMDB's terms, with « website » chosen in the bracket. */
export const TMDB_NOTICE_EN =
  "This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB."

/** French rendering of the same notice, shown in the footer of every page. */
export const TMDB_NOTICE_FR =
  "Ce site utilise TMDB et les API de TMDB, sans être approuvé, certifié ni autrement validé par TMDB."

/** Official « Primary full » logo, unmodified (viewBox 185.04 × 133.4). */
export const TMDB_LOGO_SRC = "/credits/tmdb.svg"
export const TMDB_LOGO_WIDTH = 56
export const TMDB_LOGO_HEIGHT = 40

/** TMDB's primary brand colour, used behind the logo so its light gradient stays legible. */
export const TMDB_BRAND_DARK = "#0d253f"

export const TMDB_SITE_URL = "https://www.themoviedb.org"

/** Where the footer line points: the « Crédits » section of the about page. */
export const CREDITS_HREF = "/a-propos#credits"
