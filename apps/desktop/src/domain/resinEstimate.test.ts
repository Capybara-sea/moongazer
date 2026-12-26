// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { type Account, parseAccount } from "@/domain/account"
import { CHINA } from "@/domain/gameTime"
import { type Goal, materialTotals, planCards, type ResinOption, summaryGroup } from "@/domain/plan"
import { CHARACTER_EXP, plannerBag } from "@/domain/planner"
import {
  estimateResin,
  itemDays,
  type ResinTerms,
  resinDays,
  resinStock,
  resinTerms,
  sourceGroup,
} from "@/domain/resinEstimate"
import { parsePlan } from "@/domain/savedPlan"

/** Wednesday 2026-12-16, 12:00 UTC+8: 2 days 8 hours into the game's week. */
const NOW = Date.UTC(2026, 11, 16, 12 - 8)
const TERMS: ResinTerms = { worldLevel: 9, convertWeekly: false, zone: CHINA }

/** Andrius's three drops, and one of Dvalin's. */
const TAIL = "TailOfBoreas"
const RING = "RingOfBoreas"
const LOCKET = "SpiritLocketOfBoreas"
const PLUME = "DvalinsPlume"

function estimate(short: Record<string, number>, terms: Partial<ResinTerms> = {}) {
  const lines = Object.entries(short).map(([key, count]) => ({ key, need: count + 5, have: 5 }))
  return estimateResin(lines, { ...TERMS, ...terms })
}

/** "source: runs x resin" for each row. */
const rowsOf = (result: ReturnType<typeof estimate>) =>
  result.rows.map(row => `${row.source}: ${row.runs} x ${row.resin}`)

describe("the resin estimate", () => {
  it("matches an example worked out by hand", () => {
    const result = estimate({
      PhilosophiesOfFreedom: 20, // 180 of the lowest tier / 10.12 = 17.79
      LightningPrism: 46, // / 3 = 15.33
      [TAIL]: 6, // / 0.8 = 7.5
      [CHARACTER_EXP]: 8_362_650, // / 122500 = 68.27
      // Less 60030 + 122667 + 88800 + 68267 from the others, / 61000 = 92.79
      Mora: 6_000_000,
    })
    expect(rowsOf(result)).toEqual([
      "book: 18 x 360",
      "worldBoss: 16 x 640",
      "weeklyBoss: 8 x 240",
      "exp: 69 x 1380",
      "mora: 93 x 1860",
    ])
    expect(result.resin).toBe(4480)
    // The eighth week begins in 49 days less the 2 1/3 gone of this one; the resin takes 25.
    expect(resinDays(result, NOW)).toEqual({ days: 47, weeks: 8 })
  })

  it("puts each source in the summary group its materials are in", () => {
    const groups = [
      ["PhilosophiesOfFreedom", "book"],
      ["TileOfDecarabiansTower", "weapon"],
      ["LightningPrism", "worldBoss"],
      [TAIL, "weeklyBoss"],
      [CHARACTER_EXP, "exp"],
      ["Mora", "mora"],
    ] as const
    for (const [key, source] of groups) expect(sourceGroup(source)).toBe(summaryGroup(key))
  })

  it("is nothing when nothing is short, and leaves out what costs no resin", () => {
    expect(estimate({}).rows).toEqual([])
    const free = { CrownOfInsight: 3, CallaLily: 9, SlimeConcentrate: 9, AgnidusAgateSliver: 9 }
    expect(estimate({ ...free, "exp:weapon": 1e6, "?book:2": 4, "?weekly:0": 2 }).rows).toEqual([])
  })

  it("counts domain materials in the lowest tier and rounds once a source is added up", () => {
    // 10.12 of the lowest tier a run: 9 + 3 + 1 = 13 over two series.
    expect(
      rowsOf(estimate({ PhilosophiesOfFreedom: 1, GuideToBallad: 1, TeachingsOfBallad: 1 })),
    ).toEqual(["book: 2 x 40"])
    expect(rowsOf(estimate({ TileOfDecarabiansTower: 33 }))).toEqual(["weapon: 2 x 40"])
    expect(rowsOf(estimate({ ScatteredPieceOfDecarabiansDream: 1 }))).toEqual(["weapon: 2 x 40"])
  })

  it("goes by the World Level: 9 when not read, 5 for those below", () => {
    const runs = (worldLevel?: number) => estimate({ LightningPrism: 46 }, { worldLevel }).rows[0]
    expect(runs(undefined)?.runs).toBe(16)
    expect(runs(8)?.runs).toBe(18)
    expect(runs(5)?.runs).toBe(21)
    const books = (worldLevel: number) =>
      estimate({ TeachingsOfFreedom: 78 }, { worldLevel }).rows[0]?.runs
    expect([books(0), books(5), books(6)]).toEqual([10, 10, 8])
  })

  it("takes the most a weekly boss is short of one material without converting", () => {
    const short = { [TAIL]: 4, [RING]: 2, [LOCKET]: 1 }
    expect(rowsOf(estimate(short))).toEqual(["weeklyBoss: 5 x 150"])
    // 7 in all / 2.4.
    expect(rowsOf(estimate(short, { convertWeekly: true }))).toEqual(["weeklyBoss: 3 x 90"])
  })

  it("counts each weekly boss on its own", () => {
    const result = estimate({ [TAIL]: 1, [PLUME]: 1 }, { convertWeekly: true })
    expect(rowsOf(result)).toEqual(["weeklyBoss: 2 x 60"])
    expect(result.weeks).toBe(1)
  })

  it("asks full price past the week's half-price claims", () => {
    const short = { [TAIL]: 1.6, [PLUME]: 0.8 } // Two weeks of one, one of the other.
    const resin = (left: number) =>
      estimate(short, { halfPriced: { left, limit: 3 } }).rows[0]?.resin
    expect(resin(3)).toBe(90)
    expect(resin(1)).toBe(120)
    expect(resin(0)).toBe(150)
    const four = { [TAIL]: 0.8, [PLUME]: 0.8, TuskOfMonocerosCaeli: 0.8, BloodjadeBranch: 0.8 }
    expect(estimate(four).resin).toBe(150)
  })

  it("leaves no Mora runs when the others bring enough", () => {
    // One boss run brings 6000 and 50 for each of its 40 resin.
    expect(rowsOf(estimate({ LightningPrism: 3, Mora: 8000 }))).toEqual(["worldBoss: 1 x 40"])
    expect(rowsOf(estimate({ LightningPrism: 3, Mora: 8001 }))).toEqual([
      "worldBoss: 1 x 40",
      "mora: 1 x 20",
    ])
    expect(rowsOf(estimate({ Mora: 61_000 }))).toEqual(["mora: 1 x 20"])
  })

  it("leaves out what is switched off, with the Mora it brings", () => {
    const short = { LightningPrism: 3, [CHARACTER_EXP]: 122_500, Mora: 61_000 }
    // The boss run brings 8000 and the EXP run 1000 of the Mora.
    expect(rowsOf(estimate(short))).toEqual(["worldBoss: 1 x 40", "exp: 1 x 20", "mora: 1 x 20"])
    const without = (...skips: ResinOption[]) =>
      rowsOf(estimate({ ...short, Mora: 62_000 }, { skips }))
    expect(without()).toEqual(["worldBoss: 1 x 40", "exp: 1 x 20", "mora: 1 x 20"])
    expect(without("exp")).toEqual(["worldBoss: 1 x 40", "mora: 1 x 20"])
    expect(without("worldBoss", "exp")).toEqual(["mora: 2 x 40"])
    expect(without("mora")).toEqual(["worldBoss: 1 x 40", "exp: 1 x 20"])
    expect(without("mora", "exp", "worldBoss")).toEqual([])
    // A Domain's: 10 books' runs would bring 33750 of the Mora.
    const domains = { TeachingsOfFreedom: 101.2, TileOfDecarabiansTower: 33, Mora: 61_000 }
    expect(rowsOf(estimate(domains))).toEqual(["book: 10 x 200", "weapon: 2 x 40", "mora: 1 x 20"])
    expect(rowsOf(estimate(domains, { skips: ["domain"] }))).toEqual(["mora: 1 x 20"])
  })

  it("keeps the switches with the plan, all on when nothing is saved", () => {
    expect(parsePlan({ resinSkips: ["worldBoss", "mora", "book", "mora"] }).resinSkips).toEqual([
      ...["mora", "worldBoss"],
    ])
    expect(parsePlan({}).resinSkips).toBeUndefined()
  })

  it("counts days from what there is now, or the weeks a boss takes when more", () => {
    const boss = estimate({ LightningPrism: 30 }) // 10 runs, 400 resin.
    expect(resinDays(boss, NOW)).toEqual({ days: 3 })
    expect(resinDays(boss, NOW, 220)).toEqual({ days: 1 })
    expect(resinDays(boss, NOW, 500)).toEqual({ days: 0 })
    // Twice: next Monday 04:00 is 4 days 16 hours on.
    expect(resinDays(estimate({ [TAIL]: 1.6 }), NOW, 500)).toEqual({ days: 5, weeks: 2 })
    expect(itemDays(12)).toBe(4)
  })
})

describe("an account's estimates", () => {
  const account: Account = {
    characters: [],
    weapons: [],
    artifacts: [],
    materials: new Map([["CondensedResin", 2]]),
    characterInfo: new Map(),
    player: { wl: 7 },
    tasks: {
      resin: { value: 100, nextAt: NOW - 8 * 60_000 },
      weeklyBosses: { left: 1, limit: 3 },
    },
  }

  it("goes by the snapshot, moved on to now", () => {
    expect(resinStock(account, NOW)).toBe(102 + 120)
    const terms = resinTerms(account, { convert: ["weekly"] }, NOW - 1000, NOW)
    expect(terms).toMatchObject({ worldLevel: 7, convertWeekly: true, halfPriced: { left: 1 } })
    // A snapshot of last week's: the discounts are back.
    const before = resinTerms(account, {}, NOW - 7 * 86_400_000, NOW)
    expect(before).toMatchObject({ convertWeekly: false, halfPriced: { left: 3 } })
    const bare = { ...account, player: undefined, tasks: undefined, materials: new Map() }
    expect(resinStock(bare, NOW)).toBe(0)
    expect(resinTerms(bare, {}, NOW, NOW).worldLevel).toBeUndefined()
  })

  it("has no half-price claims left after four in the week", () => {
    const four = parseAccount({
      ...{ format: "GOOD", version: 3, leyline: 1 },
      gi_tasks: { weeklyBosses: { left: 1, used: 3, limit: 4 } },
    })
    const now = resinTerms(four, {}, NOW - 1000, NOW)
    expect(now.halfPriced).toMatchObject({ left: 0, limit: 3 })
    expect(estimate({ [TAIL]: 0.8 }, now).resin).toBe(60)
    const nextWeek = resinTerms(four, {}, NOW, NOW + 7 * 86_400_000)
    expect(nextWeek.halfPriced).toMatchObject({ left: 3, limit: 3 })
  })

  it("leaves goals switched off out of the total", () => {
    const goal = (id: string, off?: boolean): Goal => ({
      ...{ id, off, kind: "character", key: "KamisatoAyaka" },
      to: { stage: { level: 90, phase: 6 }, talents: { auto: 1, skill: 9, burst: 9 } },
    })
    const total = (goals: Goal[]) => {
      const cards = planCards({ goals, focus: "important" }, account, plannerBag(new Map()))
      return estimateResin(materialTotals(cards).values(), TERMS).resin
    }
    expect(total([goal("a"), goal("b", true)])).toBe(total([goal("a")]))
    expect(total([goal("a"), goal("b")])).toBeGreaterThan(total([goal("a")]))
    expect(total([goal("a", true)])).toBe(0)
  })
})
