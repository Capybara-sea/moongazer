// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { download } from "./download.ts"
import { byId } from "./plannerTables.ts"
import { goodKey, list, num, type Raw, str } from "./tables.ts"

type Pin = { repo: string; commit: string }
/** A monster that drops a material; `icon` is the codex's, on Snap Hutao's MonsterIcon host. */
type Drop = { name: string; icon?: string }

/**
 * The monsters that drop each of `wanted`, by GOOD key, each name once with its codex icon.
 * Three sources, as each alone misses many: Snap.Metadata's monster codex (its `Drops`), the
 * game's Adventurer Handbook bounties (InvestigationMonsterConfigData, each with a reward
 * preview) and, for weekly bosses, their domains (DungeonExcelConfigData). A monster is named as
 * the codex names it in `language`; a bounty none of whose monsters the codex has, by id or by
 * name, goes by the bounty's own name, with no icon. Mora is left out: nearly every monster drops it.
 */
export async function buildDrops(
  { repo, commit }: Pin,
  g: Game,
  language: string,
  wanted: ReadonlySet<string>,
): Promise<Record<string, Drop[]>> {
  const monsters = list(
    JSON.parse(await download(repo, commit, `Genshin/${language}/Monster.json`)),
    "Monster.json",
  )
  const items = await g.table("MaterialExcelConfigData.json")
  const keyById = new Map(
    items.map(row => [num(row, "id"), goodKey(g.english(row.nameTextMapHash))]),
  )
  const drops = new Map<string, Map<string, string | undefined>>()
  const add = (id: unknown, name: string, icon?: string) => {
    const key = keyById.get(Number(id))
    if (key === undefined || key === "Mora" || !wanted.has(key) || name === "") return
    const names = drops.get(key) ?? new Map<string, string | undefined>()
    names.set(name, names.get(name) ?? icon)
    drops.set(key, names)
  }
  const iconOf = (monster: (typeof monsters)[number]) => str(monster, "Icon") || undefined
  // Title heads a codex group ("Hilichurl" over "Wooden Shield Hilichurl"), so variants list
  // once; a boss's Title is an epithet instead, and its Name is what players call it.
  const nameOf = (monster: (typeof monsters)[number]) => {
    const full = str(monster, "Name")
    const title = str(monster, "Title")
    return title !== "" && full.includes(title) ? title : full
  }
  const monsterById = new Map(monsters.map(monster => [num(monster, "Id"), monster]))
  // The first of each full name: a boss is in the codex once per phase, with one icon.
  const monsterByName = new Map<string, (typeof monsters)[number][]>()
  for (const monster of monsters) {
    const name = str(monster, "Name")
    if (!monsterByName.has(name)) monsterByName.set(name, [monster])
  }
  for (const monster of monsters) {
    const ids = monster.Drops ?? []
    if (!Array.isArray(ids)) throw new Error(`Drops is not an array on ${monster.Id}`)
    for (const id of ids) add(id, nameOf(monster), iconOf(monster))
  }
  const previews = byId(await g.table("RewardPreviewExcelConfigData.json"), "id")
  for (const bounty of await g.table("InvestigationMonsterConfigData.json")) {
    const preview = previews.get(bounty.rewardPreviewId)
    if (!preview) continue
    if (!Array.isArray(bounty.monsterIdList) || !Array.isArray(preview.previewItems)) {
      throw new Error(`bounty ${bounty.id} or its preview has no list`)
    }
    const title = g.text(bounty.nameTextMapHash)
    // Some bounties list monster ids the codex lacks, but are named as a codex monster is.
    const byId = bounty.monsterIdList.flatMap<Raw>(id => monsterById.get(Number(id)) ?? [])
    const known = byId.length > 0 ? byId : (monsterByName.get(title) ?? [])
    const named =
      known.length > 0
        ? known.map(monster => [nameOf(monster), iconOf(monster)] as const)
        : [[title, undefined] as const]
    for (const item of preview.previewItems) {
      for (const [name, icon] of named) add(item?.id, name, icon)
    }
  }
  // Weekly bosses drop nothing in the codex and have no bounty: their domains list the boss and
  // a reward preview, one per difficulty.
  for (const domain of await g.table("DungeonExcelConfigData.json")) {
    if (domain.type !== "DUNGEON_BOSS") continue
    const preview = previews.get(domain.passRewardPreviewID)
    if (!preview || !Array.isArray(domain.previewMonsterList)) continue
    if (!Array.isArray(preview.previewItems))
      throw new Error(`domain ${domain.id}'s preview has no list`)
    // A domain's boss may be a version the codex lacks: then the codex's of its family, whose ids
    // share all but the last two digits (the Raiden Shogun's 29060203 is the codex's 29060202).
    const bosses = domain.previewMonsterList.flatMap<Raw>(raw => {
      const id = Number(raw)
      const family = Math.floor(id / 100)
      return (
        monsterById.get(id) ??
        monsters.find(monster => Math.floor(num(monster, "Id") / 100) === family) ??
        []
      )
    })
    for (const item of preview.previewItems) {
      for (const boss of bosses) add(item?.id, nameOf(boss), iconOf(boss))
    }
  }
  if (drops.size < 200) throw new Error(`only ${drops.size} materials have monsters that drop them`)
  return Object.fromEntries(
    [...drops].map(([key, names]) => [
      key,
      [...names].map(([name, icon]) => (icon ? { name, icon } : { name })),
    ]),
  )
}
