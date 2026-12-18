// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Element } from "@/domain/elements"
import type { Character } from "@/domain/good"
import { characterData } from "@/domain/names"
import { lang } from "@/i18n"
import type { CharacterRarity, CharacterSort } from "@/stores/characterListStore"

type Options = {
  element: Element | null
  rarity: CharacterRarity | null
  query: string
  sort: CharacterSort
}

/** A character's artifact score by key; undefined when it has none. */
export type MarkOf = (key: string) => number | undefined

/**
 * The characters the list shows, in its order: filtered by element, rarity and by a
 * name containing the query, sorted by the chosen value, then by rarity or
 * level, then by name, all highest first. Characters without an artifact score
 * come after every scored one.
 */
export function visibleCharacters(
  characters: readonly Character[],
  options: Options,
  markOf: MarkOf,
) {
  const query = options.query.trim().toLowerCase()
  const rows = characters
    .map(character => ({ character, data: characterData(character.key) }))
    .filter(({ data }) => options.element === null || data.element === options.element)
    .filter(({ data }) => options.rarity === null || data.rarity === options.rarity)
    .filter(({ data }) => query === "" || data.name.toLowerCase().includes(query))
  const rarity = (row: (typeof rows)[number]) => row.data.rarity ?? 0
  // Scores are never negative, so -1 puts the unscored last.
  const mark = (row: (typeof rows)[number]) => markOf(row.character.key) ?? -1
  const by: Record<CharacterSort, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> =
    {
      level: (a, b) => b.character.level - a.character.level || rarity(b) - rarity(a),
      rarity: (a, b) => rarity(b) - rarity(a) || b.character.level - a.character.level,
      constellation: (a, b) =>
        b.character.constellation - a.character.constellation || rarity(b) - rarity(a),
      mark: (a, b) => mark(b) - mark(a) || rarity(b) - rarity(a),
    }
  return rows
    .sort((a, b) => by[options.sort](a, b) || a.data.name.localeCompare(b.data.name, lang))
    .map(row => row.character)
}
