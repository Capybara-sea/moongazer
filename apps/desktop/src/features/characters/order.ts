// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Element } from "@/domain/elements"
import type { Character } from "@/domain/good"
import { type Favorites, favoriteRank } from "@/domain/loadouts/roster"
import { characterData } from "@/domain/names"
import { lang } from "@/i18n"
import type { CharacterRarity, CharacterSort } from "@/stores/characterListStore"
import type { CardInfo } from "./cardInfo"

type Options = {
  element: Element | null
  rarity: CharacterRarity | null
  /** A set key; null shows every character. */
  set: string | null
  query: string
  sort: CharacterSort
  favorites?: Favorites
}

/** The card values the filter and sort read, by character key. */
export type ListInfos = ReadonlyMap<string, Pick<CardInfo, "sets" | "mark">>

/**
 * The characters the list shows, in its order: filtered by element, rarity, a set
 * on the card (two or more pieces) and a name containing the query, sorted by the
 * chosen value, then by rarity or level, then by name, all highest first.
 * Characters without an artifact score come after every scored one.
 */
export function visibleCharacters(
  characters: readonly Character[],
  options: Options,
  infos: ListInfos,
) {
  const query = options.query.trim().toLowerCase()
  const rows = characters
    .map(character => ({ character, data: characterData(character.key) }))
    .filter(({ data }) => options.element === null || data.element === options.element)
    .filter(({ data }) => options.rarity === null || data.rarity === options.rarity)
    .filter(
      ({ character }) =>
        options.set === null ||
        infos.get(character.key)?.sets?.some(set => set.key === options.set) === true,
    )
    .filter(({ data }) => query === "" || data.name.toLowerCase().includes(query))
  const rarity = (row: (typeof rows)[number]) => row.data.rarity ?? 0
  // Scores are never negative, so -1 puts the unscored last.
  const mark = (row: (typeof rows)[number]) => infos.get(row.character.key)?.mark?.total ?? -1
  const by: Record<CharacterSort, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> =
    {
      level: (a, b) => b.character.level - a.character.level || rarity(b) - rarity(a),
      rarity: (a, b) => rarity(b) - rarity(a) || b.character.level - a.character.level,
      constellation: (a, b) =>
        b.character.constellation - a.character.constellation || rarity(b) - rarity(a),
      mark: (a, b) => mark(b) - mark(a) || rarity(b) - rarity(a),
    }
  return rows
    .sort(
      (a, b) =>
        favoriteRank(a.character.key, options.favorites) -
          favoriteRank(b.character.key, options.favorites) ||
        by[options.sort](a, b) ||
        a.data.name.localeCompare(b.data.name, lang),
    )
    .map(row => row.character)
}

/**
 * The picked set, or null when no card shows it: a set picked in another snapshot is treated as
 * no set, so the list and the detail page's order agree.
 */
export function shownSet(infos: ListInfos, set: string | null) {
  if (set === null) return null
  for (const info of infos.values()) {
    if (info.sets?.some(s => s.key === set)) return set
  }
  return null
}

/**
 * The sets on the characters' cards, by name, with how many characters show each,
 * as options of the set filter.
 */
export function setOptions(infos: ListInfos) {
  const sets = new Map<string, { value: string; label: string; count: number }>()
  for (const info of infos.values()) {
    for (const { key, name } of info.sets ?? []) {
      const set = sets.get(key)
      if (set) set.count++
      else sets.set(key, { value: key, label: name, count: 1 })
    }
  }
  return [...sets.values()].sort((a, b) => a.label.localeCompare(b.label, lang))
}
