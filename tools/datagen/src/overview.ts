// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { download } from "./download.ts"
import { list, num, plain, type Raw, str } from "./tables.ts"

type Pin = { repo: string; commit: string }
type Area = { total: number; city: number }
type Blessing = { name: string; text: string }
/** Elements by element key, characters by GOOD key. */
type Cast = { elements: string[]; guests: string[]; openers: string[] }
/** A Serenitea Pot comfort level: the Adeptal Energy it takes, the Realm Currency it makes an hour. */
type RealmRate = { comfort: number; perHour: number }
/** A Stygian Onslaught enemy; `icon` is on Snap Hutao's MonsterIcon host. */
type Enemy = { name: string; icon: string }
/** A Stygian Onslaught season; `end` is the second before the next season opens. */
type Stygian = { begin: number; end: number; name: string; enemies: Enemy[] }
export type Overview = {
  profilePictures: Record<string, string>
  nameCards: Record<string, string>
  profileFrames: Record<string, string>
  theater: Record<string, number>
  theaterCasts: Record<string, Cast>
  stygian: Record<string, Stygian>
  abyss: Record<string, number>
  abyssBlessings: Record<string, Blessing>
  areas: Record<string, Area>
  realmRates: RealmRate[]
}

/** The game's element type ids, as the theater schedule lists them. */
const ELEMENT_IDS = new Map([
  [1, "pyro"],
  [2, "hydro"],
  [3, "dendro"],
  [4, "electro"],
  [5, "cryo"],
  [7, "anemo"],
  [8, "geo"],
])

/**
 * AnimeGameData's obfuscated field names change between game versions, so fields are read by plain
 * name, or as the Stygian Onslaught's by what they hold. The theater's end times and casts come
 * from Snap.Metadata.
 */
export async function buildOverview(
  snap: Pin,
  g: Game,
  characters: Map<string, number>,
): Promise<Overview> {
  const load = async (path: string): Promise<Raw[]> =>
    list(JSON.parse(await download(snap.repo, snap.commit, path)), path)
  const [theater, pictures, abyss, entities, totals, cities, materials, comfort] =
    await Promise.all([
      load("Genshin/CHS/RoleCombatSchedule.json"),
      g.table("ProfilePictureExcelConfigData.json"),
      g.table("TowerScheduleExcelConfigData.json"),
      g.table("DungeonLevelEntityConfigData.json"),
      g.table("ExploreAreaTotalExpExcelConfigData.json"),
      g.table("CityConfigData.json"),
      g.table("MaterialExcelConfigData.json"),
      g.table("HomeWorldComfortLevelExcelConfigData.json"),
    ])
  return {
    profilePictures: Object.fromEntries(
      pictures.flatMap(row => (row.iconPath ? [[num(row, "id"), str(row, "iconPath")]] : [])),
    ),
    nameCards: nameCards(materials),
    profileFrames: profileFrames(materials),
    theater: times(theater, "End"),
    theaterCasts: casts(theater, characters),
    stygian: await stygian(g),
    abyss: Object.fromEntries(abyss.map(row => [num(row, "scheduleId"), abyssOpens(row)])),
    abyssBlessings: blessings(g, abyss, entities),
    areas: areas(totals, cities),
    realmRates: realmRates(comfort),
  }
}

/**
 * The comfort levels, lowest first. AnimeGameData leaves out the first level's Adeptal Energy,
 * which is 0; each level after it must take more, or looking a level up by energy goes wrong.
 */
function realmRates(rows: Raw[]): RealmRate[] {
  const rates = [...rows]
    .sort((a, b) => num(a, "levelID") - num(b, "levelID"))
    .map(row => ({
      comfort: row.comfort === undefined ? 0 : num(row, "comfort"),
      perHour: num(row, "homeCoinProduceRate"),
    }))
  rates.forEach((rate, i) => {
    const below = rates[i - 1]
    if (below ? rate.comfort <= below.comfort : rate.comfort !== 0) {
      throw new Error(`comfort levels take ${rates.map(r => r.comfort)}, not from 0 rising`)
    }
  })
  return rates
}

/** Unix seconds. Without a UTC offset Date.parse would read the time in the local zone. */
function times(rows: Raw[], field: string): Record<string, number> {
  return Object.fromEntries(
    rows.map(row => {
      const text = str(row, field)
      const ms = Date.parse(text)
      if (!/[+-]\d\d:\d\d$/.test(text) || Number.isNaN(ms)) {
        throw new Error(`${field} ${text} on ${row.Id} is not a time with a UTC offset`)
      }
      return [num(row, "Id"), ms / 1000]
    }),
  )
}

/** The wide art behind the player's name is the second picture. */
function nameCards(materials: Raw[]): Record<string, string> {
  const table: Record<string, string> = {}
  for (const row of materials) {
    if (row.materialType !== "MATERIAL_NAMECARD") continue
    const wide = Array.isArray(row.picPath) ? row.picPath[1] : undefined
    if (typeof wide !== "string" || !wide.startsWith("UI_NameCardPic_")) {
      throw new Error(`no wide art on name card ${row.id}`)
    }
    table[num(row, "id")] = wide
  }
  return table
}

/** A frame item unlocks a frame by id. The default frame, 100000, has no item, and no texture on the
 * icon hosts either, so it gets no frame, like an unknown id. */
function profileFrames(materials: Raw[]): Record<string, string> {
  const table: Record<string, string> = {}
  for (const row of materials) {
    if (row.materialType !== "MATERIAL_PROFILE_FRAME") continue
    const use = list(row.itemUse, "itemUse").find(
      use => use.useOp === "ITEM_USE_UNLOCK_PROFILE_FRAME",
    )
    const id = Array.isArray(use?.useParam) ? use.useParam[0] : undefined
    if (typeof id !== "string" || !/^\d+$/.test(id)) {
      throw new Error(`no frame id on frame item ${row.id}`)
    }
    table[id] = str(row, "icon")
  }
  return table
}

/**
 * When the first half of a Spiral Abyss season opens, in Unix seconds. The game's times are in its
 * servers' zone, UTC+8 for the Chinese servers.
 */
function abyssOpens(row: Raw): number {
  const [first] = list(row.schedules, "schedules")
  const text = first?.openTime
  if (typeof text !== "string") throw new Error(`no open time on abyss season ${row.scheduleId}`)
  return gameTime(text)
}

/** Unix seconds of a time as the game's tables write it. */
function gameTime(text: string): number {
  const ms = Date.parse(`${text.replace(" ", "T")}+08:00`)
  if (Number.isNaN(ms)) throw new Error(`${text} is not a time`)
  return ms / 1000
}

/** The form an enemy takes at a difficulty: "name·form" in Chinese; "name: form", "name - form" or
 * "name — form" in English, where the name may hold the same marks. */
const FORM = /^(.+)(?:·|: | - | — ).+$/

/**
 * The Stygian Onslaught seasons. Their times, the fights of each difficulty and the enemies' icons
 * are in obfuscated fields, told by what they hold. An enemy has a form of its own at each
 * difficulty, which is left off its name: the difficulties must then agree on the three enemies.
 */
async function stygian(g: Game): Promise<Record<string, Stygian>> {
  const [seasons, levels, fights] = await Promise.all([
    g.table("LeyLineChallengeExcelConfigData.json"),
    g.table("LeyLineLevelExcelConfigData.json"),
    g.table("LeyLineLevelConfigExcelConfigData.json"),
  ])
  const levelById = new Map(levels.map(row => [row.id, row]))
  const fightById = new Map(fights.map(row => [row.id, row]))
  const enemy = (fight: Raw): Enemy => {
    const full = g.text(fight.levelNameTextMapHash)
    const name = FORM.exec(full)?.[1]
    const icons = Object.values(fight).filter(
      value => typeof value === "string" && value.startsWith("UI_MonsterIcon_"),
    )
    if (!name || icons.length !== 1) {
      throw new Error(`fight ${fight.id}, "${full}", has no form or ${icons.length} icons`)
    }
    return { name, icon: String(icons[0]) }
  }
  const enemies = (level: unknown): Enemy[] => {
    const lists = Object.values(levelById.get(level) ?? {}).flatMap(value => {
      const found = Array.isArray(value) ? value.flatMap(id => fightById.get(id) ?? []) : []
      return found.length > 0 ? [found] : []
    })
    if (lists.length !== 1 || lists[0]?.length !== 3) {
      throw new Error(`Stygian Onslaught level ${level} does not have one list of three fights`)
    }
    return lists[0].map(enemy)
  }
  return Object.fromEntries(
    seasons.map(row => {
      const id = num(row, "scheduleId")
      const times = Object.values(row).filter(
        value => typeof value === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value),
      )
      const [begin, end] = times.map(time => gameTime(String(time))).sort((a, b) => a - b)
      if (begin === undefined || end === undefined || times.length !== 2) {
        throw new Error(`${times.length} times on Stygian Onslaught season ${id}, expected 2`)
      }
      const name = g.text(row.challengeNameTextMapHash)
      const [first, ...others] = Array.isArray(row.levelIdList) ? row.levelIdList.map(enemies) : []
      if (!name || !first) throw new Error(`Stygian Onslaught season ${id} has no name or level`)
      if (others.some(other => JSON.stringify(other) !== JSON.stringify(first))) {
        throw new Error(`the difficulties of Stygian Onslaught season ${id} differ in enemies`)
      }
      return [id, { begin, end, name, enemies: first }]
    }),
  )
}

/** A season's blessing has an effect for each level entity of the season's level config. */
function blessings(g: Game, seasons: Raw[], entities: Raw[]): Record<string, Blessing> {
  const effects = new Map<unknown, string[]>()
  for (const row of entities) {
    effects.set(row.id, [...(effects.get(row.id) ?? []), plain(g.text(row.descTextMapHash))])
  }
  const table: Record<string, Blessing> = {}
  for (const row of seasons) {
    const lines = effects.get(row.monthlyLevelConfigId)
    if (!lines) throw new Error(`no blessing effects for abyss season ${row.scheduleId}`)
    table[num(row, "scheduleId")] = {
      name: g.text(row.buffnameTextMapHash),
      text: lines.join("\n"),
    }
  }
  return table
}

/** Snap.Metadata lists characters by avatar id; `characters` gives the ids of names.json's keys. */
function casts(seasons: Raw[], characters: Map<string, number>): Record<string, Cast> {
  const ids = (row: Raw, field: string) => {
    const value = row[field]
    if (!Array.isArray(value) || !value.every(id => typeof id === "number")) {
      throw new Error(`${field} is not a list of ids on ${row.Id}`)
    }
    return value
  }
  const keys = new Map([...characters].map(([key, id]) => [id, key]))
  const key = (id: number) => {
    const found = keys.get(id)
    if (!found) throw new Error(`no GOOD key for avatar ${id}`)
    return found
  }
  return Object.fromEntries(
    seasons.map(row => [
      num(row, "Id"),
      {
        elements: ids(row, "Elements").map(id => {
          const element = ELEMENT_IDS.get(id)
          if (element === undefined) throw new Error(`unknown element ${id} on theater ${row.Id}`)
          return element
        }),
        guests: ids(row, "SpecialAvatars").map(key),
        openers: ids(row, "InitialAvatars").map(key),
      },
    ]),
  )
}

function areas(totals: Raw[], cities: Raw[]): Record<string, Area> {
  const owners = new Map<unknown, number[]>()
  for (const row of cities) {
    // The dump leaves out fields at their default value, such as an empty list.
    const ids = row.areaIdVec ?? []
    if (!Array.isArray(ids)) throw new Error(`areaIdVec is not an array on city ${row.cityId}`)
    for (const area of ids) owners.set(area, [...(owners.get(area) ?? []), num(row, "cityId")])
  }
  const table: Record<string, Area> = {}
  for (const row of totals) {
    const area = num(row, "areaID")
    const found = owners.get(area) ?? []
    const [city] = found
    if (city === undefined || found.length > 1) {
      throw new Error(`area ${area} is in ${found.length} cities, expected 1`)
    }
    table[area] = { total: num(row, "totalExp"), city }
  }
  return table
}
