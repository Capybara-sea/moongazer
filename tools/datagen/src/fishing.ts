// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { cities } from "./manual.ts"
import { goodKey, list, num, type Raw } from "./tables.ts"

/**
 * What tells whether a good was exchanged: a weapon or an item still in the bag, the copies of a
 * refinement material used on its weapon, or the bait formula or furnishing a blueprint teaches.
 */
type Proof =
  | { kind: "item" }
  | { kind: "weapon" }
  | { kind: "refiner"; weapon: string }
  | { kind: "formula"; id: number }
  | { kind: "blueprint"; id: number }
/** Something the Fishing Associations give for fish. */
type FishingGood = Proof & {
  /** A weapon's key, or a material's. */
  key: string
  /** The region whose association has it; missing where every one does. */
  city?: number
  /** How many can be had. */
  limit: number
  /** The fish one takes, in the game's order. */
  cost: { key: string; count: number }[]
}

const FORMULA = "ITEM_USE_UNLOCK_COMBINE"
const BLUEPRINT = "ITEM_USE_UNLOCK_FURNITURE_FORMULA"
/** Counts as of 7.3; fewer means a field moved or the format changed. */
const MINIMUM = { goods: 39, shops: 8 }

/**
 * What the Fishing Associations exchange fish for, region by region; what all of them have, the
 * same item at the same price, is listed once, last. `weapons` gives the weapon ids by GOOD key;
 * `materials` holds the material keys names.json has.
 */
export async function buildFishing(
  g: Game,
  weapons: Map<string, number>,
  materials: Set<string>,
): Promise<{ fishingGoods: FishingGood[] }> {
  const [items, goods, rods, weaponRows] = await Promise.all(
    [
      "MaterialExcelConfigData.json",
      "ShopGoodsExcelConfigData.json",
      "FishRodExcelConfigData.json",
      "WeaponExcelConfigData.json",
    ].map(g.table),
  )
  const itemById = new Map(items.map(row => [num(row, "id"), row]))
  const weaponKeys = new Map([...weapons].map(([key, id]) => [id, key]))
  const weaponOfRefiner = new Map(
    weaponRows
      .filter(row => weaponKeys.has(num(row, "id")) && row.awakenMaterial !== undefined)
      .map(row => [num(row, "awakenMaterial"), weaponKeys.get(num(row, "id"))]),
  )
  const materialKey = (id: number) => {
    const row = itemById.get(id)
    const key = row ? goodKey(g.english(row.nameTextMapHash)) : ""
    if (!materials.has(key)) throw new Error(`material ${id} has no key in names.json`)
    return key
  }
  const isFish = (id: unknown) => {
    const type = itemById.get(Number(id))?.typeDescTextMapHash
    return type !== undefined && g.english(type) === "Fish"
  }
  const proof = (id: number): Proof & { key: string } => {
    const weapon = weaponKeys.get(id)
    if (weapon) return { key: weapon, kind: "weapon" }
    const key = materialKey(id)
    const refined = weaponOfRefiner.get(id)
    if (refined) return { key, kind: "refiner", weapon: refined }
    const row = itemById.get(id)
    for (const use of list(row?.itemUse ?? [], "itemUse")) {
      const taught = Number((use.useParam as unknown[] | undefined)?.[0])
      if (use.useOp === FORMULA) return { key, kind: "formula", id: taught }
      if (use.useOp === BLUEPRINT) return { key, kind: "blueprint", id: taught }
    }
    // Both stay in the bag for good.
    if (row?.materialType === "MATERIAL_FISH_ROD" || row?.materialType === "MATERIAL_WIDGET")
      return { key, kind: "item" }
    throw new Error(`unknown kind of item ${id} exchanged for fish`)
  }

  const shops = new Map<number, Raw[]>()
  for (const row of goods) {
    const costs = list(row.costItems ?? [], "costItems").filter(cost => cost.id !== undefined)
    if (!costs.some(cost => isFish(cost.id))) continue
    if (!costs.every(cost => isFish(cost.id)) || num(row, "itemCount") !== 1)
      throw new Error(`good ${row.goodsId} is not one item for fish alone`)
    const shop = num(row, "shopType")
    shops.set(shop, [...(shops.get(shop) ?? []), row])
  }
  const counts = { goods: [...shops.values()].flat().length, shops: shops.size }
  for (const [what, least] of Object.entries(MINIMUM)) {
    const found = counts[what as keyof typeof counts]
    if (found < least) throw new Error(`only ${found} fishing ${what}, expected at least ${least}`)
  }

  // Each association has the rod made for its region.
  const cityOfRod = new Map(rods.map(row => [num(row, "id"), row.cityId]))
  const soldIn = new Map<number, number>()
  for (const row of [...shops.values()].flat()) {
    const item = num(row, "itemId")
    soldIn.set(item, (soldIn.get(item) ?? 0) + 1)
  }
  const local: FishingGood[] = []
  const everywhere = new Map<number, FishingGood>()
  for (const [shop, rows] of shops) {
    const found = rows.flatMap(row => cityOfRod.get(num(row, "itemId")) ?? []).map(Number)
    const [city] = found
    if (found.length !== 1 || city === undefined || !cities[city])
      throw new Error(`no region for fishing shop ${shop}`)
    for (const row of rows) {
      const id = num(row, "itemId")
      const good: FishingGood = {
        ...proof(id),
        limit: num(row, "buyLimit"),
        cost: list(row.costItems, "costItems")
          .filter(cost => cost.id !== undefined)
          .map(cost => ({ key: materialKey(num(cost, "id")), count: num(cost, "count") })),
      }
      const times = soldIn.get(id)
      if (times === 1) {
        local.push({ ...good, city })
        continue
      }
      const kept = everywhere.get(id) ?? good
      if (times !== shops.size || JSON.stringify(kept) !== JSON.stringify(good))
        throw new Error(`item ${id} is in some fishing shops only, or differs between them`)
      everywhere.set(id, kept)
    }
  }
  if (new Set(local.map(good => good.city)).size !== shops.size)
    throw new Error("two fishing shops are in one region")
  local.sort((a, b) => Number(a.city) - Number(b.city))
  return { fishingGoods: [...local, ...everywhere.values()] }
}
