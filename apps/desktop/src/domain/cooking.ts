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
  /** The last day it can be had (YYYY-MM-DD), for a time-limited one. */
  until?: string
  /** The only servers it is given on. */
  region?: Server
}

/** The China servers or the global ones. */
export type Server = "cn" | "global"

/**
 * The servers a UID plays on: China for 1, 2, 3 and 5 as its first digit, global for the rest,
 * and for ten digits starting 18.
 */
export function serverOf(uid: number | undefined): Server | undefined {
  if (uid === undefined || uid <= 0) return undefined
  const digits = String(uid)
  if (digits.length >= 10) return digits.startsWith("18") ? "global" : "cn"
  return "1235".includes(digits[0] ?? "") ? "cn" : "global"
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
type RawRecipe = Omit<RecipeInfo, "type" | "sources" | "region"> & {
  type: string
  sources: RawSource[]
  region?: string
}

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
  const region = raw.region === "cn" || raw.region === "global" ? raw.region : undefined
  return type ? [{ ...raw, type, sources: raw.sources.flatMap(source), region }] : []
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
  /** Not learned, and past its last day. */
  ended: boolean
  /** Not learned, and not given on the account's servers. */
  otherServer: boolean
}

/** Which recipes the account can no longer learn are listed and counted. */
export type RecipesShown = { ended: boolean; otherServer: boolean }

export type CookingView = {
  /** The recipes listed and counted. */
  rows: RecipeRow[]
  /** The recipes left out as the account can no longer learn them. */
  hidden: number
  learned: number
  mastered: number
  /** Undefined when the snapshot has no archive. */
  specialsHad?: number
}

/**
 * Undefined when the snapshot has no recipe list. `today` is the local date (YYYY-MM-DD); a
 * recipe is had until the end of its last day.
 */
export function cookingView(
  account: Account,
  shown: RecipesShown,
  today = localDate(new Date()),
): CookingView | undefined {
  const levels = account.collections?.recipeLevels
  if (!levels) return undefined
  const codex = account.collections?.codex
  const owned = new Set(account.characters.map(c => c.key))
  const server = serverOf(account.player?.uid)
  const all = RECIPES.map((info): RecipeRow => {
    const level = levels.get(info.id)
    const special = info.special
    const unlearned = level === undefined
    return {
      info,
      level,
      status: unlearned ? "unlearned" : level >= info.most ? "mastered" : "learning",
      specialHad: special && codex ? codex.has(special.codex) : undefined,
      specialOwned: special ? owned.has(special.character) : undefined,
      ended: unlearned && info.until !== undefined && info.until < today,
      otherServer:
        unlearned && info.region !== undefined && server !== undefined && info.region !== server,
    }
  })
  const rows = all.filter(r => (shown.ended || !r.ended) && (shown.otherServer || !r.otherServer))
  return {
    rows,
    hidden: all.length - rows.length,
    learned: rows.filter(r => r.status !== "unlearned").length,
    mastered: rows.filter(r => r.status === "mastered").length,
    specialsHad: codex && all.filter(r => r.specialHad).length,
  }
}

function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Where a recipe's special dish stands: had in the archive, not, or its character not owned. */
export type SpecialStatus = "had" | "notHad" | "notOwned" | "notRead"

/** Undefined for a recipe without a special dish. */
export function specialStatus(row: RecipeRow): SpecialStatus | undefined {
  if (!row.info.special) return undefined
  if (row.specialHad === undefined) return "notRead"
  return row.specialHad ? "had" : row.specialOwned ? "notHad" : "notOwned"
}

/** The table's column filters: the dish's stars (0 for any), and its special dish's status. */
export type RecipeColumns = { rarity: number; special: "all" | "any" | SpecialStatus }

/**
 * The recipes the list shows for a type (null for every type), a status, a search in the
 * dish's name or its special dish's, and the column filters.
 */
export function listedRecipes(
  view: CookingView,
  type: RecipeType | null,
  filter: "all" | RecipeStatus,
  query = "",
  columns: RecipeColumns = { rarity: 0, special: "all" },
): RecipeRow[] {
  const special = (row: RecipeRow) => {
    if (columns.special === "all") return true
    const status = specialStatus(row)
    return columns.special === "any" ? status !== undefined : status === columns.special
  }
  const q = query.trim().toLowerCase()
  const named = (info: RecipeInfo) =>
    info.name.toLowerCase().includes(q) ||
    (info.special !== undefined &&
      lookup("materials", info.special.dish).name.toLowerCase().includes(q))
  return view.rows.filter(
    r =>
      (type === null || r.info.type === type) &&
      (filter === "all" || r.status === filter) &&
      (q === "" || named(r.info)) &&
      (columns.rarity === 0 || r.info.rarity === columns.rarity) &&
      special(r),
  )
}
