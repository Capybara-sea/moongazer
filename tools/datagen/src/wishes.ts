// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { download } from "./download.ts"
import type { Ids, Raw, Tables } from "./tables.ts"
import { list, num, str } from "./tables.ts"

type Pin = { repo: string; commit: string }

/** An event wish banner: its `type` is the API's `gacha_type` (301 and 400 are character events). */
export type Banner = {
  name: string
  version: string
  /** Which part of the version: 1 the first half, 2 the second; 1.3 had a third. */
  phase: number
  from: number
  to: number
  type: number
  up5: number[]
  up4: number[]
}

export type Wishes = {
  /** What a wish record's item id is: "c:<GOOD key>" or "w:<GOOD key>". */
  items: Record<string, string>
  banners: Banner[]
  /** The standard wish's five-stars, by item id. */
  standard: number[]
  /** Miliastra Wonderland's items by id: name, rank, and icon when Snap Hutao's host has one. */
  ugcItems: Record<string, UgcItem>
}

export type UgcItem = { name: string; rank: number; icon?: string }

/** The icons of Wonderland items Snap Hutao's host has: costumes, items and hall themes. */
const UGC_ICONS = ["UI_Beyd_Avatar_", "UI_ItemIcon_", "UI_Beyd_HallThemeIcon_"]
/** What a costume drawing gives: the game has no icon for it, only for the costume. */
const DRAWING = "BYD_MATERIAL_USE_GAIN_COSTUME_DRAWING"
/** A drawing's id less its costume's, the same gender and colour as it: 270092 gives 260092. */
const DRAWN = 10000

/**
 * Miliastra Wonderland's items as its wish history gives them: every item of the game's
 * BydMaterialExcelConfigData with a rank and a Chinese name. The history leaves names in English
 * and the rank empty.
 */
export async function buildUgcItems(g: Game): Promise<Record<string, UgcItem>> {
  const table = await g.table("BydMaterialExcelConfigData.json")
  const byId = new Map(table.map(row => [num(row, "id"), row]))
  const iconOf = (row: (typeof table)[number] | undefined) => {
    const icon = row?.icon
    return typeof icon === "string" && UGC_ICONS.some(prefix => icon.startsWith(prefix))
      ? icon
      : undefined
  }
  const items: Record<string, UgcItem> = {}
  let drawings = 0
  for (const row of table) {
    const rank = num(row, "rankLevel")
    if (rank < 1 || rank > 5 || !g.chs(row.nameTextMapHash)) continue
    const id = num(row, "id")
    const drawing = Array.isArray(row.itemUse) && row.itemUse[0]?.useOp === DRAWING
    const icon = drawing ? iconOf(byId.get(id - DRAWN)) : iconOf(row)
    if (drawing && icon) drawings++
    items[id] = { name: g.text(row.nameTextMapHash), rank, ...(icon && { icon }) }
  }
  if (drawings < 400) throw new Error(`only ${drawings} costume drawings have their costume's icon`)
  return items
}

const TYPES = new Set([301, 302, 400, 500])

/**
 * Snap.Metadata's GachaEvent in `language` (its CHS or EN): every event banner since 1.0, with
 * its dates and featured items, and `manual`, banners it lacks, in the same fields. `standard` is
 * the standard wish's five-stars, by item id.
 */
export async function buildWishes(
  { repo, commit }: Pin,
  language: string,
  ids: Ids,
  standard: number[],
  manual: Raw[],
): Promise<Omit<Wishes, "ugcItems">> {
  const items: Record<string, string> = {}
  for (const [key, id] of ids.characters) items[id] = `c:${key}`
  for (const [key, id] of ids.weapons) items[id] = `w:${key}`
  const rows = list(
    JSON.parse(await download(repo, commit, `Genshin/${language}/GachaEvent.json`)),
    "GachaEvent",
  )
  for (const { Version, Order } of manual) {
    if (rows.some(row => row.Version === Version && row.Order === Order)) {
      throw new Error(
        `Snap.Metadata has ${Version} phase ${Order} now: remove its banners from manual.ts`,
      )
    }
  }
  const banners = [...rows, ...manual].map(row => {
    const type = num(row, "Type")
    if (!TYPES.has(type)) throw new Error(`unknown banner type ${type} on ${row.Name}`)
    const from = Date.parse(str(row, "From"))
    const to = Date.parse(str(row, "To"))
    if (!(from < to)) throw new Error(`bad dates on banner ${row.Name}`)
    const featured = (field: string) => {
      const value = row[field]
      if (!Array.isArray(value)) throw new Error(`${field} is not an array on ${row.Name}`)
      return value.map(id => {
        if (typeof id !== "number" || !(id in items)) {
          throw new Error(`banner ${row.Name} features an unknown item ${String(id)}`)
        }
        return id
      })
    }
    return {
      name: str(row, "Name"),
      version: str(row, "Version"),
      phase: num(row, "Order"),
      from,
      to,
      type,
      up5: featured("UpOrangeList"),
      up4: featured("UpPurpleList"),
    }
  })
  banners.sort((a, b) => a.from - b.from || a.type - b.type)
  return { items, banners, standard }
}

/** The item ids of `names`, characters' and weapons' names in `tables`' language. */
export function idsByName(tables: Tables, ids: Ids, names: string[]): number[] {
  const byName = new Map<string, number>()
  for (const [key, id] of ids.characters) byName.set(tables.characters[key]?.name ?? "", id)
  for (const [key, id] of ids.weapons) byName.set(tables.weapons[key]?.name ?? "", id)
  return names.map(name => {
    const id = byName.get(name)
    if (id === undefined) throw new Error(`hand-written wish item ${name} is not in the game data`)
    return id
  })
}
