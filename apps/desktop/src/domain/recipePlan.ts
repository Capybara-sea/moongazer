// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Account } from "./account"
import { RECIPES } from "./cooking"
import { lookup } from "./names"

export const SPECIAL_RECIPES = RECIPES.flatMap(info => {
  const special = info.special
  if (!special) return []
  const character = lookup("characters", special.character)
  const dish = lookup("materials", special.dish)
  const percent = special.dish === "StormcrestPie" ? 10 : info.rarity === 1 ? 20 : 15
  return [{ info, special, character, dish, percent }]
})

export type Preset = "520" | "2000" | "birthday"
/** A selected recipe follows the preset until its target is edited. */
export type Targets = ReadonlyMap<number, number | null>

export function matchingRecipes(query: string, owned?: ReadonlySet<string>) {
  const q = query.trim().toLowerCase()
  return SPECIAL_RECIPES.filter(
    ({ info, special, character, dish }) =>
      (!owned || owned.has(special.character)) &&
      [character.name, dish.name, info.name].some(name => name.toLowerCase().includes(q)),
  )
}

export function recipePlan(targets: Targets, preset: Preset, account?: Account) {
  const bag = account?.materials.size ? account.materials : undefined
  const levels = account?.collections?.recipeLevels
  const need = new Map<string, number>()
  const dishes = SPECIAL_RECIPES.flatMap(recipe => {
    const { info, special, percent } = recipe
    const custom = targets.get(info.id)
    if (custom === undefined) return []
    const target = custom ?? (preset === "birthday" ? special.birthday : Number(preset))
    const have = bag ? (bag.get(special.dish) ?? 0) : undefined
    const missing = Math.max(0, target - (have ?? 0))
    // Round each dish separately. Shared ingredients draw from the bag only once.
    const cooks = Math.ceil((missing * 100) / percent)
    if (cooks > 0) {
      for (const { key, count } of info.ingredients) {
        need.set(key, (need.get(key) ?? 0) + cooks * count)
      }
    }
    const unlearned = !info.starter && levels !== undefined && !levels.has(info.id)
    return [{ ...recipe, target, have, missing, cooks, unlearned }]
  })
  const ingredients = [...need]
    .map(([key, count]) => {
      const have = bag ? (bag.get(key) ?? 0) : undefined
      const missing = have === undefined ? undefined : Math.max(0, count - have)
      return { key, count, have, missing }
    })
    .sort((a, b) => (b.missing ?? 0) - (a.missing ?? 0) || b.count - a.count)

  return {
    dishes,
    ingredients,
    cooks: dishes.reduce((n, d) => n + d.cooks, 0),
    remaining: dishes.reduce((n, d) => n + d.missing, 0),
    total: ingredients.reduce((n, i) => n + i.count, 0),
    short: bag ? ingredients.reduce((n, i) => n + (i.missing ?? 0), 0) : undefined,
  }
}
export type RecipePlan = ReturnType<typeof recipePlan>
