// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { download } from "./download.ts"
import { anecdoteGuide, anecdoteRules, unobtainableAchievements } from "./manual.ts"
import { list, num, plain, type Raw, str } from "./tables.ts"
import { unlistedVersion } from "./versions.ts"

type Pin = { repo: string; commit: string }

/** What an achievement's quest is: a world quest, an Archon Quest, a hangout or a commission. */
type QuestKind = "world" | "archon" | "hangout" | "commission"
type Achievement = {
  id: number
  goal: number
  title: string
  desc: string
  /** The count to reach; 1 for one-off ones. */
  target: number
  primogems: number
  hidden?: true
  /** The tier before it in a series. */
  previous?: number
  /** The game version that added it, from Snap.Metadata, or by `unlistedVersion` where it lacks it. */
  version?: string
  quest?: QuestKind
  /** How the game shows the count: only done or not, or in thousandths (seconds of gliding). */
  count?: "none" | "thousandths"
}
type Anecdote = {
  id: number
  area: number
  /** The character's GOOD key; its name where it is not a playable character. */
  character: string
  title: string
  summary: string
  /** The game's hint before it is met; hidden ones have none. */
  hint?: string
  hidden?: true
  /** The anecdote it comes after. */
  after?: number
  /** Only in the day, or only at night. */
  time?: "day" | "night"
  /** From the hand-written guide (manual.ts): where it is and how it comes. */
  place?: string
  trigger?: string
  /** Anecdotes to record first. */
  requires?: number[]
  quest?: { id: number; name: string }
  owns?: string
  tip?: string
  unsure?: string
}
export type Collection = {
  /** The goals in the game's order, with the game's icon name. */
  achievementGoals: { id: number; name: string; icon: string }[]
  achievements: Achievement[]
  /** Achievements the game data has but the list leaves out (retired or unobtainable), which an
   * account may still carry, so the page does not count them as a newer version's. */
  achievementsLeftOut: number[]
  anecdoteAreas: Record<string, string>
  anecdotes: Anecdote[]
  /** Variant ids the export may use for a main entry: each pair of players meets only one. */
  anecdoteVariants: Record<string, number>
  /** Seals per reward and the primogems a reward gives. */
  anecdoteReward: { seals: number; primogems: number }
  anecdoteRules: typeof anecdoteRules
}

const PRIMOGEM = 201

/**
 * Most of the anecdote table's fields have obfuscated names that change between versions, so these
 * are read by name and the counts checked below fail the run when they move. The new names are
 * the fields that hold the same values: AnecdoteExcelConfigData's id (100001 and up), area id,
 * text hashes of the title ("character·title"), hint and summary, the hidden flag (true on 34
 * rows), the test flag (true on 2), the variant's main entry, the entry it comes after, the NPC
 * and the time condition (QUEST_COND_IS_DAYTIME).
 */
const ANECDOTE = {
  id: "GNLFNPFBMFG",
  area: "AOCMPGLNACP",
  title: "HMCHFNGJEOF",
  hint: "IDFMGGHDBAG",
  summary: "LPJLECHHHGF",
  hidden: "isHide",
  test: "KBPAKNNNMAN",
  variantOf: "KLBMDGKIPGN",
  after: "FFGJCDDBIDO",
  npc: "JDCNKBADLFF",
  conditions: "BKNLCLKBPLK",
} as const
/** AnecdoteExtraExcelConfigData: the NPC id and its name's text hash. */
const ANECDOTE_EXTRA = { npc: "npcId", name: "NCCDHOCONLJ" } as const
/** Counts as of 7.2; fewer means a field moved or the format changed. */
const ANECDOTE_MINIMUM = { entries: 156, hidden: 32, areas: 8, characters: 69 }
/** Between the NPC's name and the title: "character·title" in Chinese, "character: title" in
 * English. */
const TITLE_SEPARATORS = ["·", ": "]

/**
 * `version` is the game version of `g`'s data, where known; `characters` gives the GOOD key of
 * each playable character's Chinese name.
 */
export async function buildCollection(
  snap: Pin,
  version: string | undefined,
  g: Game,
  characters: Map<string, string>,
): Promise<Collection> {
  const [achievementRows, goals, rewards, quests, snapAchievements] = await Promise.all([
    g.table("AchievementExcelConfigData.json"),
    g.table("AchievementGoalExcelConfigData.json"),
    g.table("RewardExcelConfigData.json"),
    g.table("MainQuestExcelConfigData.json"),
    download(snap.repo, snap.commit, "Genshin/CHS/Achievement.json").then(json =>
      list(JSON.parse(json), "Achievement.json"),
    ),
  ])
  const primogems = primogemRewards(rewards)
  const versions = new Map(snapAchievements.map(row => [num(row, "Id"), str(row, "Version")]))
  const unlisted = unlistedVersion(versions.values(), version)
  const questTypes = new Map(quests.map(row => [row.id, row.type]))
  for (const id of unobtainableAchievements) {
    if (!achievementRows.some(row => row.id === id))
      throw new Error(`no achievement ${id} to leave out`)
  }
  const achievements = achievementRows
    .filter(listedAchievement)
    .map(row =>
      achievement(g, row, primogems, versions.get(num(row, "id")) ?? unlisted, questTypes),
    )
  const achievementsLeftOut = achievementRows
    .filter(row => !listedAchievement(row))
    .map(row => num(row, "id"))
    .sort((a, b) => a - b)
  const used = new Set(achievements.map(a => a.goal))
  const goalOrder = new Map<number, number>()
  const achievementGoals = goals
    .map(row => ({ id: Number(row.id ?? 0), name: g.text(row.nameTextMapHash), order: row }))
    .filter(goal => used.has(goal.id))
    .sort((a, b) => num(a.order, "orderId") - num(b.order, "orderId"))
    .map(({ id, name, order }, i) => {
      goalOrder.set(id, i)
      const icon = order.iconPath
      if (typeof icon !== "string" || !icon) throw new Error(`achievement goal ${id} has no icon`)
      return { id, name, icon }
    })
  if (goalOrder.size !== used.size) throw new Error("an achievement's goal is not in the goals")
  const order = new Map(achievementRows.map(row => [row.id, Number(row.orderId ?? 0)]))
  achievements.sort(
    (a, b) =>
      (goalOrder.get(a.goal) ?? 0) - (goalOrder.get(b.goal) ?? 0) ||
      (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0) ||
      a.id - b.id,
  )
  return {
    achievementGoals,
    achievements,
    achievementsLeftOut,
    ...(await anecdotes(g, characters, primogems, new Set(quests.map(row => num(row, "id"))))),
    anecdoteRules,
  }
}

/** Whether the list has an achievement: not a retired or unobtainable one. */
export const listedAchievement = (row: Raw) =>
  !row.isDisuse && !unobtainableAchievements.has(num(row, "id"))

/** Primogems by reward id, for rewards that give any. */
function primogemRewards(rewards: Raw[]) {
  const table = new Map<number, number>()
  for (const row of rewards) {
    for (const item of list(row.rewardItemList ?? [], "rewardItemList")) {
      if (item.itemId === PRIMOGEM) table.set(num(row, "rewardId"), num(item, "itemCount"))
    }
  }
  return table
}

function achievement(
  g: Game,
  row: Raw,
  primogems: Map<number, number>,
  version: string | undefined,
  questTypes: Map<unknown, unknown>,
): Achievement {
  const id = num(row, "id")
  const target = num(row, "progress")
  const show = row.progressShowType
  const thousandths = show === "PROGRESSTYPE_THOUSAND_TO_ONE"
  const shown = thousandths ? target / 1000 : target
  const quest = questKind(row, questTypes)
  return {
    id,
    goal: Number(row.goalId ?? 0),
    title: plain(g.text(row.titleTextMapHash)),
    desc: plain(g.text(row.descTextMapHash).replaceAll("{param0}", String(shown))),
    target,
    primogems: primogems.get(num(row, "finishRewardId")) ?? 0,
    ...(row.isShow === "SHOWTYPE_HIDE" ? { hidden: true as const } : {}),
    ...(typeof row.preStageAchievementId === "number"
      ? { previous: row.preStageAchievementId }
      : {}),
    ...(version ? { version } : {}),
    ...(quest ? { quest } : {}),
    ...(show === "PROGRESSTYPE_FINISH" ? { count: "none" as const } : {}),
    ...(thousandths ? { count: "thousandths" as const } : {}),
  }
}

/**
 * The main quests the achievement's trigger names. Finish-quest triggers name subquests, whose
 * main quest is the id without its last two digits; a quest variable is a main quest's likewise.
 */
export function triggerQuests(row: Raw): number[] {
  const trigger = row.triggerConfig as Raw | undefined
  const kind = trigger?.triggerType
  const params = (Array.isArray(trigger?.paramList) ? trigger.paramList : [])
    .filter((p): p is string => typeof p === "string" && p !== "")
    .flatMap(p => p.split(","))
    .map(Number)
  if (kind === "TRIGGER_FINISH_QUEST_AND" || kind === "TRIGGER_FINISH_QUEST_OR")
    return params.map(id => Math.floor(id / 100))
  if (kind === "TRIGGER_FINISH_PARENT_QUEST_AND" || kind === "TRIGGER_FINISH_PARENT_QUEST_OR")
    return params
  if (kind === "TRIGGER_QUEST_GLOBAL_VAR_EQUAL")
    return params.slice(0, 1).map(id => Math.floor(id / 100))
  return []
}

/**
 * From the main quest the achievement's trigger names. The main quest table's type is WQ for world
 * quests, LQ for hangouts, IQ for commissions and none for Archon Quests; co-op and daily triggers
 * have no quest to look up.
 */
function questKind(row: Raw, types: Map<unknown, unknown>): QuestKind | undefined {
  const kind = (row.triggerConfig as Raw | undefined)?.triggerType
  if (kind === "TRIGGER_DAILY_TASK_VAR_EQUAL") return "commission"
  if (kind === "TRIGGER_MAIN_COOP_SAVE_POINT_AND" || kind === "TRIGGER_MAIN_COOP_VAR_EQUAL")
    return "hangout"
  const main = triggerQuests(row).find(id => types.has(id))
  if (main === undefined) return undefined
  const type = types.get(main)
  if (type === undefined) return "archon"
  return ({ WQ: "world", LQ: "hangout", IQ: "commission" } as const)[String(type)]
}

async function anecdotes(
  g: Game,
  characters: Map<string, string>,
  primogems: Map<number, number>,
  mainQuests: Set<number>,
) {
  const [rows, extras, areaRows, constants] = await Promise.all([
    g.table("AnecdoteExcelConfigData.json"),
    g.table("AnecdoteExtraExcelConfigData.json"),
    g.table("AnecdoteAreaExcelConfigData.json"),
    g.table("AnecdoteConstExcelConfigData.json"),
  ])
  const npcs = new Map(extras.map(row => [num(row, ANECDOTE_EXTRA.npc), row[ANECDOTE_EXTRA.name]]))
  const anecdoteVariants: Record<string, number> = {}
  const entries: Anecdote[] = []
  for (const row of rows) {
    if (row[ANECDOTE.test] === true) continue
    const id = num(row, ANECDOTE.id)
    const main = row[ANECDOTE.variantOf]
    if (typeof main === "number") {
      anecdoteVariants[id] = main
      continue
    }
    const npc = npcs.get(num(row, ANECDOTE.npc))
    const name = npc === undefined ? "" : g.text(npc)
    if (!name) throw new Error(`no name for the NPC of anecdote ${id}`)
    const title = g.text(row[ANECDOTE.title])
    const prefix = TITLE_SEPARATORS.map(separator => `${name}${separator}`).find(prefix =>
      title.startsWith(prefix),
    )
    if (!prefix) throw new Error(`anecdote ${id} is not titled "${name}·…"`)
    const hint = row[ANECDOTE.hint]
    const after = row[ANECDOTE.after]
    const time = daytime(row[ANECDOTE.conditions], id)
    entries.push({
      id,
      area: num(row, ANECDOTE.area),
      character: characters.get(g.chs(npc)) ?? name,
      title: title.slice(prefix.length),
      summary: plain(g.text(row[ANECDOTE.summary])),
      ...(plain(g.chs(hint)) ? { hint: plain(g.text(hint)) } : {}),
      ...(row[ANECDOTE.hidden] === true ? { hidden: true as const } : {}),
      ...(typeof after === "number" ? { after } : {}),
      ...(time ? { time } : {}),
    })
  }
  const ids = new Set(entries.map(e => e.id))
  for (const [variant, main] of Object.entries(anecdoteVariants)) {
    if (!ids.has(main)) throw new Error(`anecdote variant ${variant} names ${main}, not an entry`)
  }
  const anecdoteAreas = Object.fromEntries(
    areaRows.map(row => [num(row, "areaId"), g.text(row.areaNameTextMapHash)]),
  )
  const counts = {
    entries: entries.length,
    hidden: entries.filter(e => e.hidden).length,
    areas: new Set(entries.map(e => e.area)).size,
    characters: new Set(entries.map(e => e.character)).size,
  }
  for (const [what, least] of Object.entries(ANECDOTE_MINIMUM)) {
    const found = counts[what as keyof typeof counts]
    if (found < least) throw new Error(`only ${found} anecdote ${what}, expected at least ${least}`)
  }
  for (const e of entries) {
    if (!(e.area in anecdoteAreas)) throw new Error(`anecdote ${e.id} is in unknown area ${e.area}`)
  }
  const keys = new Set(characters.values())
  for (const [id, guide] of Object.entries(anecdoteGuide)) {
    const entry = entries.find(e => e.id === Number(id))
    if (!entry) throw new Error(`the anecdote guide names ${id}, not an entry`)
    const { after: requires, quest, owns, ...texts } = guide
    for (const other of requires ?? []) {
      if (!ids.has(other))
        throw new Error(`the guide's anecdote ${id} needs ${other}, not an entry`)
    }
    if (guide.quest && !mainQuests.has(guide.quest.id)) {
      throw new Error(`the guide's anecdote ${id} needs quest ${guide.quest.id}, not a main quest`)
    }
    if (guide.owns && !keys.has(guide.owns)) {
      throw new Error(`the guide's anecdote ${id} needs ${guide.owns}, not a character`)
    }
    if (guide.trigger && !entry.hidden) throw new Error(`the guide gives anecdote ${id} a trigger`)
    Object.assign(
      entry,
      Object.fromEntries(Object.entries(texts).map(([field, text]) => [field, g.manual(text)])),
      quest ? { quest: { ...quest, name: g.manual(quest.name) } } : {},
      owns ? { owns } : {},
      requires ? { requires } : {},
    )
  }
  const rules = anecdoteRules
  for (const id of [
    rules.daily.id,
    rules.daily.last,
    rules.lauma.choice,
    rules.lauma.farewell,
    ...rules.chains.flat(),
  ]) {
    if (!ids.has(id)) throw new Error(`anecdote rule names ${id}, not an entry`)
  }
  const constant = (type: string) => {
    const value = Number(constants.find(row => row.type === type)?.param)
    if (!Number.isInteger(value) || value <= 0) throw new Error(`no anecdote constant ${type}`)
    return value
  }
  const reward = primogems.get(constant("ANECDOTE_REWARD_ID"))
  if (!reward) throw new Error("the anecdote reward gives no primogems")
  return {
    anecdoteAreas,
    anecdotes: entries,
    anecdoteVariants,
    anecdoteReward: { seals: constant("ANECDOTE_REWARD_TARGET_COUNT"), primogems: reward },
  }
}

/** The day or night condition some anecdotes have, with parameter 0 for day and 1 for night. */
function daytime(conditions: unknown, id: number): "day" | "night" | undefined {
  const found = list(conditions ?? [], `conditions of anecdote ${id}`).filter(
    c => c.type !== undefined,
  )
  if (found.length === 0) return undefined
  const [condition] = found
  if (found.length > 1 || condition?.type !== "QUEST_COND_IS_DAYTIME") {
    throw new Error(`anecdote ${id} has conditions other than the time of day`)
  }
  const param = str(condition, "param")
  if (param !== "0" && param !== "1") throw new Error(`time condition ${param} on anecdote ${id}`)
  return param === "0" ? "day" : "night"
}
