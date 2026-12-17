// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * What the Fishing Associations exchange fish for, from the table `cargo xtask gen-data` builds,
 * with what an account has exchanged and the fish the rest still takes.
 */

import { collection as data } from "@/domain/gameData"
import { fitsPicks } from "@/lib/picks"
import type { Account } from "./account"
import { furnishingInfo } from "./furnishing"
import { materialData, weaponData } from "./names"
import { CITIES } from "./overviewData"

export type FishingGood = {
  /** A weapon's key, or a material's. */
  key: string
  /** What tells whether it was exchanged (tools/datagen/src/fishing.ts). */
  kind: string
  /** The region whose association has it; missing where every one does. */
  city?: number
  /** How many can be had. */
  limit: number
  /** The fish one takes, in the game's order. */
  cost: { key: string; count: number }[]
  /** The weapon a refinement material is for. */
  weapon?: string
  /** The bait formula or the furnishing a blueprint teaches. */
  id?: number
}

const table: { fishingGoods: FishingGood[] } = data

/** In the game's order by region; what every association has is last. */
export const FISHING_GOODS: readonly FishingGood[] = table.fishingGoods
/** The regions with an association, in the game's order. */
export const FISHING_REGIONS = CITIES.filter(({ id }) => FISHING_GOODS.some(g => g.city === id))

/** All had, enough fish for one more, not enough, or the snapshot does not say. */
export type FishingStatus = "done" | "ready" | "short" | "notRead"
export type FishingRow = {
  good: FishingGood
  name: string
  icon: string | undefined
  rarity: number | undefined
  /** The game's category of a material, such as fishing rod; a weapon has none. */
  type: string | undefined
  status: FishingStatus
  /** How many were exchanged; undefined when the snapshot does not say. */
  had: number | undefined
  /** The fish one takes against the bag's; `have` is undefined when the bag was not read. */
  fish: { key: string; name: string; icon: string | undefined; need: number; have?: number }[]
}
export type FishingView = {
  rows: FishingRow[]
  done: number
  /** Goods there are enough fish for, each taken alone. */
  ready: number
  notRead: number
  /** The fish lacking for all not exchanged yet together, the most lacking first. */
  fish: { key: string; need: number; have: number }[]
}

/** What an account has exchanged; undefined when its snapshot tells of none of the goods. */
export function fishingView(account: Account): FishingView | undefined {
  // Nobody's bag or weapons are empty: such a list was not in the file.
  const bag = account.materials.size > 0 ? account.materials : undefined
  const rows = FISHING_GOODS.map((good): FishingRow => {
    const had = exchanged(good, account, bag)
    const fish = good.cost.map(({ key, count }) => {
      const { name, icon } = materialData(key)
      return { key, name, icon, need: count, ...(bag && { have: bag.get(key) ?? 0 }) }
    })
    const status =
      had !== undefined && had >= good.limit
        ? "done"
        : had === undefined || !bag
          ? "notRead"
          : fish.every(f => (f.have ?? 0) >= f.need)
            ? "ready"
            : "short"
    return { good, ...shownAs(good), status, had, fish }
  })
  const count = (status: FishingStatus) => rows.filter(row => row.status === status).length
  const notRead = count("notRead")
  if (notRead === rows.length) return undefined
  const need = new Map<string, number>()
  for (const { good, had = 0, status } of rows) {
    if (status !== "ready" && status !== "short") continue
    for (const { key, count } of good.cost) {
      need.set(key, (need.get(key) ?? 0) + count * (good.limit - had))
    }
  }
  return {
    rows,
    done: count("done"),
    ready: count("ready"),
    notRead,
    fish: [...need]
      .map(([key, need]) => ({ key, need, have: bag?.get(key) ?? 0 }))
      .filter(f => f.need > f.have)
      .sort((a, b) => b.need - b.have - (a.need - a.have)),
  }
}

/** A blueprint's own icon is the same for all, so it shows the furnishing. */
function shownAs({ key, kind, id }: FishingGood) {
  if (kind === "weapon") {
    const { name, icon, rarity } = weaponData(key)
    return { name, icon, rarity, type: undefined }
  }
  const { name, icon, rarity, type } = materialData(key)
  const furnishing = kind === "blueprint" && id !== undefined ? furnishingInfo(id) : undefined
  return { name, icon: furnishing?.icon ?? icon, rarity, type }
}

/**
 * How many of a good were exchanged, by what is left of them; undefined when the part of the
 * snapshot that would tell is missing. A formula or blueprint not used yet is still in the bag.
 */
function exchanged(
  { key, kind, limit, weapon, id = 0 }: FishingGood,
  { weapons, collections }: Account,
  bag: ReadonlyMap<string, number> | undefined,
): number | undefined {
  const held = bag && (bag.get(key) ?? 0)
  if (kind === "weapon") {
    if (weapons.length === 0) return undefined
    return weapons.some(w => w.key === key) ? 1 : 0
  }
  if (kind === "refiner") {
    if (held === undefined || weapons.length === 0) return undefined
    // Each refinement past the first took one; of several, the most refined weapon counts.
    const refinement = Math.max(1, ...weapons.filter(w => w.key === weapon).map(w => w.refinement))
    return Math.min(limit, refinement - 1 + held)
  }
  if (kind === "formula" || kind === "blueprint") {
    const learned = kind === "formula" ? collections?.formulas : collections?.blueprintIds
    if (learned?.has(id) || held) return 1
    return learned && bag ? 0 : undefined
  }
  return held === undefined ? undefined : Math.min(limit, held)
}

/** A region's id, or "any" for what every association has. */
export type FishingRegion = number | "any"
export const regionOf = ({ city }: FishingGood): FishingRegion => city ?? "any"

export type FishingFilter = "todo" | "ready" | "done"
const KEPT: Record<FishingFilter, readonly FishingStatus[]> = {
  todo: ["ready", "short"],
  ready: ["ready"],
  done: ["done"],
}

/**
 * The rows of the region (null for every one) any of the filters (none for all) keeps whose name,
 * or a fish they take, has the search in it.
 */
export function listedFishing(
  view: FishingView,
  region: FishingRegion | null,
  filters: readonly FishingFilter[],
  search: string,
) {
  const query = search.trim().toLowerCase()
  return view.rows.filter(
    ({ good, name, fish, status }) =>
      (region === null || regionOf(good) === region) &&
      fitsPicks(filters, f => KEPT[f].includes(status)) &&
      (query === "" || [name, ...fish.map(f => f.name)].some(n => n.toLowerCase().includes(query))),
  )
}
