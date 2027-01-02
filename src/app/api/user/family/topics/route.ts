import { NextResponse } from "next/server"
import { unstable_cache } from "next/cache"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

const catalogueTopics = unstable_cache(
  async () => {
    const rows = await prisma.$queryRaw<{ topic: string }[]>`
      SELECT DISTINCT lower(trim(t)) AS topic FROM media_items, unnest(topics || genres) t`
    return rows.map((r) => r.topic)
  },
  ["catalogue-topics"],
  { revalidate: 86400 },
)

/**
 * GET /api/user/family/topics — every topic or genre at least one title
 * carries, lowercase (~250). Genres count because the family filter matches
 * topics to avoid against them too (« Tir »). « Thèmes à éviter » compares the
 * parent's words with this list in the browser: they are not sent for that.
 */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }
  try {
    return NextResponse.json({ topics: await catalogueTopics() })
  } catch (error) {
    console.error("Error fetching catalogue topics:", error)
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 })
  }
}
