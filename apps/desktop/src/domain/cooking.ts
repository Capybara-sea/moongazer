// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The cooking page's data: the game's recipes from the table `cargo xtask gen-data` builds, how
 * far an account has cooked each, and which special dishes its archive has.
 */

import { collection as data } from "@/domain/gameData"
import type { Account } from "./account"
import { lookup } from "./names"

export type RecipeType = "heal" | "attack" | "defense" | "adventure"
export const RECIPE_TYPES: RecipeType[] = ["heal", "attack", "defense", "adventure"]
export type QuestType = "archon" | "world" | "legend" | "commission" | "event"
const QUEST_TYPES: QuestType[] = ["archon", "world", "legend", "commission", "event"]

/**
 * Where a recipe is learned: as the data generator's hand-written table says (shops among
 * them), from a city's reputation, or from a quest.
 */
export type RecipeSource =
  | { kind: "note"; text: string }
  | { kind: "reputation"; city: string; level: number }
  | { kind: "quest"; type: QuestType; quest: string }

export type RecipeInfo = {
  id: number
  name: string
  icon: string
  rarity: number
  type: RecipeType
  /** The proficiency that unlocks auto-cooking. */
  most: number
  effect: string
  ingredients: { key: string; count: number }[]
  /** Known from the start. */
  starter?: boolean
  sources: RecipeSource[]
  /** The character who may make a special dish of it, the dish's material key and codex id. */
  special?: { character: string; dish: string; codex: number }
}

/** As the generated file has it, its kinds and types still plain strings. */
type RawSource = {
  kind: string
  text?: string
  city?: string
  level?: number
  type?: string
  quest?: string
}
type RawRecipe = Omit<RecipeInfo, "type" | "sources"> & { type: string; sources: RawSource[] }

const table: { recipes: RawRecipe[] } = data

function source(raw: RawSource): RecipeSource[] {
  const { kind, text, city, level, quest } = raw
  if (kind === "note" && text !== undefined) return [{ kind, text }]
  if (kind === "reputation" && city !== undefined && level !== undefined) {
    return [{ kind, city, level }]
  }
  const type = QUEST_TYPES.find(t => t === raw.type)
  if (kind === "quest" && type && quest !== undefined) return [{ kind, type, quest }]
  return []
}

/** The generated recipes; one of a type this build does not know is left out. */
export const RECIPES: RecipeInfo[] = table.recipes.flatMap(raw => {
  const type = RECIPE_TYPES.find(t => t === raw.type)
  return type ? [{ ...raw, type, sources: raw.sources.flatMap(source) }] : []
})
export const SPECIAL_DISHES = RECIPES.filter(r => r.special).length

/** Not learned, learned but short of auto-cooking, or at the most proficiency. */
export type RecipeStatus = "unlearned" | "learning" | "mastered"

export type RecipeRow = {
  info: RecipeInfo
  /** Undefined until learned. */
  level?: number
  status: RecipeStatus
  /** The archive has the special dish; undefined without one or without the archive. */
  specialHad?: boolean
  /** The account has the special dish's character. */
  specialOwned?: boolean
}

export type CookingView = {
  rows: RecipeRow[]
  learned: number
  mastered: number
  /** Undefined when the snapshot has no archive. */
  specialsHad?: number
}

/** Undefined when the snapshot has no recipe list. */
export function cookingView(account: Account): CookingView | undefined {
  const levels = account.collections?.recipeLevels
  if (!levels) return undefined
  const codex = account.collections?.codex
  const owned = new Set(account.characters.map(c => c.key))
  const rows = RECIPES.map((info): RecipeRow => {
    const level = levels.get(info.id)
    const special = info.special
    return {
      info,
      level,
      status: level === undefined ? "unlearned" : level >= info.most ? "mastered" : "learning",
      specialHad: special && codex ? codex.has(special.codex) : undefined,
      specialOwned: special ? owned.has(special.character) : undefined,
    }
  })
  return {
    rows,
    learned: rows.filter(r => r.status !== "unlearned").length,
    mastered: rows.filter(r => r.status === "mastered").length,
    specialsHad: codex && rows.filter(r => r.specialHad).length,
  }
}

/**
 * The recipes the list shows for a type (null for every type), a status and a search in the
 * dish's name, and in its special dish's while special dishes show; special dishes are rows
 * under them, not counted.
 */
export function listedRecipes(
  view: CookingView,
  type: RecipeType | null,
  filter: "all" | RecipeStatus,
  query = "",
  specials = true,
): RecipeRow[] {
  const q = query.trim().toLowerCase()
  const named = (info: RecipeInfo) =>
    info.name.toLowerCase().includes(q) ||
    (specials &&
      info.special !== undefined &&
      lookup("materials", info.special.dish).name.toLowerCase().includes(q))
  return view.rows.filter(
    r =>
      (type === null || r.info.type === type) &&
      (filter === "all" || r.status === filter) &&
      (q === "" || named(r.info)),
  )
}
