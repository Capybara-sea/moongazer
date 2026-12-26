// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The quests page's data: the Archon Quests' and story quests' acts, the world quests and the
 * hangouts from the table `cargo xtask gen-data` builds, and which of them an account has done.
 */

import { collection as data } from "@/domain/gameData"
import { fitsPicks } from "@/lib/picks"
import type { Account } from "./account"
import { type AchievementInfo, achievementInfo, inSnapshot } from "./achievements"

export const QUEST_KINDS = ["archon", "story", "world", "hangout"] as const
export type QuestKind = (typeof QUEST_KINDS)[number]

export type QuestNeeds = {
  /** Characters to have, by GOOD key. */
  characters?: string[]
  /** True when any one of them will do. */
  any?: boolean
  /** The level they have to be. */
  level?: number
  /** The friendship level they have to be at. */
  friendship?: number
  /** "sevenDays" or "weekly" or "daily": how long it waits after the quest before it. */
  wait?: string
}

export type QuestInfo = {
  kind: QuestKind
  act?: string
  title: string
  /** Ids of the achievements that finishing its quests, or a step of them, gives. */
  achievements?: number[]
  /** A city of the overview's cities; missing for hangouts and a few world quests. */
  city?: number
  /** Main quest ids that finish it; none for a hangout. */
  quests: number[]
  /** Their names, in the same order, where there are several. */
  parts?: string[]
  /** What an account needs before it can be taken, where known. */
  needs?: QuestNeeds
  /** A hangout's chapter id. */
  hangout?: number
  /** The series it belongs to with other entries of its kind, such as "Chapter I". */
  series?: string
  /** The game's summary of its first quest. */
  desc?: string
  /** Its chapter's icon in the game's quest menu, a white glyph. */
  icon: string
  /** The first quest of the world quests it is a choice between, one of which an account can do. */
  choice?: number
  /** The main quest after which it can no longer be accepted, missed unless under way by then. */
  missedAfter?: number
  /** True when that quest also removes it while under way. */
  missedActive?: boolean
  /** The weapon, by GOOD key, whose owner is taken to have missed it, unless under way. */
  missedWith?: string
}

const isKind = (kind: string): kind is QuestKind => QUEST_KINDS.some(k => k === kind)

export const QUESTS: QuestInfo[] = data.quests.flatMap(q =>
  isKind(q.kind) ? [{ ...q, kind: q.kind }] : [],
)

export type QuestStatus = "done" | "progress" | "todo" | "missed"

/** One of an entry's main quests. */
export type QuestPart = { id: number; name: string; status: "done" | "progress" | "todo" }

/** An achievement an entry gives; `done` missing when the snapshot has no achievements. */
export type QuestAchievement = { info: AchievementInfo; done?: boolean }

export type QuestRow = {
  info: QuestInfo
  /** Missing for a hangout when the snapshot has no hangouts. */
  status?: QuestStatus
  /** Main quests finished of all, or a hangout's endings claimed of all; total 0 when unknown. */
  done: number
  total: number
  /** Its main quests, where there are several. */
  parts?: QuestPart[]
  /** The achievements it gives, those of the snapshot's game version. */
  achievements?: QuestAchievement[]
  /**
   * Whether the account has the characters it needs, at their level and friendship (a friendship
   * the snapshot does not have counts as reached); missing when the snapshot has none.
   */
  needsMet?: boolean
  /** True when the account has not got the characters it needs, whatever their level. */
  lacks?: boolean
  /** Its choice's status: done when one of the quests is, under way when one is. */
  chosen?: QuestStatus
}

/** The status the table filters and counts by: a choice's for its quests. */
const statusOf = (r: QuestRow) => r.chosen ?? r.status

export type QuestView = {
  rows: QuestRow[]
  /** Done of all but the missed, by kind; hangouts missing when the snapshot has none. */
  kinds: Partial<Record<QuestKind, { done: number; total: number }>>
  /** All hangout endings claimed of all. */
  endings?: { claimed: number; total: number }
}

/**
 * An act or world quest is done when all its main quests are, under way when one is done or
 * accepted; a hangout act is done when all its endings are claimed, under way when one is.
 * A choice counts once, done when one of its quests is. A quest that can no longer be done is
 * missed and not counted. Undefined when the snapshot has no quest list.
 */
export function questView(account: Account): QuestView | undefined {
  const finished = account.collections?.quests
  if (!finished) return undefined
  const active = account.collections?.activeQuests
  const endings = account.collections?.hangoutEndings
  const given = (info: QuestInfo) => {
    const state = account.achievements
    const achievements = info.achievements?.flatMap((id): QuestAchievement[] => {
      const known = achievementInfo(id)
      if (!known || (state && !inSnapshot(state, id))) return []
      return [{ info: known, ...(state ? { done: state.done.has(id) } : {}) }]
    })
    return achievements?.length ? { achievements } : {}
  }
  const levels = new Map(account.characters.map(c => [c.key, c.level]))
  const weapons = new Set(account.weapons.map(w => w.key))
  const met = ({ needs }: QuestInfo) => {
    if (!needs?.characters || levels.size === 0) return {}
    const ready = (key: string) =>
      (levels.get(key) ?? 0) >= (needs.level ?? 1) &&
      (account.characterInfo.get(key)?.friendship ?? Infinity) >= (needs.friendship ?? 0)
    const has = (key: string) => levels.has(key)
    const owned = needs.any ? needs.characters.some(has) : needs.characters.every(has)
    return {
      needsMet: needs.any ? needs.characters.some(ready) : needs.characters.every(ready),
      ...(owned ? {} : { lacks: true }),
    }
  }
  const rows = QUESTS.map((info): QuestRow => {
    if (info.kind === "hangout") {
      if (!endings) return { info, done: 0, total: 0 }
      const { claimed, total } = endings.get(info.hangout ?? 0) ?? { claimed: 0, total: 0 }
      const status = total > 0 && claimed === total ? "done" : claimed > 0 ? "progress" : "todo"
      return { info, status, done: claimed, total }
    }
    const done = info.quests.filter(id => finished.has(id)).length
    const total = info.quests.length
    const accepted = info.quests.some(id => active?.has(id))
    const passed =
      (info.missedAfter !== undefined && finished.has(info.missedAfter)) ||
      (info.missedWith !== undefined && weapons.has(info.missedWith))
    const missed = passed && (info.missedActive || !accepted)
    const open = missed ? "missed" : done > 0 || accepted ? "progress" : "todo"
    const parts = info.parts?.map((name, i): QuestPart => {
      const id = info.quests[i] ?? 0
      return {
        id,
        name,
        status: finished.has(id) ? "done" : active?.has(id) ? "progress" : "todo",
      }
    })
    return {
      info,
      status: done === total ? "done" : open,
      done,
      total,
      ...(parts ? { parts } : {}),
      ...given(info),
      ...met(info),
    }
  })
  const choices = new Map<number, QuestRow[]>()
  for (const r of rows)
    if (r.info.choice) choices.set(r.info.choice, [...(choices.get(r.info.choice) ?? []), r])
  for (const members of choices.values()) {
    const statuses = members.map(r => r.status)
    const chosen = statuses.includes("done")
      ? "done"
      : statuses.includes("progress")
        ? "progress"
        : "todo"
    for (const r of members) r.chosen = chosen
  }
  const kinds: QuestView["kinds"] = {}
  for (const kind of QUEST_KINDS) {
    if (kind === "hangout" && !endings) continue
    // A choice by its first quest.
    const of = rows.filter(
      r =>
        r.info.kind === kind &&
        r.status !== "missed" &&
        (!r.info.choice || r.info.choice === r.info.quests[0]),
    )
    kinds[kind] = { done: of.filter(r => statusOf(r) === "done").length, total: of.length }
  }
  return { rows, kinds, endings: account.collections?.hangouts }
}

export type QuestCity = number | "other"
export type QuestFilters = {
  kind: "all" | QuestKind
  /** City ids, "other" for none; empty for all. */
  city: readonly QuestCity[]
  /** Empty for all. */
  status: readonly QuestStatus[]
  query: string
  /** Leaves out a choice's quests not taken once one of them is done. */
  onlyChosen: boolean
  /** Leaves out what is not done and needs characters the account has not got. */
  onlyOwned: boolean
  /** Shows every summary, so the search looks in all of them. */
  peekAll: boolean
}

/** Whether a choice's quest is done by another of its quests instead. */
export const notChosen = (r: QuestRow) => r.chosen === "done" && r.status !== "done"

/** Whether the entry's summary is no spoiler: it is done or under way itself. */
export const summaryKnown = (r: QuestRow) => r.status === "done" || r.status === "progress"

const contains = (texts: (string | undefined)[], q: string) =>
  texts.some(text => text?.toLowerCase().includes(q))

/** Whether a search finds one of the entry's main quests by name, but not the entry by its own. */
export function foundInParts({ info }: QuestRow, query: string) {
  const q = query.trim().toLowerCase()
  return (
    q !== "" && contains(info.parts ?? [], q) && !contains([info.series, info.act, info.title], q)
  )
}

/**
 * The rows the table shows for a kind, the cities, the statuses, the ticks and a search in the
 * names, those of the main quests included, and in the summary where it is no spoiler or every
 * summary shows.
 */
export function listedQuests(view: QuestView, filters: QuestFilters) {
  const { kind, city, status, query, onlyChosen, onlyOwned, peekAll } = filters
  const q = query.trim().toLowerCase()
  return view.rows.filter(
    r =>
      (kind === "all" || r.info.kind === kind) &&
      !(onlyChosen && notChosen(r)) &&
      !(onlyOwned && r.lacks && r.status !== "done") &&
      fitsPicks(city, c => c === (r.info.city ?? "other")) &&
      fitsPicks(status, s => s === statusOf(r)) &&
      (q === "" ||
        contains(
          [
            r.info.series,
            r.info.act,
            r.info.title,
            ...(r.info.parts ?? []),
            peekAll || summaryKnown(r) ? r.info.desc : undefined,
          ],
          q,
        )),
  )
}

/** A series or a choice with the entries of it the table lists, or an entry of neither. */
export type QuestItem = {
  key: string
  kind: QuestKind
  /** Missing for an entry of no series. */
  series?: string
  /** True for the world quests of a choice, which has no progress. */
  choice?: boolean
  /** The entries listed; a series' others are left out by the filters. */
  rows: QuestRow[]
  /** The city all its entries share. */
  city?: number
  /** For a series, made of its entries' as one entry's is of its quests. */
  status?: QuestStatus
  /** A series' entries done of all but the missed; an entry's quests or endings. */
  done: number
  total: number
}

/** The listed rows, each series' and each choice's together where its first listed entry is. */
export function questItems(view: QuestView, filters: QuestFilters): QuestItem[] {
  const members = new Map<string, QuestRow[]>()
  for (const r of view.rows) {
    if (!r.info.series) continue
    const key = `${r.info.kind}:${r.info.series}`
    members.set(key, [...(members.get(key) ?? []), r])
  }
  const items = new Map<string, QuestItem>()
  for (const r of listedQuests(view, filters)) {
    if (r.info.choice) {
      const key = `choice-${r.info.choice}`
      const item = items.get(key)
      if (item) item.rows.push(r)
      else {
        const all = view.rows.filter(m => m.info.choice === r.info.choice)
        const cities = new Set(all.map(m => m.info.city))
        items.set(key, {
          key,
          kind: r.info.kind,
          choice: true,
          rows: [r],
          ...(cities.size === 1 ? { city: r.info.city } : {}),
          status: r.chosen,
          done: 0,
          total: 0,
        })
      }
      continue
    }
    const all = r.info.series ? members.get(`${r.info.kind}:${r.info.series}`) : undefined
    if (!all) {
      const key = `${r.info.kind}-${r.info.hangout ?? r.info.quests[0]}`
      items.set(key, {
        key,
        kind: r.info.kind,
        rows: [r],
        city: r.info.city,
        status: r.status,
        done: r.done,
        total: r.total,
      })
      continue
    }
    const key = `${r.info.kind}:${r.info.series}`
    const item = items.get(key)
    if (item) {
      item.rows.push(r)
      continue
    }
    const cities = new Set(all.map(m => m.info.city))
    const counted = all.filter(m => m.status !== "missed")
    const done = counted.filter(m => m.status === "done").length
    const status = counted.some(m => !m.status)
      ? undefined
      : counted.length === 0
        ? "missed"
        : done === counted.length
          ? "done"
          : counted.some(m => m.status !== "todo")
            ? "progress"
            : "todo"
    items.set(key, {
      key,
      kind: r.info.kind,
      series: r.info.series,
      rows: [r],
      ...(cities.size === 1 ? { city: all[0]?.info.city } : {}),
      status,
      done,
      total: counted.length,
    })
  }
  return [...items.values()]
}
