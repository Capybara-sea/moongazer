// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { cities, recipeSources, shopSources, unusedItem } from "./manual.ts"
import { goodKey, list, num, plain, type Raw, str } from "./tables.ts"

/** Where a recipe is learned: as manual.ts writes it, or from the game's reputation and quests. */
type Source =
  | { kind: "note"; text: string }
  | { kind: "reputation"; city: string; level: number }
  | { kind: "quest"; type: QuestType; quest: string }
type QuestType = "archon" | "world" | "legend" | "commission" | "event"

type Recipe = {
  id: number
  name: string
  icon: string
  rarity: number
  type: "heal" | "attack" | "defense" | "adventure"
  /** The proficiency that unlocks auto-cooking. */
  most: number
  effect: string
  /** In the game's order. */
  ingredients: { key: string; count: number }[]
  /** Known from the start. */
  starter?: true
  sources: Source[]
  /** The character who may make a special dish of it, the dish's material key and codex id. */
  special?: { character: string; dish: string; codex: number }
}
export type Cooking = { recipes: Recipe[] }

const TYPES: Record<string, Recipe["type"]> = {
  COOK_FOOD_HEAL: "heal",
  COOK_FOOD_ATTACK: "attack",
  COOK_FOOD_DEFENSE: "defense",
  COOK_FOOD_FUNCTION: "adventure",
}
/** MainQuestExcelConfigData's types; archon quests have none. */
const QUEST_TYPES: Record<string, QuestType> = {
  WQ: "world",
  LQ: "legend",
  IQ: "commission",
  EQ: "event",
}
const UNLOCK = "ITEM_USE_UNLOCK_COOK_RECIPE"
/** Counts as of 7.2; fewer means a field moved or the format changed. */
const MINIMUM = { recipes: 280, specials: 110, sourced: 270 }

/**
 * The game's recipes, each with what it takes, where it is learned and its special dish.
 * `characters` gives each playable character's GOOD key by id; `materials` holds the material
 * keys names.json has.
 */
export async function buildCooking(
  g: Game,
  characters: Map<string, number>,
  materials: Set<string>,
): Promise<Cooking> {
  const [recipeRows, bonuses, items, codex, goods, rewards, quests, reputation] = await Promise.all(
    [
      "CookRecipeExcelConfigData.json",
      "CookBonusExcelConfigData.json",
      "MaterialExcelConfigData.json",
      "MaterialCodexExcelConfigData.json",
      "ShopGoodsExcelConfigData.json",
      "RewardExcelConfigData.json",
      "MainQuestExcelConfigData.json",
      "ReputationLevelExcelConfigData.json",
    ].map(g.table),
  )
  const itemById = new Map(items.map(row => [num(row, "id"), row]))
  const materialKey = (id: number) => {
    const row = itemById.get(id)
    const key = row ? goodKey(g.english(row.nameTextMapHash)) : ""
    if (!materials.has(key)) throw new Error(`material ${id} has no key in names.json`)
    return key
  }
  const codexOf = new Map(codex.map(row => [num(row, "materialId"), num(row, "id")]))
  const keyById = new Map([...characters].map(([key, id]) => [id, key]))

  // Each recipe is taught by one item, which shops sell and rewards give.
  const recipeOfItem = new Map<number, number>()
  for (const row of items) {
    for (const use of list(row.itemUse ?? [], "itemUse")) {
      if (use.useOp !== UNLOCK) continue
      recipeOfItem.set(num(row, "id"), Number((use.useParam as unknown[])[0]))
    }
  }
  const sources = new Map<number, Source[]>()
  const add = (recipe: number, source: Source) => {
    const known = sources.get(recipe) ?? []
    if (!known.some(s => JSON.stringify(s) === JSON.stringify(source))) known.push(source)
    sources.set(recipe, known)
  }
  for (const row of goods) {
    const recipe = recipeOfItem.get(Number(row.itemId))
    if (recipe === undefined) continue
    const shop = num(row, "shopType")
    const where = shopSources[shop]
    if (!where) throw new Error(`shop ${shop} sells recipe ${recipe} but is not in manual.ts`)
    add(recipe, { kind: "note", text: g.manual(where) })
  }
  const rewarded = new Map<number, number[]>()
  for (const row of rewards) {
    for (const item of list(row.rewardItemList ?? [], "rewardItemList")) {
      const recipe = recipeOfItem.get(Number(item.itemId))
      if (recipe === undefined) continue
      const id = num(row, "rewardId")
      rewarded.set(id, [...(rewarded.get(id) ?? []), recipe])
    }
  }
  for (const row of reputation) {
    const city = cities[num(row, "cityId")]
    for (const recipe of rewarded.get(Number(row.rewardId)) ?? []) {
      if (!city) throw new Error(`reputation of city ${row.cityId} gives recipe ${recipe}`)
      add(recipe, { kind: "reputation", city: g.manual(city.name), level: num(row, "level") })
    }
  }
  for (const row of quests) {
    const title = plain(g.chs(row.titleTextMapHash))
    if (row.showType === "QUEST_HIDDEN" || title === "" || unusedItem.test(title)) continue
    // Quests of a time-limited event; manual.ts says so of the recipes they give.
    const event =
      row.mainQuestTag === "MAINQUEST_TAG_ACTIVITY" ||
      (row.activityId !== undefined && row.mainQuestTag !== "MAINQUEST_TAG_RESIDENT_ACTIVITY")
    for (const id of Array.isArray(row.rewardIdList) ? row.rewardIdList : []) {
      for (const recipe of rewarded.get(Number(id)) ?? []) {
        if (recipeSources[recipe]) continue
        if (event) throw new Error(`event quest ${row.id} gives recipe ${recipe}, not in manual.ts`)
        const type = typeof row.type === "string" ? QUEST_TYPES[row.type] : "archon"
        if (!type) throw new Error(`quest ${row.id} has unknown type ${row.type}`)
        const quest = plain(g.text(row.titleTextMapHash))
        if (!quest) throw new Error(`quest ${row.id} gives recipe ${recipe} but has no title`)
        add(recipe, { kind: "quest", type, quest })
      }
    }
  }
  // What manual.ts says of a recipe stands in for all the game data says.
  for (const [id, text] of Object.entries(recipeSources)) {
    sources.set(Number(id), [{ kind: "note", text: g.manual(text) }])
  }

  const specialOf = new Map<number, Recipe["special"]>()
  for (const row of bonuses) {
    if (row.bonusType !== "COOK_BONUS_REPLACE") continue
    const character = keyById.get(num(row, "avatarId"))
    if (!character) throw new Error(`special dish of ${row.avatarId}, not a character`)
    const dish = Number((row.paramVec as unknown[])[0])
    const entry = codexOf.get(dish)
    if (entry === undefined) throw new Error(`special dish ${dish} is not in the codex`)
    specialOf.set(num(row, "recipeId"), { character, dish: materialKey(dish), codex: entry })
  }

  const recipes: Recipe[] = []
  for (const row of [...recipeRows].sort((a, b) => num(a, "id") - num(b, "id"))) {
    const id = num(row, "id")
    const name = plain(g.text(row.nameTextMapHash))
    if (!name) throw new Error(`recipe ${id} has no name`)
    const type = TYPES[str(row, "foodType")]
    if (!type) throw new Error(`recipe ${id} has unknown type ${row.foodType}`)
    const effect = (Array.isArray(row.effectDesc) ? row.effectDesc : [])
      .map(hash => plain(g.text(hash)))
      .filter(Boolean)
      .join("\n")
    const special = specialOf.get(id)
    recipes.push({
      id,
      name,
      icon: str(row, "icon"),
      rarity: num(row, "rankLevel"),
      type,
      most: num(row, "maxProficiency"),
      effect,
      ingredients: list(row.inputVec ?? [], "inputVec")
        .filter((item: Raw) => item.id !== undefined)
        .map(item => ({ key: materialKey(num(item, "id")), count: num(item, "count") })),
      ...(row.isDefaultUnlocked === true ? { starter: true as const } : {}),
      sources: sources.get(id) ?? [],
      ...(special ? { special } : {}),
    })
  }
  if (specialOf.size !== recipes.filter(r => r.special).length) {
    throw new Error("a special dish names no recipe")
  }
  const counts = {
    recipes: recipes.length,
    specials: specialOf.size,
    sourced: recipes.filter(r => r.starter || r.sources.length > 0).length,
  }
  for (const [what, least] of Object.entries(MINIMUM)) {
    const found = counts[what as keyof typeof counts]
    if (found < least) throw new Error(`only ${found} ${what}, expected at least ${least}`)
  }
  return { recipes }
}
