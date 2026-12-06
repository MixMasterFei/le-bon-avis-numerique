import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { sanitizeSearchQuery } from "@/lib/security"
import { searchMediaIdsByTitle } from "@/lib/search-normalize"

// Optional ?type= filter — restricts results to a single MediaType.
// Anything else (or absent) returns all eligible types.
const ALLOWED_TYPES = new Set(["MOVIE", "TV", "GAME", "BOOK"] as const)
type ScopedType = "MOVIE" | "TV" | "GAME" | "BOOK"

const SUGGESTION_LIMIT = 8

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const rawQuery = sp.get("q")
  const typeFilter = sp.get("type")?.toUpperCase()
  const scopedType = typeFilter && (ALLOWED_TYPES as Set<string>).has(typeFilter)
    ? (typeFilter as ScopedType)
    : undefined

  if (!rawQuery || rawQuery.trim().length < 2) {
    return NextResponse.json({ suggestions: [] })
  }

  const query = sanitizeSearchQuery(rawQuery)
  if (!query || query.length < 2) {
    return NextResponse.json({ suggestions: [] })
  }

  try {
    // Same title search as /recherche (`searchMediaIdsByTitle`): accent- and
    // punctuation-insensitive (« spiderman » → « Spider-Man », « odyssée » →
    // « L'Odyssée »), nicknames expanded (« gta » → Grand Theft Auto), ranked
    // exact → prefix → word start, and a typo-tolerant retry when nothing
    // matches (« pat patrouile »). The public gates (poster, quality floor, no
    // manga unless a type is asked) apply before the LIMIT.
    const { ids } = await searchMediaIdsByTitle(query, {
      limit: SUGGESTION_LIMIT,
      type: scopedType,
      publicOnly: true,
      fuzzy: true,
    })
    if (!ids.length) return NextResponse.json({ suggestions: [] })

    const rows = await prisma.mediaItem.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true, type: true, posterUrl: true, releaseDate: true, expertAgeRec: true },
    })
    const rank = new Map(ids.map((id, i) => [id, i]))
    rows.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))

    const suggestions = rows.map((row) => ({
      id: row.id,
      title: row.title,
      type: row.type,
      posterUrl: row.posterUrl,
      year: row.releaseDate ? new Date(row.releaseDate).getFullYear() : null,
      ageRec: row.expertAgeRec,
    }))

    return NextResponse.json({ suggestions })
  } catch (error) {
    console.error("Autocomplete error:", error)
    return NextResponse.json({ suggestions: [] })
  }
}
