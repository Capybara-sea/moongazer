// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The achievements page's data: the game's achievements from the table `cargo
 * xtask gen-data` builds, and what an account has finished of them.
 */

import { collection as data } from "@/domain/gameData"
import type { Achievements } from "./account"

export type AchievementInfo = {
  id: number
  goal: number
  title: string
  desc: string
  target: number
  primogems: number
  hidden?: boolean
  previous?: number
  version?: string
  /** world, archon, hangout or commission. */
  quest?: string
  /** "none" when the game shows no count, "thousandths" for counts in thousandths. */
  count?: string
}

type Table = {
  achievementGoals: { id: number; name: string; icon: string }[]
  achievements: AchievementInfo[]
  achievementsLeftOut: number[]
  quests: { title: string; achievements?: number[] }[]
}

const table: Table = data

export const ACHIEVEMENT_GOALS = table.achievementGoals
const achievementsById = new Map(table.achievements.map(item => [item.id, item]))
const achievementIcons = new Map(ACHIEVEMENT_GOALS.map(goal => [goal.id, goal.icon]))

export function achievementDetails(id: number) {
  const info = achievementsById.get(id)
  return info && { title: info.title, icon: achievementIcons.get(info.goal) }
}

const byId = new Map(table.achievements.map(a => [a.id, a]))
export const achievementInfo = (id: number) => byId.get(id)

/** The achievements each quest entry gives, by its title in lower case. */
const BY_QUEST = new Map<string, Set<number>>()
for (const { title, achievements = [] } of table.quests) {
  const key = title.toLowerCase()
  if (achievements.length > 0)
    BY_QUEST.set(key, new Set([...(BY_QUEST.get(key) ?? []), ...achievements]))
}

/** The game versions that added achievements, newest first. */
export const ACHIEVEMENT_VERSIONS = newestFirst(table.achievements.flatMap(a => a.version ?? []))

/** Each version once, 7.10 before 7.9. */
export function newestFirst(versions: string[]): string[] {
  return [...new Set(versions)].sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
}

/** One tier, with what the account has of it. */
export type AchievementRow = {
  info: AchievementInfo
  done: boolean
  /** When it was finished, where the game kept the time. */
  at?: number
  /** The series' count where it is known, as the game shows it. */
  current?: number
  /** The target as the game shows it; undefined where it shows no count. */
  shownTarget?: number
}

/** The tiers of one achievement, in order; most have one. */
export type AchievementSeries = { goal: number; rows: AchievementRow[] }

export type AchievementView = {
  series: AchievementSeries[]
  /** Finished and all, by goal id, of what this snapshot's game version has. */
  goals: Map<number, { done: number; total: number }>
  done: number
  total: number
  primogems: { earned: number; total: number }
  /** Ids in the snapshot that the bundled table lacks: a newer game version added them. */
  newer: number
}

/** The tiers by series, each series under its first tier, in the game's order. */
const SERIES: AchievementInfo[][] = (() => {
  const next = new Map<number, AchievementInfo>()
  for (const a of table.achievements) if (a.previous !== undefined) next.set(a.previous, a)
  const series: AchievementInfo[][] = []
  for (const a of table.achievements) {
    if (a.previous !== undefined && byId.has(a.previous)) continue
    const tiers = [a]
    for (let tier = next.get(a.id); tier; tier = next.get(tier.id)) tiers.push(tier)
    series.push(tiers)
  }
  return series
})()

/**
 * Whether the snapshot's game version has the achievement: it lists it as finished or unfinished;
 * without a list of the unfinished, every one counts.
 */
export const inSnapshot = ({ done, progress }: Achievements, id: number) =>
  !progress || done.has(id) || progress.has(id)

/** Counts in thousandths show in whole units, rounded down. */
const scale = (info: AchievementInfo, n: number) =>
  info.count === "thousandths" ? Math.floor(n / 1000) : n

/**
 * The account's achievements in the game's order. What the snapshot's game
 * version has is what it lists as finished or unfinished; tiers it lists in
 * neither came later and are left out. Without that list every tier counts.
 */
export function achievementView(state: Achievements | undefined): AchievementView {
  const done = state?.done ?? new Map<number, number | undefined>()
  const progress = state?.progress ?? null
  const known = new Set([...table.achievements.map(a => a.id), ...table.achievementsLeftOut])
  const series: AchievementSeries[] = []
  const goals = new Map<number, { done: number; total: number }>()
  let finished = 0
  let total = 0
  let earned = 0
  let primogems = 0
  for (const tiers of SERIES) {
    const listed = tiers.filter(t => !state || inSnapshot(state, t.id))
    const [first] = listed
    if (!first) continue
    const rows = listed.map((info, i) => {
      const isDone = done.has(info.id)
      // Tiers of a series share one count. A finished tier has its own where
      // the game sent one, else the next tier's while that is not finished yet.
      const next = listed[i + 1]
      const kept = state?.counts?.get(info.id)
      const count = isDone
        ? kept !== undefined
          ? { current: kept }
          : next && !done.has(next.id)
            ? progress?.get(next.id)
            : undefined
        : progress?.get(info.id)
      const shows = info.count !== "none" && info.target > 1
      return {
        info,
        done: isDone,
        at: done.get(info.id),
        current: shows && count ? scale(info, count.current) : undefined,
        shownTarget: shows ? scale(info, info.target) : undefined,
      }
    })
    // One count a series: on the tier being worked on, or the last once all are done.
    const shown = rows.findIndex(row => !row.done)
    const counted = shown === -1 ? rows.length - 1 : shown
    for (const [i, row] of rows.entries()) if (i !== counted) row.current = undefined
    series.push({ goal: first.goal, rows })
    const goal = goals.get(first.goal) ?? { done: 0, total: 0 }
    for (const row of rows) {
      goal.total++
      total++
      primogems += row.info.primogems
      if (row.done) {
        goal.done++
        finished++
        earned += row.info.primogems
      }
    }
    goals.set(first.goal, goal)
  }
  let newer = 0
  for (const id of [...done.keys(), ...(progress?.keys() ?? [])]) if (!known.has(id)) newer++
  return {
    series,
    goals,
    done: finished,
    total,
    primogems: { earned, total: primogems },
    newer,
  }
}

export type AchievementFilter = "all" | "done" | "todo"
/** The game's order, or the latest finished first. */
export type AchievementSort = "game" | "recent"

type ListOptions = {
  goal: number | null
  filter: AchievementFilter
  /** The game version that added the tier, or null for every version. */
  version: string | null
  query: string
  hiddenShown: boolean
  sort: AchievementSort
}

/**
 * The series to show, each with only its tiers that pass; unfinished hidden
 * tiers only with `hiddenShown` or a search. Sorted by `recent`, a series goes by the latest
 * finish time among its tiers shown; those with none follow in the game's order.
 */
export function visibleSeries(
  view: AchievementView,
  { goal, filter, version, query, hiddenShown, sort }: ListOptions,
): AchievementSeries[] {
  const q = query.trim().toLowerCase()
  // A quest's whole name, as its tag on the quests page searches for, finds what it gives too.
  const given = BY_QUEST.get(q)
  const matches = (row: AchievementRow) =>
    row.info.title.toLowerCase().includes(q) ||
    row.info.desc.toLowerCase().includes(q) ||
    given?.has(row.info.id)
  const shown = view.series.flatMap(s => {
    if (goal !== null && s.goal !== goal) return []
    if (q && !s.rows.some(matches)) return []
    const rows = s.rows.filter(
      r =>
        (filter === "all" || r.done === (filter === "done")) &&
        (version === null || r.info.version === version) &&
        (hiddenShown || q !== "" || !r.info.hidden || r.done),
    )
    return rows.length > 0 ? [{ goal: s.goal, rows }] : []
  })
  if (sort === "game") return shown
  const latest = new Map(shown.map(s => [s, Math.max(-1, ...s.rows.map(r => r.at ?? -1))]))
  return shown.sort((a, b) => (latest.get(b) ?? -1) - (latest.get(a) ?? -1))
}

/**
 * What the list shows: the series that pass in the goal picked, or in every
 * goal where this snapshot lacks that goal or the filters leave nothing in it.
 * `hits` are the goals the filters leave something in.
 */
export function listedSeries(view: AchievementView, options: ListOptions) {
  const matched = visibleSeries(view, { ...options, goal: null })
  const hits = new Set(matched.map(s => s.goal))
  const { goal } = options
  const shown = goal !== null && view.goals.has(goal) && hits.has(goal) ? goal : null
  return {
    series: shown === null ? matched : matched.filter(s => s.goal === shown),
    goal: shown,
    hits,
  }
}
