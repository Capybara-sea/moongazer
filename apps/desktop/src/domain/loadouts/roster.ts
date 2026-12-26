// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { names } from "@/domain/gameData"
import type { Character } from "@/domain/good"
import { lookup } from "@/domain/names"
import { lang } from "@/i18n"

export const TIERS = ["favorite", "liked", "neutral", "collection"] as const
export type Tier = (typeof TIERS)[number]
export type Favorite = "favorite" | "liked"
export type Favorites = Partial<Record<string, Favorite>>
export type Member = Character | { key: string; level?: undefined }

export type RosterFilter = {
  tier: Tier | "all"
  query: string
  ownedOnly: boolean
}

export const ALL_CHARACTERS: RosterFilter = { tier: "all", query: "", ownedOnly: false }

// Only explicit choices persist. The unowned have no investment to classify.
export function tierFor(member: Member, favorites?: Favorites): Tier | undefined {
  if (favorites && Object.hasOwn(favorites, member.key)) return favorites[member.key]
  if (member.level === undefined) return
  const { level, ascension, talent } = member
  return level >= 80 && ascension >= 6 && Math.max(talent.auto, talent.skill, talent.burst) >= 9
    ? "neutral"
    : "collection"
}

/** All unmarked characters retain the view's own sort order. */
export function favoriteRank(key: string, favorites?: Favorites) {
  const mark = favorites?.[key]
  return mark === "favorite" ? 0 : mark === "liked" ? 1 : 2
}

export function rosterFor(characters: readonly Character[]) {
  const owned = new Map(characters.map(c => [c.key, c]))
  return [...new Set([...owned.keys(), ...Object.keys(names.characters)])]
    .map(key => ({
      member: owned.get(key) ?? { key, level: undefined },
      name: lookup("characters", key).name,
    }))
    .sort(
      (a, b) =>
        (b.member.level ?? -1) - (a.member.level ?? -1) || a.name.localeCompare(b.name, lang),
    )
}

export function visibleRoster(
  roster: ReturnType<typeof rosterFor>,
  favorites: Favorites | undefined,
  filter: RosterFilter,
) {
  const query = filter.query.trim().toLowerCase()
  return roster
    .filter(
      ({ member, name }) =>
        (!filter.ownedOnly || member.level !== undefined) &&
        (filter.tier === "all" || tierFor(member, favorites) === filter.tier) &&
        name.toLowerCase().includes(query),
    )
    .sort((a, b) => favoriteRank(a.member.key, favorites) - favoriteRank(b.member.key, favorites))
}

export function groupedCharacters(members: readonly Member[], favorites?: Favorites) {
  const rank = (tier?: Tier) => (tier ? TIERS.indexOf(tier) : TIERS.length)
  return members
    .map(member => ({ member, tier: tierFor(member, favorites) }))
    .sort((a, b) => rank(a.tier) - rank(b.tier) || (b.member.level ?? -1) - (a.member.level ?? -1))
}
