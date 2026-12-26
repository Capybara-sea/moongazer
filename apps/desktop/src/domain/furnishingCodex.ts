// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The furnishing archive's data: every furnishing a player can have, by the game's types, with
 * whether its blueprint is learned and how many the bag holds.
 */

import { collection as data } from "@/domain/gameData"
import { fitsPicks } from "@/lib/picks"
import type { Account } from "./account"
import { FURNISHINGS, type FurnishingInfo, hasBlueprint } from "./furnishing"

type FurnishingType = { name: string; category: string; outdoor?: boolean }

const types: Record<string, FurnishingType> = data.furnishingTypes

/** Whether the blueprint is learned; `none` for a furnishing no blueprint teaches. */
export type BlueprintStatus = "learned" | "notLearned" | "none" | "notRead"
/** How one is come by: made from a blueprint, bought ready made from Tubby, or some other way. */
export type FurnishingOrigin = "craft" | "tubby" | "other"

export type CodexEntry = {
  id: number
  info: FurnishingInfo
  /** The names of the game's types it is of, and the category of the main one. */
  types: string[]
  category: string
  /** Where it can be placed; a few go both indoors and outdoors. */
  indoor: boolean
  outdoor: boolean
  origin: FurnishingOrigin
}
export type CodexRow = CodexEntry & {
  blueprint: BlueprintStatus
  /** In the bag; undefined without the bag's counts. */
  have: number | undefined
}

/** Every furnishing by id, the game's order within a type. */
export const CODEX: readonly CodexEntry[] = [...FURNISHINGS].flatMap(([id, info]) => {
  const of = info.types.flatMap(type => types[type] ?? [])
  const [main] = of
  if (!main) return []
  return [
    {
      id,
      info,
      types: [...new Set(of.map(type => type.name))],
      category: main.category,
      indoor: of.some(type => !type.outdoor),
      outdoor: of.some(type => type.outdoor),
      origin: hasBlueprint(info) ? "craft" : info.price === undefined ? "other" : "tubby",
    },
  ]
})

/** The blueprints there are to learn, which the archive's progress is of. */
export const BLUEPRINT_TOTAL = CODEX.filter(entry => entry.origin === "craft").length

/** The types' categories, the indoor ones first, with how many blueprints each has. */
export const CODEX_CATEGORIES: readonly { name: string; blueprints: number }[] = (() => {
  const found = new Map<string, { outdoor: boolean; blueprints: number }>()
  for (const { category, indoor, origin } of CODEX) {
    const held = found.get(category) ?? { outdoor: !indoor, blueprints: 0 }
    if (origin === "craft") held.blueprints += 1
    found.set(category, held)
  }
  return [...found]
    .sort(([, a], [, b]) => Number(a.outdoor) - Number(b.outdoor))
    .map(([name, { blueprints }]) => ({ name, blueprints }))
})()

export type CodexView = {
  rows: CodexRow[]
  /** Blueprints learned, in all and by category; undefined where the snapshot has no list. */
  learned: number | undefined
  learnedIn: ReadonlyMap<string, number>
  /** Kinds the bag holds; undefined without the bag's counts. */
  held: number | undefined
}

/** The archive of an account; undefined when the snapshot has neither the blueprints nor the bag. */
export function codexView(account: Account): CodexView | undefined {
  const blueprints = account.collections?.blueprintIds
  const bag = account.furnishings
  if (!blueprints && !bag) return undefined
  const rows = CODEX.map(
    (entry): CodexRow => ({
      ...entry,
      blueprint:
        entry.origin !== "craft"
          ? "none"
          : !blueprints
            ? "notRead"
            : blueprints.has(entry.id)
              ? "learned"
              : "notLearned",
      have: bag && (bag.get(entry.id) ?? 0),
    }),
  )
  const learnedIn = new Map<string, number>()
  for (const { blueprint, category } of rows) {
    if (blueprint === "learned") learnedIn.set(category, (learnedIn.get(category) ?? 0) + 1)
  }
  return {
    rows,
    learned: blueprints && [...learnedIn.values()].reduce((sum, count) => sum + count, 0),
    learnedIn,
    held: bag && rows.filter(row => (row.have ?? 0) > 0).length,
  }
}

export type CodexFilters = {
  /** A category's name, or null for every one. */
  category: string | null
  /** The column filters, each empty for all; the rarity's are stars. */
  rarity: readonly number[]
  place: readonly ("indoor" | "outdoor")[]
  origin: readonly FurnishingOrigin[]
  blueprint: readonly Exclude<BlueprintStatus, "notRead">[]
  query: string
}

/**
 * Whether a row is listed under a source: Tubby's holds what Tubby sells, the blueprint or the
 * furnishing, so it overlaps the craftable ones.
 */
function fitsOrigin(row: CodexRow, origin: FurnishingOrigin) {
  if (origin === "tubby")
    return row.info.blueprintPrice !== undefined || row.info.price !== undefined
  return origin === row.origin
}

/** The rows the filters and a search in the name keep. */
export function listedCodex(view: CodexView, filters: CodexFilters): CodexRow[] {
  const { category, place, rarity, origin, blueprint } = filters
  const query = filters.query.trim().toLowerCase()
  return view.rows.filter(
    row =>
      (category === null || row.category === category) &&
      fitsPicks(rarity, v => v === row.info.rarity) &&
      fitsPicks(place, v => row[v]) &&
      fitsPicks(origin, v => fitsOrigin(row, v)) &&
      fitsPicks(blueprint, v => v === row.blueprint) &&
      (query === "" || row.info.name.toLowerCase().includes(query)),
  )
}
