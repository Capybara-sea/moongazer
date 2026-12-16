// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import data from "@/generated/collection.json"
import type { Achievements } from "./account"
import {
  type AchievementFilter,
  type AchievementInfo,
  type AchievementSort,
  achievementView,
  listedSeries,
  newestFirst,
  visibleSeries,
} from "./achievements"

const all: AchievementInfo[] = data.achievements

/** A three-tier series with counts, from the bundled table: its tiers in order. */
const tiers = (() => {
  const next = new Map(all.flatMap(a => (a.previous ? [[a.previous, a]] : [])))
  for (const first of all) {
    if (first.previous || first.count || first.target <= 1) continue
    const second = next.get(first.id)
    const third = second && next.get(second.id)
    if (second && third) return [first, second, third] as const
  }
  throw new Error("no three-tier series in the table")
})()
const [one, two, three] = tiers
const hidden = all.find(a => a.hidden && !a.previous && !next(a.id))
function next(id: number) {
  return all.some(a => a.previous === id)
}

/** Every bundled achievement unfinished at count 0, then the given ones finished or counted. */
function state(done: number[], counts: Record<number, number> = {}): Achievements {
  const progress = new Map<number, { current: number; total: number }>()
  for (const a of all) {
    if (!done.includes(a.id)) progress.set(a.id, { current: counts[a.id] ?? 0, total: a.target })
  }
  return { done: new Map(done.map(id => [id, 1_000])), progress }
}

const seriesOf = (view: ReturnType<typeof achievementView>, id: number) =>
  view.series.find(s => s.rows.some(r => r.info.id === id))

describe("achievementView", () => {
  it("puts a series' tiers in one card, in order", () => {
    const view = achievementView(state([]))
    expect(seriesOf(view, two.id)?.rows.map(r => r.info.id)).toEqual([one.id, two.id, three.id])
    expect(view.total).toBe(all.length)
    expect(view.done).toBe(0)
  })

  it("shows a series' count once, on the tier being worked on", () => {
    const view = achievementView(state([one.id], { [two.id]: 7 }))
    const rows = seriesOf(view, one.id)?.rows ?? []
    expect(rows.map(r => [r.done, r.current, r.at])).toEqual([
      [true, undefined, 1_000],
      [false, 7, undefined],
      [false, undefined, undefined],
    ])
    const finished = achievementView(state([one.id, two.id, three.id]))
    expect(seriesOf(finished, one.id)?.rows.map(r => r.current)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it("shows a finished series' count, past its target too, on its last tier", () => {
    const finished = state([one.id, two.id, three.id])
    finished.counts = new Map([
      [one.id, three.target * 2],
      [three.id, three.target * 2],
    ])
    const rows = seriesOf(achievementView(finished), one.id)?.rows ?? []
    expect(rows.map(r => r.current)).toEqual([undefined, undefined, three.target * 2])
  })

  it("leaves out tiers the snapshot lists as neither finished nor unfinished", () => {
    const older = state([one.id])
    older.progress?.delete(three.id)
    const view = achievementView(older)
    expect(seriesOf(view, one.id)?.rows.map(r => r.info.id)).toEqual([one.id, two.id])
    expect(view.total).toBe(all.length - 1)
    // Without the list of unfinished ones every tier counts.
    expect(achievementView({ done: new Map(), progress: null }).total).toBe(all.length)
  })

  it("counts ids the bundled table lacks as newer, and the primogems earned", () => {
    const withNew = state([one.id, 9_999_999])
    withNew.progress?.set(9_999_998, { current: 0, total: 1 })
    const view = achievementView(withNew)
    expect(view.newer).toBe(2)
    expect(view.done).toBe(1)
    expect(view.primogems.earned).toBe(one.primogems)
    expect(view.primogems.total).toBe(all.reduce((sum, a) => sum + a.primogems, 0))
  })

  it("does not count achievements the list leaves out as newer", () => {
    const [leftOut] = data.achievementsLeftOut
    if (leftOut === undefined) throw new Error("no achievement left out")
    const withLeftOut = state([])
    withLeftOut.progress?.set(leftOut, { current: 0, total: 1 })
    const view = achievementView(withLeftOut)
    expect(view.newer).toBe(0)
    expect(view.total).toBe(all.length)
  })
})

describe("visibleSeries", () => {
  const view = achievementView(state([one.id], { [two.id]: 7 }))
  const base = {
    goal: null,
    filter: "all" as AchievementFilter,
    version: null as string | null,
    query: "",
    hiddenShown: true,
    sort: "game" as AchievementSort,
  }

  it("keeps only the tiers that pass the filter", () => {
    const todo = visibleSeries(view, { ...base, filter: "todo" })
    expect(todo.find(s => s.rows.some(r => r.info.id === two.id))?.rows.length).toBe(2)
    const done = visibleSeries(view, { ...base, filter: "done" })
    expect(done.map(s => s.rows.map(r => r.info.id))).toEqual([[one.id]])
  })

  it("searches titles and descriptions, an unfinished hidden one's even when hidden ones are not shown", () => {
    expect(visibleSeries(view, { ...base, query: one.title }).length).toBeGreaterThan(0)
    if (!hidden) throw new Error("no hidden one-tier achievement")
    const found = (done: boolean) =>
      visibleSeries(achievementView(state(done ? [hidden.id] : [], {})), {
        ...base,
        hiddenShown: false,
        query: hidden.desc,
      }).some(s => s.rows.some(r => r.info.id === hidden.id))
    expect(found(true)).toBe(true)
    expect(found(false)).toBe(true)
  })

  it("shows unfinished hidden tiers only when asked; finished ones always", () => {
    if (!hidden) throw new Error("no hidden one-tier achievement")
    const has = (done: boolean, hiddenShown: boolean) =>
      visibleSeries(achievementView(state(done ? [hidden.id] : [], {})), {
        ...base,
        hiddenShown,
      }).some(s => s.rows.some(r => r.info.id === hidden.id))
    expect(has(false, true)).toBe(true)
    expect(has(false, false)).toBe(false)
    expect(has(true, false)).toBe(true)
  })

  it("puts the latest finished first by the newest tier shown, the rest in the game's order", () => {
    const [a, c, untimed] = all.filter(item => !item.previous && !next(item.id))
    if (!a || !c || !untimed) throw new Error("no one-tier achievements")
    // A finished one without a time, as upstream leaves those before 2020-09-15, stays behind.
    const times = new Map<number, number | undefined>([
      [a.id, 3_000],
      [c.id, 1_000],
      [one.id, 2_000],
      [two.id, 5_000],
      [untimed.id, undefined],
    ])
    const finished = achievementView({ ...state([...times.keys()]), done: times })
    const firsts = (sort: AchievementSort, filter: AchievementFilter = "all") =>
      visibleSeries(finished, { ...base, filter, sort }).map(s => s.rows[0]?.info.id)
    const latest: (number | undefined)[] = [one.id, a.id, c.id]
    expect(firsts("recent").slice(0, 3)).toEqual(latest)
    expect(firsts("recent").slice(3)).toEqual(firsts("game").filter(id => !latest.includes(id)))
    // Tiers filtered out do not count: unfinished ones only keep the game's order.
    expect(firsts("recent", "todo")).toEqual(firsts("game", "todo"))
  })

  it("lists only the goal picked", () => {
    const goal = one.goal
    const shown = visibleSeries(view, { ...base, goal })
    expect(shown.every(s => s.goal === goal)).toBe(true)
  })
})

describe("listedSeries", () => {
  const view = achievementView(state([one.id], { [two.id]: 7 }))
  const none = {
    goal: null,
    version: null,
    query: "",
    hiddenShown: true,
    sort: "game" as AchievementSort,
  }

  it("lists every goal where the goal picked has nothing in that state", () => {
    const other = all.find(a => a.goal !== one.goal)?.goal
    if (other === undefined) throw new Error("no second goal")
    const done = listedSeries(view, { ...none, goal: other, filter: "done" })
    expect(done.goal).toBeNull()
    expect(done.series.map(s => s.rows.map(r => r.info.id))).toEqual([[one.id]])
    expect(listedSeries(view, { ...none, goal: other, filter: "todo" }).goal).toBe(other)
  })
})

describe("the version filter", () => {
  const base = {
    goal: null as number | null,
    filter: "all" as AchievementFilter,
    version: null as string | null,
    query: "",
    hiddenShown: true,
    sort: "game" as AchievementSort,
  }
  const tier = (id: number, version: string | undefined, goal = 1, rest = {}) => ({
    info: { id, goal, title: `Title ${id}`, desc: "", target: 1, primogems: 5, version, ...rest },
    done: false,
  })
  /** A series whose last tier came later, a hidden one, one without a version and another goal's. */
  const view = {
    ...achievementView(state([])),
    goals: new Map([1, 2].map(goal => [goal, { done: 0, total: 1 }])),
    series: [
      { goal: 1, rows: [{ ...tier(1, "1.0"), done: true }, tier(2, "1.0"), tier(3, "7.10")] },
      { goal: 1, rows: [tier(4, "7.10", 1, { hidden: true })] },
      { goal: 1, rows: [tier(5, undefined)] },
      { goal: 2, rows: [tier(6, "1.0", 2)] },
    ],
  }
  const ids = (options: Partial<typeof base>) =>
    listedSeries(view, { ...base, ...options }).series.map(s => s.rows.map(r => r.info.id))

  it("goes by each tier's own version", () => {
    expect(ids({})).toEqual([[1, 2, 3], [4], [5], [6]])
    expect(ids({ version: "1.0" })).toEqual([[1, 2], [6]])
    expect(ids({ version: "7.10" })).toEqual([[3], [4]])
    expect(ids({ version: "7.1" })).toEqual([])
  })

  it("adds to the other filters", () => {
    expect(ids({ version: "1.0", filter: "todo" })).toEqual([[2], [6]])
    expect(ids({ version: "7.10", hiddenShown: false })).toEqual([[3]])
    // A search finds unfinished hidden ones too.
    expect(ids({ version: "7.10", hiddenShown: false, query: "title 4" })).toEqual([[4]])
    expect(ids({ version: "1.0", query: "title 4" })).toEqual([])
  })

  it("lists only the goals it leaves something in, and every goal where the one picked has none", () => {
    expect(ids({ version: "1.0", goal: 2 })).toEqual([[6]])
    const listed = listedSeries(view, { ...base, version: "7.10", goal: 2 })
    expect(listed.goal).toBeNull()
    expect([...listed.hits]).toEqual([1])
    expect(listed.series.length).toBe(2)
  })

  it("lists each version once, newest first", () => {
    expect(newestFirst(["7.9", "1.0", "7.10", "7.1", "7.9", "6.8"])).toEqual([
      "7.10",
      "7.9",
      "7.1",
      "6.8",
      "1.0",
    ])
  })
})
