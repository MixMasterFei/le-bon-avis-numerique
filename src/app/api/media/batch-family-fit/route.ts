import { NextRequest, NextResponse } from "next/server"
import type { ReactionType } from "@prisma/client"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { COMMUNITY_WARNING_THRESHOLD } from "@/lib/family-warning"
import { getMemberAge } from "@/lib/age-utils"
import {
  applyFitGuardrails,
  capCatalogCardFitLevel,
  clampScore,
  computeAgeScore,
  computeGenreScore,
  computeInterestsScore,
  computeMatureContentPenalty,
  computePositiveContentScore,
  computeSensitivityScore,
  computeToneScore,
  computeWeightedFitScore,
  DEFAULT_FIT_METRICS,
  getCatalogCardExclusionReason,
  hasActionablePreferences,
  hasYouthAppealSignal,
  isAdultLeaningContentForMinor,
  isFamilyWarningContent,
  type FitLevel,
} from "@/lib/family-fit-score"
import { shouldHideContentAnalysis } from "@/lib/release-status"
import { resolveEffectivePrefs } from "@/lib/family-prefs"
import {
  ageVerdictFromAges,
  legacyLevelFromPillars,
  PREFERENCE_PILLAR_LABELS,
  type AgeVerdict,
  type PreferenceVerdict,
  type PreferencePillar,
} from "@/lib/family-fit-display"
import {
  personalizedScore as computePersonalizedScore,
  effectiveSensitivityVector,
  EMPTY_VECTOR,
  type MemberVector,
} from "@/lib/preference-vector"
import {
  AFFINITY_REACTIONS,
  computeSignedAffinity,
  DISMISSAL_REACTIONS,
} from "@/lib/reaction-affinity"
import { genresWithHorrorTheme } from "@/lib/disliked-genres"
import { avoidedTopicsIn, avoidTopicScore } from "@/lib/avoid-topics"

// ---------------------------------------------------------------------------
// Batch Family Fit API
// Computes fit scores for multiple media items × all family members at once.
// Used by the homepage to show member avatars on cards in a single request.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

// Minimum taste-fit (genre + interests + learned behaviour, age EXCLUDED) for a
// member who has filled their profile to earn a "fit" avatar on a card. Below
// this, the title isn't their thing and the card must not claim "Bon choix" —
// the more a parent fills in, the tighter the avatars get. Tuned so a member
// with zero favourite-genre overlap (~0.35) and no rescuing interest/behaviour
// signal drops, while any real genre/interest match clears it.
const TASTE_FIT_MIN = 0.45

interface MemberFit {
  id: string
  name: string
  emoji: string
  avatarStyle: string | null
  avatarSeed: string | null
  avatarOptions: Record<string, unknown> | null
  // legacy single-score fields (derived from pillars)
  score: number
  level: FitLevel
  reason?: string
  // two-axis pillars (Phase 0.2)
  ageVerdict: AgeVerdict
  preferenceVerdict: PreferenceVerdict
  hasPreferences?: boolean
}

// Admin-only diagnostic. Emitted under the `_debug` key per media so a
// non-admin response shape stays unchanged. Lets the homepage overlay
// explain WHY a member was filtered (Eliott avoid · Drame disliked).
interface ExcludedMember {
  id: string
  name: string
  reason: string
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({})
    }

    // Admin-only flag — drives the _debug field that surfaces per-member
    // exclusion reasons under empty/partial cards on the homepage rail.
    const isAdmin = session.user.role === "ADMIN"

    const body = await request.json()
    const mediaIds: string[] = Array.isArray(body?.mediaIds) ? body.mediaIds.slice(0, 50) : []

    if (mediaIds.length === 0) {
      return NextResponse.json({})
    }

    // Fetch family members. createdAt:asc matches the canonical order used
    // on the profile page + other listings, so the pills under each card
    // always appear in the same left-to-right sequence (e.g. always Erwan,
    // Mathis, Eliott). Without this, the per-media score sort shuffled them
    // around and the grid was hard to read.
    const familyMembers = await prisma.familyMember.findMany({
      where: { userId: session.user.id },
      // Parent-set priority first (lower displayOrder = shown first on cards),
      // then creation order as a stable tiebreaker.
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    })

    if (familyMembers.length === 0) {
      return NextResponse.json({})
    }

    // Family-level sensitivity defaults inherited by members who haven't
    // overridden them (useCustomSettings=false). See resolveEffectivePrefs.
    const familySettings = await prisma.familySettings.findUnique({
      where: { userId: session.user.id },
    })

    // Fetch all media items with content metrics in one query
    const mediaItems = await prisma.mediaItem.findMany({
      where: { id: { in: mediaIds } },
      include: { contentMetrics: true },
    })

    // The family's full valenced reaction history — three uses:
    //   1. Per-item dismissals ("Pas intéressé"/"Pas pour moi" on THIS title
    //      → never show as a fitting avatar, however well age/prefs score).
    //   2. Per-item positives (Adoré/Bien aimé on THIS title → always a fit,
    //      bypassing the taste gate: the parent told us directly).
    //   3. Signed affinity over SIMILAR titles ("a adoré GTA V mais pas
    //      intéressé par GTA IV" → un autre GTA ressort mitigé) — the mean
    //      that makes each reaction visibly improve the recommendations.
    const familyReactions = await prisma.mediaReaction.findMany({
      where: {
        familyMemberId: { in: familyMembers.map((m) => m.id) },
        reaction: { in: AFFINITY_REACTIONS as ReactionType[] },
      },
      select: { familyMemberId: true, mediaId: true, reaction: true },
    })
    const mediaIdSet = new Set(mediaIds)
    const dismissedSet = new Set(
      familyReactions
        .filter((r) => mediaIdSet.has(r.mediaId) && (DISMISSAL_REACTIONS as readonly string[]).includes(r.reaction))
        .map((r) => `${r.familyMemberId}:${r.mediaId}`),
    )
    const lovedSet = new Set(
      familyReactions
        .filter((r) => mediaIdSet.has(r.mediaId) && (r.reaction === "LOVED" || r.reaction === "LIKED"))
        .map((r) => `${r.familyMemberId}:${r.mediaId}`),
    )
    const reactionsByMember = new Map<string, { mediaId: string; reaction: string }[]>()
    for (const r of familyReactions) {
      const list = reactionsByMember.get(r.familyMemberId)
      if (list) list.push(r)
      else reactionsByMember.set(r.familyMemberId, [r])
    }

    // Similarity edges between the requested cards and every reacted title,
    // one indexed query — feeds the signed affinity per (member, card).
    const reactedIds = [...new Set(familyReactions.map((r) => r.mediaId))]
    const simEdges = reactedIds.length
      ? await prisma.mediaSimilarity.findMany({
          where: {
            OR: [
              { mediaIdA: { in: mediaIds }, mediaIdB: { in: reactedIds } },
              { mediaIdA: { in: reactedIds }, mediaIdB: { in: mediaIds } },
            ],
            similarityScore: { gte: 0.4 },
          },
          select: { mediaIdA: true, mediaIdB: true, similarityScore: true },
        })
      : []
    // card media id → (similar reacted id → similarity score)
    const simByCard = new Map<string, Map<string, number>>()
    const addEdge = (cardId: string, otherId: string, score: number) => {
      if (!mediaIdSet.has(cardId) || cardId === otherId) return
      let m = simByCard.get(cardId)
      if (!m) { m = new Map(); simByCard.set(cardId, m) }
      const prev = m.get(otherId)
      if (prev === undefined || score > prev) m.set(otherId, score)
    }
    for (const e of simEdges) {
      addEdge(e.mediaIdA, e.mediaIdB, e.similarityScore)
      addEdge(e.mediaIdB, e.mediaIdA, e.similarityScore)
    }
    const EMPTY_SIM = new Map<string, number>()

    // Detect if household has any minor (under 18)
    const hasMinor = familyMembers.some((m) => {
      const age = getMemberAge(m.birthYear, m.birthMonth)
      return age != null && age < 18
    })

    // Batch-fetch community warning vote counts
    const warningCounts = await prisma.familyWarningVote.groupBy({
      by: ["mediaId"],
      where: { mediaId: { in: mediaIds } },
      _count: { id: true },
    })
    const warningCountMap = new Map(
      warningCounts.map((w) => [w.mediaId, w._count.id])
    )

    // Build result: { [mediaId]: { members: MemberFit[], familyWarning?: boolean, communityFlagged?: boolean, _debug?: { excluded: ExcludedMember[] } } }
    const result: Record<
      string,
      {
        members: MemberFit[]
        familyWarning?: boolean
        communityFlagged?: boolean
        _debug?: { excluded: ExcludedMember[] }
      }
    > = {}

    for (const media of mediaItems) {
      const metrics = media.contentMetrics ?? DEFAULT_FIT_METRICS
      const toneTags = (metrics.toneTags ?? []) as string[]
      const mediaForAvoid = { topics: media.topics, sensitiveWarnings: media.contentMetrics?.sensitiveWarnings }

      const contentAnalysisHidden = shouldHideContentAnalysis({
        releaseDate: media.releaseDate,
        isEnriched: media.isEnriched,
        expertAgeRec: media.expertAgeRec,
        releaseStatus: media.releaseStatus,
      })

      // Household-level warning signals. We still compute per-member fits even
      // when these fire — the cards that want to render an orange warning
      // badge instead of avatars (legacy MediaCard) can read the flag, while
      // the homepage v2 ApercuMediaCard renders avatars from `members`. This
      // way a member who is genuinely a good fit (e.g. Erwan 14 with stated
      // violence:0 on Avengers) still shows as an avatar instead of being
      // silently dropped.
      const communityFlagCount = warningCountMap.get(media.id) || 0
      const communityFlagged = communityFlagCount >= COMMUNITY_WARNING_THRESHOLD
      const algorithmicWarning = hasMinor && isFamilyWarningContent(
        media.genres,
        { violence: metrics.violence, sexNudity: metrics.sexNudity, toneTags: (metrics.toneTags ?? []) as string[] },
        media.expertAgeRec,
      )
      const familyWarning = communityFlagged || algorithmicWarning

      const fittingMembers: MemberFit[] = []
      // Tracks who got filtered and why. Only attached to the response
      // when the requester is admin (drives the homepage debug overlay).
      const excludedForDebug: ExcludedMember[] = []

      // Pre-release / provisional titles: no family avatars on cards until the
      // content analysis is trustworthy (see release-status.ts).
      if (contentAnalysisHidden) {
        if (isAdmin) {
          excludedForDebug.push({
            id: "—",
            name: "Tous",
            reason: "carte · sortie à venir / analyse provisoire",
          })
        }
        if (familyWarning || (isAdmin && excludedForDebug.length > 0)) {
          const entry: {
            members: MemberFit[]
            familyWarning?: boolean
            communityFlagged?: boolean
            _debug?: { excluded: ExcludedMember[] }
          } = { members: [] }
          if (familyWarning) entry.familyWarning = true
          if (communityFlagged) entry.communityFlagged = true
          if (isAdmin) entry._debug = { excluded: excludedForDebug }
          result[media.id] = entry
        }
        continue
      }

      for (const member of familyMembers) {
        // Explicit "not interested" on this exact title — drop before scoring.
        if (dismissedSet.has(`${member.id}:${media.id}`)) {
          if (isAdmin) {
            excludedForDebug.push({ id: member.id, name: member.name, reason: "réaction · pas intéressé" })
          }
          continue
        }

        const memberAge = getMemberAge(member.birthYear, member.birthMonth)
        const eff = resolveEffectivePrefs(member, familySettings)

        // Phase 2: persisted behavioral vector (cold-start = neutral).
        const memberVector = (member.memberVector as unknown as MemberVector | null) ?? EMPTY_VECTOR
        // Enough signal for a real rating: any curated preference OR recorded
        // reaction history (evidenceCount > 0). Not the strict quiz flag.
        const hasPreferences = hasActionablePreferences(member) || memberVector.evidenceCount > 0
        const effSens = effectiveSensitivityVector(
          {
            violence: eff.sensitivityViolence,
            sexual: eff.sensitivitySexual,
            language: eff.sensitivityLanguage,
            substances: eff.sensitivitySubstances,
          },
          memberVector.observedTolerances,
        )

        const ageScore = computeAgeScore(media.expertAgeRec, memberAge, media.tmdbRating, media.genres, media.topics)

        // Mature content penalty applies regardless of quiz completion. Reads
        // the effective sensitivity so a member who LOVED several violent
        // titles stops getting flagged when their behavior already confirmed
        // their tolerance.
        const maturePenalty = computeMatureContentPenalty(
          media.genres,
          { violence: metrics.violence, sexNudity: metrics.sexNudity },
          media.expertAgeRec,
          memberAge,
          {
            violence: effSens.violence,
            sexual: effSens.sexual,
          },
        )

        let rawScore: number
        let genreScore: number | undefined
        let avoidScore: number | undefined
        let interestsScore: number | undefined
        let positiveScore: number | undefined
        if (!hasPreferences) {
          // Age-only scoring for members without quiz
          rawScore = clampScore(ageScore * maturePenalty.multiplier * 100)
        } else {
          const sensitivityScore = computeSensitivityScore(
            { violence: metrics.violence, sexNudity: metrics.sexNudity, language: metrics.language, substanceUse: metrics.substanceUse },
            { sensitivityViolence: eff.sensitivityViolence, sensitivitySexual: eff.sensitivitySexual, sensitivityLanguage: eff.sensitivityLanguage, sensitivitySubstances: eff.sensitivitySubstances }
          )
          genreScore = computeGenreScore(genresWithHorrorTheme(media), member.favoriteGenres, member.dislikedGenres)
          avoidScore = avoidTopicScore(mediaForAvoid, eff.avoidTopics)
          const toneScore = computeToneScore(
            (metrics.toneTags ?? []) as string[],
            (metrics.pacing ?? null) as string | null,
            memberAge, eff.sensitivityScary
          )
          interestsScore = computeInterestsScore(
            media.topics,
            (metrics.emotionalThemes ?? []) as string[],
            member.interests
          )
          positiveScore = computePositiveContentScore(
            { positiveMessages: metrics.positiveMessages, roleModels: metrics.roleModels },
            { preferPositiveMessages: eff.preferPositiveMessages, preferRoleModels: eff.preferRoleModels, preferEducational: eff.preferEducational },
            media.topics
          )

          const personalized = computePersonalizedScore(memberVector, {
            genres: media.genres,
            topics: media.topics,
            toneTags: (metrics.toneTags ?? []) as string[],
          })
          // Signed mean over the member's reactions on titles similar to this
          // card (0.5 = neutral / no history) — a loved GTA V lifts other GTA,
          // a dismissed GTA IV pulls them back toward the middle.
          const signedAffinity = computeSignedAffinity(
            reactionsByMember.get(member.id) ?? [],
            simByCard.get(media.id) ?? EMPTY_SIM,
          )
          const affinityScore = signedAffinity?.score ?? 0.5
          rawScore = clampScore(
            computeWeightedFitScore({
              ageScore,
              sensitivityScore,
              genreScore,
              interestsScore,
              affinityScore,
              toneScore,
              positiveScore,
              avoidScore,
              personalizedScore: personalized,
            }) * maturePenalty.multiplier
          )

          // Taste gate — a completed profile must sharpen the card, not merely
          // gate by age. A member only earns a "fit" avatar when the title
          // genuinely matches their taste (favourite genres + interests +
          // learned behaviour + similar-title reactions, age deliberately
          // excluded), so a card never asserts "Bon choix" for something they
          // wouldn't like. Members who like the genre keep a high genreScore
          // and stay even on age-edge titles; genreScore===0 (hard dislike) is
          // left to the "avoid" pillar below so its exclusion reason stays
          // specific. An explicit Adoré/Bien aimé on THIS title bypasses the
          // gate entirely — the parent told us directly.
          const selfLoved = lovedSet.has(`${member.id}:${media.id}`)
          const tasteFit =
            0.35 * genreScore + 0.2 * interestsScore + 0.2 * personalized + 0.25 * affinityScore
          if (!selfLoved && genreScore > 0 && tasteFit < TASTE_FIT_MIN) {
            if (isAdmin) {
              excludedForDebug.push({
                id: member.id,
                name: member.name,
                reason: `goût faible (${tasteFit.toFixed(2)}) · profil rempli`,
              })
            }
            continue
          }
        }

        const hasYouthAppeal = hasYouthAppealSignal({
          mediaGenres: media.genres,
          mediaTopics: media.topics,
          memberAge,
          genreScore,
          interestsScore,
          positiveScore,
        })
        const adultLeaning = isAdultLeaningContentForMinor({
          mediaGenres: media.genres,
          expertAgeRec: media.expertAgeRec,
          memberAge,
          hasYouthAppeal,
        })

        const guarded = applyFitGuardrails({
          score: rawScore,
          memberAge,
          expertAgeRec: media.expertAgeRec,
          hasRichProfile: hasPreferences,
          hasYouthAppeal,
          adultLeaning,
          matureCaution: maturePenalty.severity === "caution",
        })

        // Derive the two pillars first — they double as the inclusion gate.
        // We deliberately do NOT filter on guarded.score anymore: avatars
        // signal "this is the target audience", and the avatar ring color
        // already encodes the fit band (very adapted / good / check). Older
        // kids on younger-skewing content (e.g. Erwan 14 on Tomodachi 7+)
        // were silently dropped by the old >=60 gate because ageScore tanks
        // when the gap exceeds 3 years.
        const ageVerdict = ageVerdictFromAges(memberAge, media.expertAgeRec)

        // Preference pillar — mirrors the per-media route's
        // preferencePillarFromSignals so that disliked-genre and avoid-topic
        // hard short-circuits (computeWeightedFitScore floors at 10 when
        // genreScore===0 or avoidScore===0) propagate as the "avoid" pillar.
        // The previous inline logic missed these, so a member who quizzed
        // "no horror" could still slip onto a Horror card's avatars.
        let prefPillar: PreferencePillar
        if (avoidScore === 0) prefPillar = "avoid"
        else if (genreScore === 0) prefPillar = "avoid"
        else if (maturePenalty.severity === "block") prefPillar = "avoid"
        else if (!hasPreferences) prefPillar = "noProfile"
        else if (maturePenalty.severity === "caution") prefPillar = "check"
        else if (guarded.level === "moderate" || guarded.score < 66) prefPillar = "check"
        else if (guarded.score >= 80) prefPillar = "love"
        else prefPillar = "good"

        // Inclusion rule: age-appropriate members who haven't been ruled out by
        // preferences, then the stricter catalogue gates (getCatalogCardExclusionReason)
        // which hide anyone under expertAgeRec, mature genres for minors, etc.
        if (maturePenalty.severity === "block") {
          if (isAdmin) {
            excludedForDebug.push({
              id: member.id,
              name: member.name,
              reason: "avoid · contenu mature bloqué",
            })
          }
          continue
        }
        if (ageVerdict.pillar === "tooEarly") {
          if (isAdmin) {
            const detail = media.expertAgeRec != null && memberAge != null
              ? `âge ${memberAge} · dès ${media.expertAgeRec}`
              : "âge insuffisant"
            excludedForDebug.push({ id: member.id, name: member.name, reason: `trop tôt · ${detail}` })
          }
          continue
        }
        if (prefPillar === "avoid") {
          if (isAdmin) {
            // Identify which gate fired so the overlay can show exactly
            // which dislike/avoid topic was responsible.
            const normalise = (s: string) => s.toLowerCase().trim()
            const mediaGenresLc = genresWithHorrorTheme(media).map(normalise)
            const dislikedHit = member.dislikedGenres.find((g) => mediaGenresLc.includes(normalise(g)))
            const avoidHit = avoidedTopicsIn(mediaForAvoid, eff.avoidTopics)[0]
            let why: string
            if (dislikedHit) why = `genre rejeté : ${dislikedHit}`
            else if (avoidHit) why = `sujet à éviter : ${avoidHit}`
            else why = "préférence non favorable"
            excludedForDebug.push({ id: member.id, name: member.name, reason: `avoid · ${why}` })
          }
          continue
        }

        const catalogExclusion = getCatalogCardExclusionReason({
          memberAge,
          expertAgeRec: media.expertAgeRec,
          mediaGenres: media.genres,
          metrics: { violence: metrics.violence, sexNudity: metrics.sexNudity, toneTags },
          maturePenaltySeverity: maturePenalty.severity,
        })
        if (catalogExclusion) {
          if (isAdmin) {
            excludedForDebug.push({ id: member.id, name: member.name, reason: catalogExclusion })
          }
          continue
        }

        const prefReasons: string[] = []
        if (maturePenalty.reason) {
          prefReasons.push(maturePenalty.reason.charAt(0).toUpperCase() + maturePenalty.reason.slice(1))
        }
        const preferenceVerdict: PreferenceVerdict = {
          pillar: prefPillar,
          label: PREFERENCE_PILLAR_LABELS[prefPillar],
          reasons: prefReasons,
        }
        const cardLevel = capCatalogCardFitLevel(
          legacyLevelFromPillars(ageVerdict.pillar, prefPillar),
          {
            memberAge,
            metrics: { violence: metrics.violence, toneTags },
            maturePenaltySeverity: maturePenalty.severity,
            prefPillar,
          },
        )

        fittingMembers.push({
          id: member.id,
          name: member.name,
          emoji: member.avatarEmoji,
          avatarStyle: member.avatarStyle,
          avatarSeed: member.avatarSeed,
          avatarOptions: member.avatarOptions as Record<string, unknown> | null,
          score: guarded.score,
          level: cardLevel,
          reason: guarded.reasonOverride ?? maturePenalty.reason ?? undefined,
          ageVerdict,
          preferenceVerdict,
          hasPreferences,
        })
      }

      // Intentionally NOT sorted by score — fittingMembers inherits the
      // creation-order iteration above so members stay in the same column
      // across every card on the page. Sorting by score made the row
      // reshuffle on each card and the grid was unreadable.

      // Emit a result entry whenever there is something to show — either
      // members, a household warning, or (admin only) exclusions worth
      // explaining. The admin debug overlay reads `_debug.excluded` so the
      // bare "Shrek 2 has no avatars" cards stop being a black box.
      if (fittingMembers.length > 0 || familyWarning || (isAdmin && excludedForDebug.length > 0)) {
        const entry: {
          members: MemberFit[]
          familyWarning?: boolean
          communityFlagged?: boolean
          _debug?: { excluded: ExcludedMember[] }
        } = {
          members: fittingMembers,
        }
        if (familyWarning) entry.familyWarning = true
        if (communityFlagged) entry.communityFlagged = true
        if (isAdmin && excludedForDebug.length > 0) {
          entry._debug = { excluded: excludedForDebug }
        }
        result[media.id] = entry
      }
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error("Batch family fit error:", error)
    return NextResponse.json(
      { error: "Erreur lors du calcul" },
      { status: 500 }
    )
  }
}
