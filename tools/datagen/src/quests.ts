// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { num, plain, type Raw } from "./tables.ts"

export type QuestKind = "archon" | "story" | "world" | "hangout"
/**
 * An act of an Archon Quest, a story quest or a hangout, a chapter of a world quest series, or a
 * world quest of its own: what it is called, its city and the main quests that finish it.
 */
type QuestEntry = {
  kind: QuestKind
  /** The act's number, such as "Chapter I: Act I"; missing for world quests without one. */
  act?: string
  title: string
  /** A city id of the overview's cities. */
  city?: number
  /** Main quest ids; a hangout's are never marked finished, so it has none. */
  quests: number[]
  /** The hangout's chapter id, which the export's hangout endings are keyed by. */
  hangout?: number
  /** The series it belongs to with other entries of its kind, such as "Chapter I". */
  series?: string
  /** The game's summary of its first quest. */
  desc?: string
}
export type Quests = { quests: QuestEntry[] }

/** ChapterExcelConfigData's style field, an obfuscated name that changes between versions. */
const STYLE = "FOGHOPGBDML"
const STYLES: Record<string, QuestKind> = {
  CHAPTER_STYLE_TYPE_AQ: "archon",
  CHAPTER_STYLE_TYPE_PERSONALLINE: "story",
  // Natlan's tribal chronicles, which the game types as story quests.
  CHAPTER_STYLE_TYPE_TRIBAL: "story",
  CHAPTER_STYLE_TYPE_COOP_QUEST: "hangout",
}
/** Counts as of 7.2; fewer means a field moved or the format changed. */
const MINIMUM: Record<QuestKind, number> = { archon: 53, story: 80, world: 550, hangout: 19 }
/** Titles of quests that are not played: tests, unreleased and unreferenced ones. */
const UNUSED = /test|\u6d4b\u8bd5|\$UNRELEASED|\u65e0\u5f15\u7528|\u5e9f\u5f03/i
/** Tags of world quests that are not story: events, reputation requests, guides, anecdotes. */
const LEFT_OUT_TAGS = new Set([
  "MAINQUEST_TAG_ACTIVITY",
  "MAINQUEST_TAG_REPUTATION",
  "MAINQUEST_TAG_GUIDE",
  "MAINQUEST_TAG_ANECDOTE",
])
/**
 * World quest id blocks of time-limited events that carry no event id: 40000-49999 (Lantern Rite
 * and other events) and 79000-79999 (the summer islands, such as the Golden Apple Archipelago).
 */
const LIMITED_BLOCKS = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 79]
/**
 * The city of a world quest without one in the chapter table, by its id's block: every chapter
 * that names a city agrees with its first quest's block, but for a few that start elsewhere.
 */
const BLOCK_CITIES: Record<number, number> = {
  20: 1,
  21: 2,
  22: 3,
  70: 1,
  71: 2,
  72: 3,
  73: 4,
  74: 5,
  75: 6,
  76: 7,
  77: 8,
}
const CITIES = 8

/** Some names have two spaces before the act. */
const tidy = (name: string) => name.replace(/\s+/g, " ").trim()

/** An act's number after its series' name in Chinese: first act, prelude, finale, part two and so on. */
const ACT_NUMBER =
  /[\s\u00b7]*(\u7b2c[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+[\u5e55\u7ae0]|\u5e8f[\u5e55\u7ae0\u66f2\u594f]|\u5e55\u95f4|\u7ec8\u7ae0|\u5c3e\u58f0|\u5176[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+)$/
/** Where an English act or title goes on past its series' name, as in "Leroy: Dying Flash". */
const SEPARATOR = /:| - | \(/g

/** The English series name in an act, up to its last separator, or in a title, up to its first. */
const englishSeries = (e: QuestEntry) => {
  const name = e.act ?? e.title
  const at = [...name.matchAll(SEPARATOR)].map(m => m.index)
  return name.slice(0, (e.act ? at.at(-1) : at[0]) ?? name.length).trim()
}

/**
 * Names the series of entries of one kind, grouped by their Chinese act without its number or a
 * world quest's Chinese title before its middle dot: in English, by the name most of them give.
 */
function nameSeries(entries: QuestEntry[], chinese: Map<QuestEntry, string>, inChinese: boolean) {
  const groups = new Map<string, QuestEntry[]>()
  for (const e of entries) {
    const name = chinese.get(e)
    if (!name) continue
    const key = `${e.kind}:${name}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  for (const [key, members] of groups) {
    if (members.length < 2) continue
    const counts = new Map<string, number>()
    for (const e of members) counts.set(englishSeries(e), (counts.get(englishSeries(e)) ?? 0) + 1)
    const [english = ""] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))
    const series = inChinese ? key.slice(key.indexOf(":") + 1) : english
    if (!series) throw new Error(`no name for the series of "${members[0]?.title}"`)
    for (const e of members) e.series = series
  }
}

/**
 * The Archon Quests' and story quests' acts and the hangouts from ChapterExcelConfigData's style,
 * in the table's order; then the world quests, in id order, one entry per chapter where they have
 * one. Hidden, unplayed, repeatable and time-limited quests are left out.
 */
export async function buildQuests(g: Game): Promise<Quests> {
  const [mainQuests, chapters] = await Promise.all(
    ["MainQuestExcelConfigData.json", "ChapterExcelConfigData.json"].map(g.table),
  )
  if (!chapters.some(row => STYLE in row)) throw new Error("ChapterExcelConfigData's style moved")
  const played = (row: Raw) => {
    const title = g.chs(row.titleTextMapHash)
    return row.showType !== "QUEST_HIDDEN" && title !== "" && !UNUSED.test(title) && !row.repeatable
  }
  const byChapter = new Map<number, Raw[]>()
  for (const row of mainQuests) {
    if (row.chapterId === undefined || !played(row)) continue
    const id = num(row, "chapterId")
    byChapter.set(id, [...(byChapter.get(id) ?? []), row])
  }
  const mainById = new Map(mainQuests.map(row => [num(row, "id"), row]))
  const describe = (id: number | undefined) => {
    const hash = id === undefined ? undefined : mainById.get(id)?.descTextMapHash
    const desc = typeof hash === "number" ? tidy(plain(g.text(hash))) : ""
    return desc ? { desc } : {}
  }
  const chinese = new Map<QuestEntry, string>()
  const seriesKey = (kind: QuestKind, act: string, title: string) =>
    act
      ? act.replace(ACT_NUMBER, "")
      : kind === "world" && title.includes("\u00b7")
        ? title.split("\u00b7")[0]
        : ""
  const city = (row: Raw, ids: number[]) => {
    const id = typeof row.cityId === "number" ? row.cityId : undefined
    if (id !== undefined && id >= 1 && id <= CITIES) return id
    return BLOCK_CITIES[Math.floor(Math.min(...ids) / 1000)]
  }
  const entry = (kind: QuestKind, chapter: Raw, ids: number[]): QuestEntry => {
    const act = tidy(g.text(chapter.chapterNumTextMapHash))
    const title = tidy(g.text(chapter.chapterTitleTextMapHash))
    if (!title) throw new Error(`quest chapter ${chapter.id} has no title`)
    const where = kind === "hangout" ? undefined : city(chapter, ids)
    const begin = ids.includes(Number(chapter.beginQuestId)) ? Number(chapter.beginQuestId) : ids[0]
    const made: QuestEntry = {
      kind,
      ...(act ? { act } : {}),
      title,
      ...(where ? { city: where } : {}),
      quests: kind === "hangout" ? [] : ids,
      ...(kind === "hangout" ? { hangout: num(chapter, "id") } : {}),
      ...describe(begin),
    }
    const key = seriesKey(
      kind,
      tidy(g.chs(chapter.chapterNumTextMapHash)),
      tidy(g.chs(chapter.chapterTitleTextMapHash)),
    )
    if (key) chinese.set(made, key)
    return made
  }

  const unused = (chapter: Raw) => UNUSED.test(g.chs(chapter.chapterTitleTextMapHash))
  const entries: QuestEntry[] = []
  for (const chapter of chapters) {
    if (unused(chapter)) continue
    const kind = STYLES[String(chapter[STYLE])]
    const ids = (byChapter.get(num(chapter, "id")) ?? []).map(row => num(row, "id"))
    if (kind && ids.length > 0) entries.push(entry(kind, chapter, ids))
  }

  const world = (row: Raw) =>
    row.type === "WQ" &&
    played(row) &&
    (row.activityId === undefined || row.mainQuestTag === "MAINQUEST_TAG_RESIDENT_ACTIVITY") &&
    !LEFT_OUT_TAGS.has(String(row.mainQuestTag)) &&
    !LIMITED_BLOCKS.includes(Math.floor(num(row, "id") / 1000))
  const chapterById = new Map(chapters.map(row => [num(row, "id"), row]))
  const worldEntries: { first: number; entry: QuestEntry }[] = []
  const series = new Map<number, number[]>()
  for (const row of mainQuests) {
    if (!world(row)) continue
    const id = num(row, "id")
    const chapter = row.chapterId === undefined ? undefined : chapterById.get(num(row, "chapterId"))
    if (chapter && chapter.activityId === undefined) {
      series.set(num(chapter, "id"), [...(series.get(num(chapter, "id")) ?? []), id])
      continue
    }
    if (chapter) continue
    const where = BLOCK_CITIES[Math.floor(id / 1000)]
    const title = tidy(g.text(row.titleTextMapHash))
    const made: QuestEntry = {
      kind: "world",
      title,
      ...(where ? { city: where } : {}),
      quests: [id],
      ...describe(id),
    }
    const key = seriesKey("world", "", tidy(g.chs(row.titleTextMapHash)))
    if (key) chinese.set(made, key)
    worldEntries.push({ first: id, entry: made })
  }
  for (const [id, ids] of series) {
    const chapter = chapterById.get(id)
    if (!chapter || unused(chapter)) continue
    // A world quest in an Archon act's chapter, such as an interlude's epilogue, is the act's.
    if (STYLES[String(chapter[STYLE])]) continue
    worldEntries.push({ first: Math.min(...ids), entry: entry("world", chapter, ids) })
  }
  worldEntries.sort((a, b) => a.first - b.first)
  entries.push(...worldEntries.map(({ entry }) => entry))
  nameSeries(entries, chinese, g.text === g.chs)

  for (const kind of Object.keys(MINIMUM) as QuestKind[]) {
    const found = entries.filter(e => e.kind === kind).length
    if (found < MINIMUM[kind])
      throw new Error(`only ${found} ${kind} quests, expected ${MINIMUM[kind]}`)
  }
  return { quests: entries }
}
