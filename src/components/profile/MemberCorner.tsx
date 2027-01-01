"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import {
  Loader2,
  Heart,
  ThumbsUp,
  Meh,
  Ghost,
  Frown,
  Baby,
  UserX,
  Edit2,
  Check,
  X,
  Sparkles,
  Film,
  Shield,
  Star,
  BarChart3,
  Tag,
  AlertTriangle,
  Bookmark,
  Eye,
  ThumbsDown,
  Pencil,
  Trash2,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import {
  VALID_REACTIONS,
  reactionLabelFr,
  type ReactionValue,
} from "@/lib/reaction-types"
import { CompletionMeter } from "./CompletionMeter"
import { InterestsEditor } from "./InterestsEditor"
import { MediaSearchAdd } from "./MediaSearchAdd"
import { QuizAnchorPicker, type AnchorEntry } from "./QuizAnchorPicker"
import {
  topInferredPreferences,
  effectiveSensitivity,
  type MemberVector,
} from "@/lib/preference-vector"
import { MemberAvatar } from "@/components/ui/MemberAvatar"
import { AvatarPicker, defaultAvatarValue, type AvatarValue } from "@/components/ui/AvatarPicker"
import { toMediaRouteId } from "@/lib/media-route"
import { hasActionablePreferences, isProfileComplete } from "@/lib/family-fit-score"
import type { MediaType } from "@/lib/types"
import { BIRTH_MONTHS_FR, BIRTH_MONTH_REQUIRED_MESSAGE, isBirthMonthMissing, parseBirthMonth } from "@/lib/birth-date"
import { cn, formatAgeFromBirthYear, formatRelativeTimeFr } from "@/lib/utils"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Reaction {
  id: string
  reaction: string
  source: "organic" | "quiz_anchor"
  note: string | null
  createdAt: string
  media: {
    id: string
    title: string
    posterUrl: string | null
    type: string
    expertAgeRec: number | null
    genres: string[]
  }
}

interface MemberData {
  id: string
  name: string
  birthYear: number | null
  birthMonth: number | null
  avatarEmoji: string
  avatarStyle?: string | null
  avatarSeed?: string | null
  avatarOptions?: Record<string, unknown> | null
  favoriteGenres: string[]
  dislikedGenres: string[]
  interests: string[]
  sensitivityViolence: number
  sensitivityScary: number
  sensitivitySexual: number
  sensitivityLanguage: number
  sensitivitySubstances: number
  preferPositiveMessages: number
  preferRoleModels: number
  preferEducational: number
  avoidTopics: string[]
  useCustomSettings: boolean
  reactions: Reaction[]
  memberVector?: MemberVector | null
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Icon + color per reaction type. Labels come from the shared vocabulary
// (reactionLabelFr, which also adapts "Déjà vu/joué/lu" to the media type).
// MUST cover every ReactionValue — the reaction-types sync test enforces it,
// so a poster-bar tap ("à voir", "déjà vu", "pas pour nous") can never show
// up unlabeled in the history again.
export const REACTION_STYLE: Record<ReactionValue, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  WATCHED: { icon: Eye, color: "text-indigo-500" },
  LOVED: { icon: Heart, color: "text-red-500" },
  LIKED: { icon: ThumbsUp, color: "text-green-500" },
  OK: { icon: Meh, color: "text-yellow-500" },
  SCARED: { icon: Ghost, color: "text-purple-500" },
  BORED: { icon: Frown, color: "text-gray-500 dark:text-neutral-400" },
  TOO_YOUNG: { icon: Baby, color: "text-blue-500" },
  TOO_OLD: { icon: UserX, color: "text-orange-500" },
  NOT_FOR_ME: { icon: ThumbsDown, color: "text-slate-500" },
  WANTS_TO_WATCH: { icon: Bookmark, color: "text-sky-600" },
}

const TYPE_LABELS: Record<string, string> = {
  MOVIE: "Film",
  TV: "Série",
  GAME: "Jeu",
  BOOK: "Livre",
  APP: "App",
}

const SENSITIVITY_LABELS: Record<number, string> = {
  0: "Pas gêné(e)",
  1: "Un peu sensible",
  2: "Assez sensible",
  3: "Très sensible",
}

const PREFERENCE_LABELS: Record<number, string> = {
  0: "Indifférent",
  1: "Apprécié",
  2: "Important",
  3: "Essentiel",
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface MemberCornerProps {
  memberId: string
}

export function MemberCorner({ memberId }: MemberCornerProps) {
  const [member, setMember] = useState<MemberData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Edit state
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState("")
  const [editBirthYear, setEditBirthYear] = useState("")
  const [editBirthMonth, setEditBirthMonth] = useState("")
  const [editAvatar, setEditAvatar] = useState("")
  const [editAvatarValue, setEditAvatarValue] = useState<AvatarValue>(defaultAvatarValue())
  const [savingProfile, setSavingProfile] = useState(false)

  // Interests save state
  const [savingInterests, setSavingInterests] = useState(false)
  const [interestsSaved, setInterestsSaved] = useState(false)

  // Filter state for favorites tab
  const [typeFilter, setTypeFilter] = useState<string>("all")

  useEffect(() => {
    async function load() {
      try {
        const [memberRes, prefsRes] = await Promise.all([
          fetch(`/api/user/family/${memberId}`),
          fetch(`/api/user/family/${memberId}/preferences`),
        ])

        if (!memberRes.ok) {
          setError("Membre non trouvé")
          return
        }

        const memberData = await memberRes.json()
        const prefsData = prefsRes.ok ? await prefsRes.json() : null

        const fm = memberData.familyMember
        const prefs = prefsData?.member

        setMember({
          id: fm.id,
          name: fm.name,
          birthYear: fm.birthYear,
          birthMonth: fm.birthMonth ?? null,
          avatarEmoji: fm.avatarEmoji,
          avatarStyle: fm.avatarStyle ?? null,
          avatarSeed: fm.avatarSeed ?? null,
          avatarOptions: fm.avatarOptions ?? null,
          favoriteGenres: prefs?.favoriteGenres ?? fm.favoriteGenres ?? [],
          dislikedGenres: prefs?.dislikedGenres ?? fm.dislikedGenres ?? [],
          interests: prefs?.interests ?? fm.interests ?? [],
          sensitivityViolence: prefs?.sensitivityViolence ?? 2,
          sensitivityScary: prefs?.sensitivityScary ?? 2,
          sensitivitySexual: prefs?.sensitivitySexual ?? 3,
          sensitivityLanguage: prefs?.sensitivityLanguage ?? 2,
          sensitivitySubstances: prefs?.sensitivitySubstances ?? 2,
          preferPositiveMessages: prefs?.preferPositiveMessages ?? 1,
          preferRoleModels: prefs?.preferRoleModels ?? 1,
          preferEducational: prefs?.preferEducational ?? 1,
          avoidTopics: prefs?.avoidTopics ?? [],
          useCustomSettings: prefs?.useCustomSettings ?? false,
          reactions: fm.reactions ?? [],
          memberVector: (fm.memberVector as MemberVector | null) ?? null,
        })
      } catch {
        setError("Erreur de connexion")
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [memberId])

  // ---------- Loading ----------
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (error || !member) {
    return (
      <div className="text-center py-16">
        <p className="text-gray-500 dark:text-neutral-400 mb-4">{error || "Erreur inconnue"}</p>
        <Button asChild variant="outline">
          <Link href="/profil">Retour au profil</Link>
        </Button>
      </div>
    )
  }

  const memberAge = member.birthYear != null ? formatAgeFromBirthYear(member.birthYear, member.birthMonth) : null

  // ---------- Handlers ----------

  const startEditing = () => {
    setEditName(member.name)
    setEditBirthYear(member.birthYear?.toString() ?? "")
    setEditBirthMonth(member.birthMonth?.toString() ?? "")
    setEditAvatar(member.avatarEmoji)
    if (member.avatarStyle && member.avatarSeed) {
      setEditAvatarValue({ style: member.avatarStyle, seed: member.avatarSeed, options: member.avatarOptions ?? undefined })
    } else {
      setEditAvatarValue(defaultAvatarValue())
    }
    setEditing(true)
  }

  const saveProfile = async () => {
    if (isBirthMonthMissing(editBirthYear, editBirthMonth)) return
    setSavingProfile(true)
    try {
      const res = await fetch(`/api/user/family/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim() || member.name,
          birthYear: editBirthYear ? parseInt(editBirthYear) : null,
          birthMonth: editBirthYear ? parseBirthMonth(editBirthMonth) : null,
          avatarEmoji: editAvatar,
          avatarStyle: editAvatarValue.style,
          avatarSeed: editAvatarValue.seed,
          avatarOptions: editAvatarValue.options ?? null,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        setMember((prev) => prev ? {
          ...prev,
          name: data.familyMember.name,
          birthYear: data.familyMember.birthYear,
          birthMonth: data.familyMember.birthMonth ?? null,
          avatarEmoji: data.familyMember.avatarEmoji,
          avatarStyle: data.familyMember.avatarStyle ?? null,
          avatarSeed: data.familyMember.avatarSeed ?? null,
          avatarOptions: data.familyMember.avatarOptions ?? null,
        } : prev)
        setEditing(false)
      }
    } catch {
      // Silently fail
    } finally {
      setSavingProfile(false)
    }
  }

  const saveInterests = async (newInterests: string[]) => {
    setMember((prev) => prev ? { ...prev, interests: newInterests } : prev)
    setSavingInterests(true)
    setInterestsSaved(false)
    try {
      await fetch(`/api/user/family/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interests: newInterests }),
      })
      setInterestsSaved(true)
      setTimeout(() => setInterestsSaved(false), 2000)
    } catch {
      // Silently fail
    } finally {
      setSavingInterests(false)
    }
  }

  const handleMediaAdded = (media: { id: string; title: string; posterUrl: string | null; type: string }) => {
    setMember((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        reactions: [
          {
            id: `temp-${Date.now()}`,
            reaction: "LOVED",
            source: "organic",
            note: null,
            createdAt: new Date().toISOString(),
            media: {
              id: media.id,
              title: media.title,
              posterUrl: media.posterUrl,
              type: media.type,
              expertAgeRec: null,
              genres: [],
            },
          },
          ...prev.reactions,
        ],
      }
    })
  }

  const removeReaction = async (mediaId: string) => {
    const prev = member.reactions
    setMember((m) => m ? { ...m, reactions: m.reactions.filter((r) => r.media.id !== mediaId) } : m)
    try {
      const res = await fetch(`/api/user/reaction?familyMemberId=${memberId}&mediaId=${mediaId}`, {
        method: "DELETE",
      })
      if (!res.ok) {
        setMember((m) => m ? { ...m, reactions: prev } : m)
      }
    } catch {
      setMember((m) => m ? { ...m, reactions: prev } : m)
    }
  }

  // Correct a past reaction in place (parent oversight: "no, Eliott didn't
  // love it, he was scared"). Optimistic swap; the POST upserts on the
  // [member, media] unique key so the server state replaces atomically.
  const changeReaction = async (mediaId: string, newReaction: ReactionValue) => {
    const prev = member.reactions
    setMember((m) =>
      m
        ? {
            ...m,
            reactions: m.reactions.map((r) =>
              r.media.id === mediaId ? { ...r, reaction: newReaction } : r,
            ),
          }
        : m,
    )
    try {
      const res = await fetch("/api/user/reaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyMemberId: memberId, mediaId, reaction: newReaction }),
      })
      if (!res.ok) {
        setMember((m) => (m ? { ...m, reactions: prev } : m))
      }
    } catch {
      setMember((m) => (m ? { ...m, reactions: prev } : m))
    }
  }

  // Syncs local state with QuizAnchorPicker output. The picker calls the
  // /api/user/reaction endpoint itself; we just need to reflect adds/removals
  // in the in-memory member.reactions list so the rest of the UI updates.
  const handleAnchorChange = (
    reactionType: "LOVED" | "NOT_FOR_ME",
    newPicks: AnchorEntry[],
  ) => {
    setMember((prev) => {
      if (!prev) return prev
      const newIds = new Set(newPicks.map((p) => p.id))
      // Keep everything that isn't this exact (reaction × source=quiz_anchor)
      // pairing, then re-append the new picks.
      const kept = prev.reactions.filter(
        (r) => !(r.source === "quiz_anchor" && r.reaction === reactionType),
      )
      const fresh: Reaction[] = newPicks
        .filter((p) => {
          // If it already existed before (we just kept it under a different
          // sentiment), skip — defensive though should not happen since the
          // picker enforces no-overlap via alreadyTaken.
          return !kept.some((k) => k.media.id === p.id)
        })
        .map((p) => ({
          id: `anchor-${reactionType}-${p.id}`,
          reaction: reactionType,
          source: "quiz_anchor",
          note: null,
          createdAt: new Date().toISOString(),
          media: {
            id: p.id,
            title: p.title,
            posterUrl: p.posterUrl,
            type: p.type,
            expertAgeRec: null,
            genres: [],
          },
        }))
      // Combine: kept reactions, plus re-resolved picks for this reaction type,
      // ensuring we don't drop existing ones the user didn't touch.
      const existingPicksOfType = prev.reactions.filter(
        (r) => r.source === "quiz_anchor" && r.reaction === reactionType && newIds.has(r.media.id),
      )
      const trulyFresh = fresh.filter(
        (f) => !existingPicksOfType.some((e) => e.media.id === f.media.id),
      )
      return {
        ...prev,
        reactions: [...kept, ...existingPicksOfType, ...trulyFresh],
      }
    })
  }

  // ---------- Derived data ----------

  const existingMediaIds = new Set(member.reactions.map((r) => r.media.id))
  // Watch-history view excludes quiz anchors so the Favorites tab reflects
  // real interactions, not declarations from the quiz.
  const organicReactions = member.reactions.filter((r) => r.source !== "quiz_anchor")
  const anchorReactions = member.reactions.filter((r) => r.source === "quiz_anchor")
  const lovedAnchorEntries = anchorReactions
    .filter((r) => r.reaction === "LOVED")
    .map((r) => ({
      id: r.media.id,
      title: r.media.title,
      posterUrl: r.media.posterUrl,
      type: r.media.type,
    }))
  const dislikedAnchorEntries = anchorReactions
    .filter((r) => r.reaction === "NOT_FOR_ME")
    .map((r) => ({
      id: r.media.id,
      title: r.media.title,
      posterUrl: r.media.posterUrl,
      type: r.media.type,
    }))
  const lovedCount = organicReactions.filter((r) => r.reaction === "LOVED").length
  const filteredReactions = typeFilter === "all"
    ? organicReactions
    : organicReactions.filter((r) => r.media.type === typeFilter)

  const uniqueTypes = [...new Set(organicReactions.map((r) => r.media.type))]

  // Quiz/preferences state, three tiers:
  //  - empty     : no actionable preferences → "Faire le quiz"
  //  - partial   : has some preferences but not fully set up → "Compléter"
  //  - complete  : curated genres + tuned sensitivity → "Refaire"
  const prefsActionable = hasActionablePreferences(member)
  const prefsComplete = isProfileComplete(member)
  const prefsState: "empty" | "partial" | "complete" = !prefsActionable
    ? "empty"
    : prefsComplete
      ? "complete"
      : "partial"

  // ---------- Render ----------

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <MemberAvatar
          avatarStyle={member.avatarStyle}
          avatarSeed={member.avatarSeed}
          avatarOptions={member.avatarOptions}
          avatarEmoji={member.avatarEmoji}
          name={member.name}
          size={56}
        />
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[var(--color-ink)]">
            Le coin de {member.name}
          </h1>
          {memberAge != null && (
            <p className="text-sm text-gray-500 dark:text-neutral-400">{memberAge}</p>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="w-full grid grid-cols-3">
          <TabsTrigger value="overview">Aperçu</TabsTrigger>
          <TabsTrigger value="favorites">Historique</TabsTrigger>
          <TabsTrigger value="preferences">Préférences</TabsTrigger>
        </TabsList>

        {/* ================================================================ */}
        {/* TAB: Overview                                                     */}
        {/* ================================================================ */}
        <TabsContent value="overview" className="space-y-4 mt-4">
          {/* Identity card */}
          <Card>
            <CardContent className="p-5">
              {!editing ? (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <MemberAvatar
                      avatarStyle={member.avatarStyle}
                      avatarSeed={member.avatarSeed}
                      avatarOptions={member.avatarOptions}
                      avatarEmoji={member.avatarEmoji}
                      name={member.name}
                      size={40}
                    />
                    <div>
                      <h3 className="font-semibold text-gray-900 dark:text-[var(--color-ink)]">{member.name}</h3>
                      <p className="text-sm text-gray-500 dark:text-neutral-400">
                        {memberAge != null ? memberAge : "Âge non renseigné"}
                        {member.birthYear != null && ` (né en ${member.birthYear})`}
                      </p>
                      {isBirthMonthMissing(member.birthYear, member.birthMonth) && (
                        <button
                          type="button"
                          onClick={startEditing}
                          className="mt-1 text-xs font-semibold text-amber-700 underline underline-offset-2 dark:text-amber-400"
                        >
                          Ajouter le mois de naissance
                        </button>
                      )}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={startEditing}>
                    <Edit2 className="h-4 w-4 mr-1" />
                    Modifier
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-sm font-medium text-gray-700 dark:text-neutral-300">Prénom</label>
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="editBirthMonth" className="text-sm font-medium text-gray-700 dark:text-neutral-300">Naissance</label>
                      <select
                        id="editBirthMonth"
                        aria-label="Mois de naissance"
                        value={editBirthMonth}
                        onChange={(e) => setEditBirthMonth(e.target.value)}
                        className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                      >
                        <option value="">Mois</option>
                        {BIRTH_MONTHS_FR.map((month, i) => (
                          <option key={month} value={i + 1}>{month}</option>
                        ))}
                      </select>
                      <Input
                        aria-label="Année de naissance"
                        type="number"
                        value={editBirthYear}
                        onChange={(e) => setEditBirthYear(e.target.value)}
                        placeholder="ex: 2015"
                        min={1920}
                        max={new Date().getFullYear()}
                        className="mt-2"
                      />
                      {isBirthMonthMissing(editBirthYear, editBirthMonth) && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400" role="status">
                          {BIRTH_MONTH_REQUIRED_MESSAGE}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-neutral-300">Avatar</label>
                    <div className="mt-2">
                      <AvatarPicker value={editAvatarValue} onChange={setEditAvatarValue} />
                    </div>
                  </div>

                  <div className="flex gap-2 justify-end">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                      Annuler
                    </Button>
                    <Button size="sm" onClick={saveProfile} disabled={savingProfile || isBirthMonthMissing(editBirthYear, editBirthMonth)}>
                      {savingProfile ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Check className="h-4 w-4 mr-1" />}
                      Enregistrer
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Completion meter */}
          <Card>
            <CardContent className="p-5">
              <CompletionMeter member={member} reactionCount={organicReactions.length} />
            </CardContent>
          </Card>

          {/* Quick stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card>
              <CardContent className="p-4 text-center">
                <BarChart3 className="h-5 w-5 mx-auto text-gray-400 dark:text-neutral-500 mb-1" />
                <p className="text-2xl font-bold text-gray-900 dark:text-[var(--color-ink)]">{organicReactions.length}</p>
                <p className="text-xs text-gray-500 dark:text-neutral-400">Réactions</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <Heart className="h-5 w-5 mx-auto text-red-400 mb-1" />
                <p className="text-2xl font-bold text-gray-900 dark:text-[var(--color-ink)]">{lovedCount}</p>
                <p className="text-xs text-gray-500 dark:text-neutral-400">Adorés</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <Tag className="h-5 w-5 mx-auto text-violet-400 mb-1" />
                <p className="text-2xl font-bold text-gray-900 dark:text-[var(--color-ink)]">{member.favoriteGenres.length}</p>
                <p className="text-xs text-gray-500 dark:text-neutral-400">Genres</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <Sparkles className="h-5 w-5 mx-auto text-amber-400 mb-1" />
                {prefsState === "complete" ? (
                  <>
                    <p className="text-sm font-bold text-emerald-600">Complété</p>
                    <p className="text-xs text-gray-500 dark:text-neutral-400">Quiz</p>
                  </>
                ) : prefsState === "partial" ? (
                  <>
                    <p className="text-sm font-bold text-sky-600">Partiel</p>
                    <p className="text-xs text-gray-500 dark:text-neutral-400">Quiz</p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-amber-600">À faire</p>
                    <p className="text-xs text-gray-500 dark:text-neutral-400">Quiz</p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Interests */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Centres d&apos;intérêt</CardTitle>
                {savingInterests && <Loader2 className="h-4 w-4 animate-spin text-gray-400 dark:text-neutral-500" />}
                {interestsSaved && <span className="text-xs text-emerald-600 flex items-center gap-1"><Check className="h-3 w-3" /> Enregistré</span>}
              </div>
            </CardHeader>
            <CardContent>
              <InterestsEditor
                interests={member.interests}
                onChange={saveInterests}
                memberName={member.name}
              />
            </CardContent>
          </Card>

          {/* Phase 2 transparency — only renders once the member has enough
              evidence for the vector to mean anything. */}
          {member.memberVector && member.memberVector.evidenceCount >= 3 && (
            <BehavioralProfilePanel
              memberName={member.name}
              vector={member.memberVector}
              statedSensitivity={{
                violence: member.sensitivityViolence,
                sexual: member.sensitivitySexual,
                language: member.sensitivityLanguage,
                substances: member.sensitivitySubstances,
              }}
            />
          )}

          {/* Recent activity — organic reactions only (quiz anchors are
              declarations, not watch events). */}
          {organicReactions.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Activité récente</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {organicReactions.slice(0, 5).map((reaction) => {
                  const style = REACTION_STYLE[reaction.reaction as ReactionValue]
                  const Icon = style?.icon || Meh
                  const routeId = toMediaRouteId(reaction.media.type as MediaType, reaction.media.id)

                  return (
                    <Link
                      key={reaction.id}
                      href={`/media/${routeId}`}
                      className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                    >
                      {reaction.media.posterUrl ? (
                        <Image
                          src={reaction.media.posterUrl}
                          alt=""
                          width={32}
                          height={48}
                          className="w-8 h-12 object-cover rounded flex-shrink-0"
                          unoptimized
                        />
                      ) : (
                        <div className="w-8 h-12 bg-gray-100 dark:bg-white/10 rounded flex items-center justify-center flex-shrink-0">
                          <Film className="h-4 w-4 text-gray-400 dark:text-neutral-500" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-[var(--color-ink)] truncate">{reaction.media.title}</p>
                        <p className="text-xs text-gray-400 dark:text-neutral-500">
                          {TYPE_LABELS[reaction.media.type] || reaction.media.type}
                          {reaction.createdAt && (
                            <> · {formatRelativeTimeFr(reaction.createdAt)}</>
                          )}
                        </p>
                      </div>
                      <span className={cn("flex items-center gap-1 text-xs font-medium", style?.color)}>
                        <Icon className="h-3.5 w-3.5" />
                        {reactionLabelFr(reaction.reaction, reaction.media.type)}
                      </span>
                    </Link>
                  )
                })}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB: Favorites                                                    */}
        {/* ================================================================ */}
        <TabsContent value="favorites" className="space-y-4 mt-4">
          {/* Titres repères — quiz anchors. Always-editable, persists across
              the quiz and the corner. */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Bookmark className="h-4 w-4 text-violet-500 dark:text-violet-300" />
                Ses titres repères
              </CardTitle>
              <p className="text-xs text-gray-500 dark:text-neutral-400 mt-1">
                Quelques titres adorés (et à éviter) pour affiner les recommandations.
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400 mb-2 flex items-center gap-1.5">
                  <Heart className="h-3 w-3 text-rose-500" />
                  Adore
                </h4>
                <QuizAnchorPicker
                  memberId={memberId}
                  memberName={member.name}
                  sentiment="love"
                  picks={lovedAnchorEntries}
                  alreadyTaken={new Set([
                    ...lovedAnchorEntries.map((e) => e.id),
                    ...dislikedAnchorEntries.map((e) => e.id),
                  ])}
                  onChange={(newPicks) => handleAnchorChange("LOVED", newPicks)}
                />
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400 mb-2 flex items-center gap-1.5">
                  <X className="h-3 w-3 text-slate-500" />
                  À éviter
                </h4>
                <QuizAnchorPicker
                  memberId={memberId}
                  memberName={member.name}
                  sentiment="dislike"
                  picks={dislikedAnchorEntries}
                  alreadyTaken={new Set([
                    ...lovedAnchorEntries.map((e) => e.id),
                    ...dislikedAnchorEntries.map((e) => e.id),
                  ])}
                  onChange={(newPicks) => handleAnchorChange("NOT_FOR_ME", newPicks)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Watch history search (organic reactions) */}
          <MediaSearchAdd
            memberId={memberId}
            memberName={member.name}
            existingMediaIds={existingMediaIds}
            onAdded={handleMediaAdded}
          />

          {/* Type filter */}
          {uniqueTypes.length > 1 && (
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => setTypeFilter("all")}
                className={cn(
                  "px-3 py-1 rounded-full text-xs font-medium transition-colors",
                  typeFilter === "all"
                    ? "bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300"
                    : "bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-neutral-300 hover:bg-gray-200 dark:hover:bg-white/[0.14]"
                )}
              >
                Tous ({organicReactions.length})
              </button>
              {uniqueTypes.map((type) => {
                const count = organicReactions.filter((r) => r.media.type === type).length
                return (
                  <button
                    key={type}
                    onClick={() => setTypeFilter(type)}
                    className={cn(
                      "px-3 py-1 rounded-full text-xs font-medium transition-colors",
                      typeFilter === type
                        ? "bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300"
                        : "bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-neutral-300 hover:bg-gray-200 dark:hover:bg-white/[0.14]"
                    )}
                  >
                    {TYPE_LABELS[type] || type}s ({count})
                  </button>
                )
              })}
            </div>
          )}

          {/* Media grid */}
          {filteredReactions.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filteredReactions.map((reaction) => {
                const style = REACTION_STYLE[reaction.reaction as ReactionValue]
                const Icon = style?.icon || Meh
                const routeId = toMediaRouteId(reaction.media.type as MediaType, reaction.media.id)
                const currentLabel = reactionLabelFr(reaction.reaction, reaction.media.type)

                return (
                  <div key={reaction.id} className="group relative">
                    <Link href={`/media/${routeId}`}>
                      <div className="aspect-[2/3] rounded-xl overflow-hidden bg-gray-100 dark:bg-white/10 relative">
                        {reaction.media.posterUrl ? (
                          <Image
                            src={reaction.media.posterUrl}
                            alt={reaction.media.title}
                            fill
                            className="object-cover"
                            unoptimized
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Film className="h-8 w-8 text-gray-300 dark:text-neutral-600" />
                          </div>
                        )}

                        {/* Hover overlay */}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                      </div>
                    </Link>

                    {/* Correction menu — the reaction badge IS the trigger.
                        Parents can re-qualify any past reaction ("il n'a pas
                        adoré, il a eu peur") or remove it entirely. Always
                        tappable (no hover needed) so it works on iPad/mobile. */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          onClick={(e) => e.stopPropagation()}
                          className={cn(
                            "absolute top-2 right-2 flex items-center gap-1 pl-1.5 pr-1 py-1 rounded-full bg-white/95 shadow-sm transition-transform hover:scale-105",
                            style?.color,
                          )}
                          title={`${currentLabel} — corriger`}
                          aria-label={`Réaction : ${currentLabel}. Corriger`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <Pencil className="h-2.5 w-2.5 text-gray-400" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuLabel className="text-xs">
                          Corriger la réaction
                        </DropdownMenuLabel>
                        {VALID_REACTIONS.map((value) => {
                          const optStyle = REACTION_STYLE[value]
                          const OptIcon = optStyle.icon
                          const active = reaction.reaction === value
                          return (
                            <DropdownMenuItem
                              key={value}
                              onClick={() => {
                                if (!active) changeReaction(reaction.media.id, value)
                              }}
                              className={cn("gap-2 text-sm", active && "font-semibold")}
                            >
                              <OptIcon className={cn("h-4 w-4", optStyle.color)} />
                              {reactionLabelFr(value, reaction.media.type)}
                              {active && <Check className="h-3.5 w-3.5 ml-auto text-emerald-600" />}
                            </DropdownMenuItem>
                          )
                        })}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => removeReaction(reaction.media.id)}
                          className="gap-2 text-sm text-red-600 focus:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                          Retirer de l&apos;historique
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    <p className="mt-1.5 text-xs font-medium text-gray-900 dark:text-[var(--color-ink)] line-clamp-2">{reaction.media.title}</p>
                    <p className="text-[11px] text-gray-400 dark:text-neutral-500">
                      {currentLabel}
                      {reaction.createdAt && <> · {formatRelativeTimeFr(reaction.createdAt)}</>}
                    </p>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="text-center py-12">
              <Heart className="h-10 w-10 text-gray-200 dark:text-neutral-700 mx-auto mb-3" />
              <p className="text-sm text-gray-500 dark:text-neutral-400">
                Aucune réaction pour le moment.
              </p>
              <p className="text-xs text-gray-400 dark:text-neutral-500 mt-1">
                Réagissez sur n&apos;importe quelle affiche du site, ou utilisez la recherche
                ci-dessus pour ajouter ce que {member.name} a adoré !
              </p>
            </div>
          )}
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB: Preferences                                                  */}
        {/* ================================================================ */}
        <TabsContent value="preferences" className="space-y-4 mt-4">
          {/* Quiz status */}
          <Card className={prefsState === "complete" ? "border-emerald-200 bg-emerald-50/50" : prefsState === "partial" ? "border-sky-200 bg-sky-50/50" : "border-amber-200 bg-amber-50/50"}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Sparkles className={cn(
                    "h-5 w-5",
                    prefsState === "complete" ? "text-emerald-600" : prefsState === "partial" ? "text-sky-600" : "text-amber-600"
                  )} />
                  <div>
                    <p className="font-medium text-gray-900 dark:text-[var(--color-ink)]">
                      {prefsState === "complete"
                        ? "Quiz de préférences complété"
                        : prefsState === "partial"
                          ? "Préférences partielles"
                          : "Quiz de préférences non complété"
                      }
                    </p>
                    <p className="text-xs text-gray-500 dark:text-neutral-400">
                      {prefsState === "complete"
                        ? "Les recommandations sont personnalisées"
                        : prefsState === "partial"
                          ? "Complétez le quiz pour des recommandations plus précises"
                          : "Complétez le quiz pour de meilleures recommandations"
                      }
                    </p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Button asChild size="sm" variant={prefsState === "complete" ? "outline" : "default"}>
                    <Link href={`/profil/quiz/${memberId}`}>
                      {prefsState === "complete" ? "Refaire le quiz" : prefsState === "partial" ? "Compléter le quiz" : "Faire le quiz"}
                    </Link>
                  </Button>
                  {prefsActionable && (
                    <Link
                      href={`/profil/quiz/${memberId}?depth=deep`}
                      className="text-xs text-primary hover:underline"
                    >
                      Affiner (thèmes, intérêts…)
                    </Link>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Sensitivity */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Shield className="h-4 w-4 text-gray-400 dark:text-neutral-500" />
                Sensibilité
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <SensitivityRow label="Violence" value={member.sensitivityViolence} />
              <SensitivityRow label="Scènes effrayantes" value={member.sensitivityScary} />
              <SensitivityRow label="Contenu sexuel" value={member.sensitivitySexual} />
              <SensitivityRow label="Langage" value={member.sensitivityLanguage} />
              <SensitivityRow label="Substances" value={member.sensitivitySubstances} />
            </CardContent>
          </Card>

          {/* Positive content */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Star className="h-4 w-4 text-gray-400 dark:text-neutral-500" />
                Contenu positif
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <PreferenceRow label="Messages positifs" value={member.preferPositiveMessages} />
              <PreferenceRow label="Bons modèles" value={member.preferRoleModels} />
              <PreferenceRow label="Éducatif" value={member.preferEducational} />
            </CardContent>
          </Card>

          {/* Genres */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Film className="h-4 w-4 text-gray-400 dark:text-neutral-500" />
                Genres
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {member.favoriteGenres.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-500 dark:text-neutral-400 mb-1.5">Préférés</p>
                  <div className="flex flex-wrap gap-1.5">
                    {member.favoriteGenres.map((g) => (
                      <Badge key={g} className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">{g}</Badge>
                    ))}
                  </div>
                </div>
              )}
              {member.dislikedGenres.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-500 dark:text-neutral-400 mb-1.5">À éviter</p>
                  <div className="flex flex-wrap gap-1.5">
                    {member.dislikedGenres.map((g) => (
                      <Badge key={g} className="bg-red-100 text-red-700 hover:bg-red-100">{g}</Badge>
                    ))}
                  </div>
                </div>
              )}
              {member.favoriteGenres.length === 0 && member.dislikedGenres.length === 0 && (
                <p className="text-sm text-gray-400 dark:text-neutral-500">Aucun genre défini. Complétez le quiz pour personnaliser.</p>
              )}
            </CardContent>
          </Card>

          {/* Topics to avoid */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-gray-400 dark:text-neutral-500" />
                Sujets à éviter
              </CardTitle>
            </CardHeader>
            <CardContent>
              {member.avoidTopics.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {member.avoidTopics.map((t) => (
                    <Badge key={t} className="bg-red-100 text-red-700 hover:bg-red-100">{t}</Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400 dark:text-neutral-500">Aucun sujet à éviter défini.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SensitivityRow({ label, value }: { label: string; value: number }) {
  const colors = ["bg-emerald-200", "bg-amber-200", "bg-orange-200", "bg-red-200"]
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-gray-700 dark:text-neutral-300">{label}</span>
      <div className="flex items-center gap-2">
        <div className="flex gap-0.5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={cn(
                "w-4 h-2 rounded-full",
                i <= value ? colors[value] : "bg-gray-200 dark:bg-white/[0.14]"
              )}
            />
          ))}
        </div>
        <span className="text-xs text-gray-500 dark:text-neutral-400 w-28 text-right">{SENSITIVITY_LABELS[value]}</span>
      </div>
    </div>
  )
}

function PreferenceRow({ label, value }: { label: string; value: number }) {
  const colors = ["bg-gray-200 dark:bg-white/[0.14]", "bg-blue-200", "bg-violet-200", "bg-violet-400"]
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-gray-700 dark:text-neutral-300">{label}</span>
      <div className="flex items-center gap-2">
        <div className="flex gap-0.5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={cn(
                "w-4 h-2 rounded-full",
                i <= value ? colors[value] : "bg-gray-200 dark:bg-white/[0.14]"
              )}
            />
          ))}
        </div>
        <span className="text-xs text-gray-500 dark:text-neutral-400 w-28 text-right">{PREFERENCE_LABELS[value]}</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// BehavioralProfilePanel — Phase 2.4
//
// Surfaces the member's inferred preferences + tolerance learnings from the
// preference vector. Only renders once evidence ≥ 3 LOVED/LIKED reactions
// so the panel never lies with thin data.
// ---------------------------------------------------------------------------

const AXIS_LABELS: Record<"genre" | "topic" | "tone", string> = {
  genre: "Genre",
  topic: "Sujet",
  tone: "Ambiance",
}

const SENSITIVITY_AXIS_LABELS: Record<string, string> = {
  violence: "Violence",
  sexual: "Scènes intimes",
  language: "Langage cru",
  substances: "Substances",
}

function BehavioralProfilePanel({
  memberName,
  vector,
  statedSensitivity,
}: {
  memberName: string
  vector: MemberVector
  statedSensitivity: {
    violence: number
    sexual: number
    language: number
    substances: number
  }
}) {
  const top = topInferredPreferences(vector, 3)

  // Diff stated vs effective sensitivity on each axis — show only meaningful
  // changes (at least one step), one row per axis where it diverges.
  const tolDiff: { axis: string; stated: number; effective: number }[] = []
  const pairs = [
    ["violence", statedSensitivity.violence, vector.observedTolerances.violence] as const,
    ["sexual", statedSensitivity.sexual, vector.observedTolerances.sexNudity] as const,
    ["language", statedSensitivity.language, vector.observedTolerances.language] as const,
    ["substances", statedSensitivity.substances, vector.observedTolerances.substanceUse] as const,
  ]
  for (const [axis, stated, observed] of pairs) {
    const eff = effectiveSensitivity(stated, observed)
    if (eff !== stated) {
      tolDiff.push({ axis, stated, effective: eff })
    }
  }

  if (top.length === 0 && tolDiff.length === 0) return null

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-violet-500 dark:text-violet-300" />
          Comment {memberName} a évolué
        </CardTitle>
        <p className="text-xs text-gray-500 dark:text-neutral-400 mt-1">
          Profil affiné par {vector.evidenceCount} réaction{vector.evidenceCount > 1 ? "s" : ""} marquante{vector.evidenceCount > 1 ? "s" : ""}.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {top.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400 mb-2">
              Préférences apprises
            </h4>
            <ul className="space-y-1.5">
              {top.map((pref) => (
                <li key={`${pref.axis}-${pref.key}`} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-neutral-500 w-14 flex-shrink-0">
                      {AXIS_LABELS[pref.axis]}
                    </span>
                    <span className="text-sm text-gray-800 dark:text-neutral-200 truncate capitalize">{pref.key}</span>
                  </div>
                  <span className="text-xs text-violet-600 dark:text-violet-300 font-medium flex-shrink-0">
                    +{pref.weight.toFixed(1)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tolDiff.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400 mb-2">
              Tolérances ajustées
            </h4>
            <ul className="space-y-1.5">
              {tolDiff.map((d) => (
                <li key={d.axis} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-gray-700 dark:text-neutral-300">{SENSITIVITY_AXIS_LABELS[d.axis] ?? d.axis}</span>
                  <span className="text-xs text-gray-500 dark:text-neutral-400">
                    Annoncé <span className="font-medium">{d.stated}</span> → effectif <span className="font-medium text-emerald-600">{d.effective}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-gray-400 dark:text-neutral-500 italic mt-2">
              Les réactions de {memberName} ont assoupli ces seuils d&apos;une étape — toujours dans la limite de ce que vous avez déclaré.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
