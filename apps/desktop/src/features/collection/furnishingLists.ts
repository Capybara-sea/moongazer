// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  byCharacter,
  FURNISHING_SETS,
  type FurnishingView,
  type SetRow,
  setsNeed,
} from "@/domain/furnishing"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { fitsPicks } from "@/lib/picks"
import type {
  FurnishingListView,
  GettingFilter,
  SetFilter,
  SetPlace,
} from "@/stores/realmListStore"

const t = text.furnishingPage

/** Whether a name holds the search, `query` trimmed and in lower case. */
const has = (name: string, query: string) => name.toLowerCase().includes(query)

/**
 * The sets the filter keeps, which every view is built from, each with the companions to show:
 * only those to claim when the list is of those, else all.
 */
export function keptSets(rows: SetRow[], filter: SetFilter): SetRow[] {
  if (filter === "all") return rows
  if (filter === "notLearned") return rows.filter(row => !row.learned)
  return rows
    .filter(row => row.claimable > 0)
    .map(row => ({ ...row, companions: row.companions.filter(c => c.status === "claimable") }))
}

/** The kept sets, as the search and the place column leave them: by set, companion or furnishing. */
export function listedSets(kept: SetRow[], query: string, place: readonly SetPlace[] = []) {
  return kept.filter(
    row =>
      fitsPicks(place, p => p === (row.info.outdoor ? "outdoor" : "indoor")) &&
      (!query ||
        has(row.info.name, query) ||
        row.companions.some(c => has(lookup("characters", c.character).name, query)) ||
        row.units.some(u => has(u.info.name, query))),
  )
}

/** The kept sets' companions, as the search leaves them. */
export function listedCharacters(kept: SetRow[], query: string) {
  return byCharacter(kept).filter(
    p =>
      !query ||
      has(lookup("characters", p.character).name, query) ||
      p.sets.some(set => has(set.info.name, query)),
  )
}

/**
 * The furnishings the kept sets need, only the lacking ones with `onlyShort`, and only those come
 * by as the getting column picks.
 */
export function listedNeed(
  need: ReturnType<typeof setsNeed>,
  onlyShort: boolean,
  query: string,
  getting: readonly GettingFilter[] = [],
) {
  return need.items.filter(
    item =>
      (!onlyShort || (item.short ?? 0) > 0) &&
      fitsPicks(getting, g => g === item.getting) &&
      (!query || [item.info.name, ...item.sets].some(name => has(name, query))),
  )
}

/** Why the filter alone keeps no set, when it does not. */
export function nothingKept(view: FurnishingView, filter: SetFilter) {
  if (filter === "claimable" && view.claimable === 0) return t.allClaimed
  if (filter === "notLearned" && view.learned === FURNISHING_SETS.length) return t.allLearned
  return undefined
}

/** How many entries each view has with nothing filtered. */
export function viewTotals(
  view: FurnishingView,
  materials: Map<string, number>,
): Record<FurnishingListView, number> {
  return {
    sets: view.rows.length,
    characters: byCharacter(view.rows).length,
    furnishings: setsNeed(view.rows, view.bag, materials).items.length,
  }
}

type Filters = {
  sets: SetFilter
  onlyShort: boolean
  query: string
  place: readonly SetPlace[]
  getting: readonly GettingFilter[]
}

/** How many entries the view lists, for the toolbar's count. */
export function listedCount(
  view: FurnishingView,
  materials: Map<string, number>,
  of: FurnishingListView,
  { sets, onlyShort, query, place, getting }: Filters,
) {
  const q = query.trim().toLowerCase()
  const kept = keptSets(view.rows, sets)
  if (of === "sets") return listedSets(kept, q, place).length
  if (of === "characters") return listedCharacters(kept, q).length
  return listedNeed(setsNeed(kept, view.bag, materials), view.bag && onlyShort, q, getting).length
}
