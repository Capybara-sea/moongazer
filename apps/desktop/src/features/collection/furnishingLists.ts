// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { byCharacter, claimNeed, type FurnishingView, type SetRow } from "@/domain/furnishing"
import { lookup } from "@/domain/names"
import type { FurnishingListView, SetFilter } from "@/stores/realmListStore"

/** Whether a name holds the search, `query` trimmed and in lower case. */
const has = (name: string, query: string) => name.toLowerCase().includes(query)

/** The companions a row shows: only those to claim when the list is of those, else all. */
export function shownCompanions(row: SetRow, filter: SetFilter) {
  return filter === "claimable"
    ? row.companions.filter(c => c.status === "claimable")
    : row.companions
}

/** The sets the filter keeps, as the search leaves them. */
export function listedSets(rows: SetRow[], filter: SetFilter, query: string) {
  return rows.filter(
    row =>
      (filter === "all" || (filter === "claimable" ? row.claimable > 0 : !row.learned)) &&
      (!query ||
        has(row.info.name, query) ||
        shownCompanions(row, filter).some(c => has(lookup("characters", c.character).name, query))),
  )
}

/** The characters with rewards left, as the search leaves them. */
export function listedCharacters(view: FurnishingView, query: string) {
  return byCharacter(view.rows).filter(
    p =>
      !query ||
      has(lookup("characters", p.character).name, query) ||
      p.sets.some(set => has(set.info.name, query)),
  )
}

/** The furnishings the sets with rewards left need, only the lacking ones with `onlyShort`. */
export function listedNeed(need: ReturnType<typeof claimNeed>, onlyShort: boolean, query: string) {
  return need.items.filter(
    item =>
      (!onlyShort || (item.short ?? 0) > 0) &&
      (!query || [item.info.name, ...item.sets].some(name => has(name, query))),
  )
}

type Filters = { sets: SetFilter; onlyShort: boolean; query: string }

/** How many entries the view lists and has in all, for the toolbar's count. */
export function listedCount(
  view: FurnishingView,
  materials: Map<string, number>,
  of: FurnishingListView,
  { sets, onlyShort, query }: Filters,
) {
  const q = query.trim().toLowerCase()
  if (of === "sets") {
    return { shown: listedSets(view.rows, sets, q).length, total: view.rows.length }
  }
  if (of === "characters") {
    return { shown: listedCharacters(view, q).length, total: byCharacter(view.rows).length }
  }
  const need = claimNeed(view, materials)
  return {
    shown: listedNeed(need, view.bag && onlyShort, q).length,
    total: need.items.length,
  }
}
