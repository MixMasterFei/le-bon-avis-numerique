import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { sanitizeAvatarInput } from "@/lib/avatar"
import { MAX_FAMILY_MEMBERS } from "@/lib/family-constants"
import { BIRTH_MONTH_REQUIRED_MESSAGE, isBirthMonthMissing, parseBirthMonth } from "@/lib/birth-date"

// GET /api/user/family - Get all family members for the current user
export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      console.error("Family API: No user ID in session", { session })
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
    }

    const familyMembers = await prisma.familyMember.findMany({
      where: { userId: session.user.id },
      select: {
        id: true,
        name: true,
        birthYear: true,
        birthMonth: true,
        avatarEmoji: true,
        avatarStyle: true,
        avatarSeed: true,
        avatarOptions: true,
        favoriteGenres: true,
        dislikedGenres: true,
        sensitivityViolence: true,
        sensitivityScary: true,
        sensitivitySexual: true,
        sensitivityLanguage: true,
        sensitivitySubstances: true,
        preferPositiveMessages: true,
        preferRoleModels: true,
        preferEducational: true,
        interests: true,
        avoidTopics: true,
        useCustomSettings: true,
        createdAt: true,
        updatedAt: true,
        reactions: {
          select: {
            id: true,
            reaction: true,
            media: {
              select: {
                id: true,
                title: true,
                posterUrl: true,
                type: true,
                expertAgeRec: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        _count: {
          select: { reactions: true },
        },
      },
      // Priority order (parent-set) first, then creation order.
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    })

    return NextResponse.json({ familyMembers })
  } catch (error) {
    console.error("Error fetching family members:", error)
    return NextResponse.json({
      error: "Erreur serveur",
      details: error instanceof Error ? error.message : "Unknown error"
    }, { status: 500 })
  }
}

// POST /api/user/family - Create a new family member
export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
    }

    const body = await request.json()
    const { name, birthYear, birthMonth, avatarEmoji, avatarStyle, avatarSeed, avatarOptions, favoriteGenres, dislikedGenres } = body

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json({ error: "Nom requis" }, { status: 400 })
    }

    if (isBirthMonthMissing(birthYear, birthMonth)) {
      return NextResponse.json({ error: BIRTH_MONTH_REQUIRED_MESSAGE }, { status: 400 })
    }

    // Limit the number of family members per user
    const existingCount = await prisma.familyMember.count({
      where: { userId: session.user.id },
    })

    if (existingCount >= MAX_FAMILY_MEMBERS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_FAMILY_MEMBERS} membres de famille autorisés` },
        { status: 400 }
      )
    }

    // Sanitize DiceBear avatar inputs
    const sanitizedAvatar = sanitizeAvatarInput({ avatarStyle, avatarSeed, avatarOptions })

    const familyMember = await prisma.$transaction(async (tx) => {
      const member = await tx.familyMember.create({
        data: {
          userId: session.user.id,
          name: name.trim(),
          birthYear: birthYear ? parseInt(birthYear) : null,
          birthMonth: parseBirthMonth(birthMonth),
          avatarEmoji: avatarEmoji || "👧",
          ...(sanitizedAvatar.avatarStyle && { avatarStyle: sanitizedAvatar.avatarStyle }),
          ...(sanitizedAvatar.avatarSeed && { avatarSeed: sanitizedAvatar.avatarSeed }),
          ...(sanitizedAvatar.avatarOptions && { avatarOptions: sanitizedAvatar.avatarOptions as object }),
          favoriteGenres: Array.isArray(favoriteGenres) ? favoriteGenres : [],
          dislikedGenres: Array.isArray(dislikedGenres) ? dislikedGenres : [],
        },
      })

      // The quick family-fit funnel creates the first useful piece of the
      // account directly on a media fiche. Treat that first member as a valid
      // onboarding completion so middleware doesn't force the long wizard on
      // the very next navigation. The full preference quiz stays available.
      if (existingCount === 0) {
        await tx.user.update({
          where: { id: session.user.id },
          data: { onboardingCompleted: true },
        })
      }

      return member
    })

    return NextResponse.json({ familyMember }, { status: 201 })
  } catch (error) {
    console.error("Error creating family member:", error)
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 })
  }
}
