// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { furnishingSources } from "./manual.ts"
import { list, num, plain, type Raw } from "./tables.ts"

export type Furnishing = {
  name: string
  rarity: number
  /** Its types' ids, the game's main one first; a second is the same thing indoors. */
  types: number[]
  icon?: string
  /** Where the game says it comes from. */
  source?: string[]
  /** What making one costs, by material key. */
  recipe?: Record<string, number>
  /** The game has a recipe but no blueprint that teaches it. */
  untaught?: true
  /** What Tubby sells one, or its blueprint, for in Realm Currency. */
  price?: number
  blueprintPrice?: number
}
export type FurnishingType = { name: string; category: string; outdoor?: true }

/** Tubby's shop, and the Realm Currency it takes. */
const REALM_SHOP = 1048
const REALM_CURRENCY = 204
/** The type categories that are not furnishings to collect: companions and the realm's mansions. */
const NOT_FURNISHINGS = [10, 12]
/** Counts as of 7.3; fewer means a field moved or the format changed. */
const MINIMUM = { furnishings: 2200, blueprints: 1350, prices: 900 }

type Prices = ReturnType<typeof realmPrices>

/**
 * Every furnishing a player can have, and the types they are of. The game's table also has test
 * rows, the parts of other furnishings, and the doors and stairs that come with a mansion: none of
 * them says where it comes from, so only those that do are kept, with the few promotional ones
 * whose source is written by hand. `recipes` is by furnishing id.
 */
export async function furnishingTable(
  g: Game,
  furniture: Raw[],
  recipes: Map<number, Record<string, number>>,
  prices: Prices,
) {
  const types = new Map(
    (await g.table("HomeWorldFurnitureTypeExcelConfigData.json")).map(row => [
      num(row, "typeID"),
      row,
    ]),
  )
  const furnishings: Record<string, Furnishing> = {}
  const furnishingTypes: Record<string, FurnishingType> = {}
  for (const row of furniture) {
    const id = num(row, "id")
    const typeIds = (Array.isArray(row.furnType) ? row.furnType : []).map(Number).filter(Boolean)
    const main = types.get(typeIds[0] ?? 0)
    if (!main || NOT_FURNISHINGS.includes(num(main, "typeCategoryID"))) continue
    const source = (Array.isArray(row.sourceTextList) ? row.sourceTextList : [])
      .filter(hash => plain(g.chs(hash)) !== "")
      .map(hash => plain(g.text(hash)))
    const written = furnishingSources[id]
    if (source.length === 0 && written) source.push(g.manual(written))
    if (source.length === 0) continue
    const name = plain(g.text(row.nameTextMapHash))
    if (!name) throw new Error(`furnishing ${id} has no name`)
    const icon = row.itemIcon
    const recipe = recipes.get(id)
    furnishings[id] = {
      name,
      rarity: num(row, "rankLevel"),
      types: typeIds,
      ...(typeof icon === "string" && icon ? { icon } : {}),
      source,
      ...(recipe ? { recipe } : {}),
      ...(recipe && !prices.taught.has(id) ? { untaught: true as const } : {}),
      ...priced("price", prices.item.get(id)),
      ...priced("blueprintPrice", prices.blueprint.get(id)),
    }
    for (const typeId of typeIds) {
      const type = types.get(typeId)
      const texts = [type?.typeName2TextMapHash, type?.typeNameTextMapHash].map(hash =>
        plain(g.text(hash)),
      )
      const [typeName = "", category = ""] = texts
      if (!typeName || !category) throw new Error(`furnishing type ${typeId} has no name`)
      furnishingTypes[typeId] = {
        name: typeName,
        category,
        ...(type?.sceneType === "Exterior" ? { outdoor: true as const } : {}),
      }
    }
  }
  const all = Object.values(furnishings)
  const counts = {
    furnishings: all.length,
    blueprints: all.filter(f => f.recipe && !f.untaught).length,
    prices: all.filter(f => f.price || f.blueprintPrice).length,
  }
  for (const [what, least] of Object.entries(MINIMUM)) {
    const found = counts[what as keyof typeof counts]
    if (found < least) throw new Error(`only ${found} ${what}, expected at least ${least}`)
  }
  return { furnishings, furnishingTypes }
}

export const priced = <K extends string>(key: K, price: number | undefined) =>
  price === undefined ? {} : ({ [key]: price } as Record<K, number>)

/**
 * What Tubby sells for Realm Currency: furnishings, their blueprints and set blueprints, by the
 * furnishing or suite id. A blueprint item names what it teaches in its use; `taught` are the
 * furnishings some blueprint teaches, sold or not.
 */
export function realmPrices(items: Raw[], goods: Raw[], furniture: Set<number>) {
  const teaches = new Map<number, { kind: "blueprint" | "suite"; id: number }>()
  for (const row of items) {
    for (const use of list(row.itemUse ?? [], "itemUse")) {
      const kind =
        use.useOp === "ITEM_USE_UNLOCK_FURNITURE_FORMULA"
          ? "blueprint"
          : use.useOp === "ITEM_USE_UNLOCK_FURNITURE_SUITE"
            ? "suite"
            : undefined
      if (kind) teaches.set(num(row, "id"), { kind, id: Number((use.useParam as unknown[])[0]) })
    }
  }
  const prices = {
    item: new Map<number, number>(),
    blueprint: new Map<number, number>(),
    suite: new Map<number, number>(),
  }
  for (const row of goods) {
    if (row.shopType !== REALM_SHOP) continue
    const item = num(row, "itemId")
    const taught = teaches.get(item)
    if (!taught && !furniture.has(item)) continue
    const costs = list(row.costItems ?? [], "costItems").filter(c => c.id !== undefined)
    const [cost] = costs
    if (costs.length !== 1 || cost?.id !== REALM_CURRENCY || num(row, "itemCount") !== 1)
      throw new Error(`Tubby sells ${item} for something besides one price in Realm Currency`)
    const map = prices[taught?.kind ?? "item"]
    const id = taught?.id ?? item
    if (map.has(id)) throw new Error(`Tubby sells ${id} twice`)
    map.set(id, num(cost, "count"))
  }
  const taught = new Set(
    [...teaches.values()].filter(t => t.kind === "blueprint").map(({ id }) => id),
  )
  return { ...prices, taught }
}
