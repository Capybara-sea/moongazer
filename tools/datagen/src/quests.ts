// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { num, type Raw } from "./tables.ts"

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
    return {
      kind,
      ...(act ? { act } : {}),
      title,
      ...(where ? { city: where } : {}),
      quests: kind === "hangout" ? [] : ids,
      ...(kind === "hangout" ? { hangout: num(chapter, "id") } : {}),
    }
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
    worldEntries.push({
      first: id,
      entry: { kind: "world", title, ...(where ? { city: where } : {}), quests: [id] },
    })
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

  for (const kind of Object.keys(MINIMUM) as QuestKind[]) {
    const found = entries.filter(e => e.kind === kind).length
    if (found < MINIMUM[kind])
      throw new Error(`only ${found} ${kind} quests, expected ${MINIMUM[kind]}`)
  }
  return { quests: entries }
}
