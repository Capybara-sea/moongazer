// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Account } from "@/domain/account"
import { wishes } from "@/domain/gameData"
import { CHINA, gameDay, gameDayStart } from "@/domain/gameTime"
import {
  type CharacterGoal,
  type Goal,
  type MaterialTotal,
  planCards,
  type WeaponGoal,
} from "@/domain/plan"
import { domainDay, plannerBag, tomorrowDay } from "@/domain/planner"
import { farmToday, upgradeRows } from "@/domain/today"

function account(characters: Account["characters"]): Account {
  return {
    characters,
    weapons: [],
    artifacts: [],
    materials: new Map(),
    characterInfo: new Map(),
  }
}

describe("farming today", () => {
  const total = (key: string, need: number, have: number): MaterialTotal => ({
    key,
    need,
    have,
    made: 0,
    converted: 0,
    spentElsewhere: 0,
    goals: [],
  })
  const totals = new Map(
    [
      total("MistVeiledPrimoElixir", 9, 0),
      total("PhilosophiesOfElegance", 10, 4),
      total("TeachingsOfElegance", 9, 9),
      total("GuideToElegance", 21, 0),
      total("TeachingsOfFreedom", 9, 0),
      total("ShivadaJadeGemstone", 6, 0),
      total("?book:2", 10, 0),
    ].map(t => [t.key, t]),
  )
  const keys = (list: MaterialTotal[]) => list.map(t => t.key)

  it("lists the domain materials still short that drop that day, books first, low tiers first", () => {
    expect(keys(farmToday(totals, { weekday: 1 }))).toEqual([
      "GuideToElegance",
      "PhilosophiesOfElegance",
      "MistVeiledPrimoElixir",
    ])
    expect(keys(farmToday(totals, { weekday: 0 }))).toEqual(["TeachingsOfFreedom"])
    expect(keys(farmToday(totals, { weekday: 6 }))).toEqual([
      "TeachingsOfFreedom",
      "GuideToElegance",
      "PhilosophiesOfElegance",
      "MistVeiledPrimoElixir",
    ])
  })

  it("lists every domain's in the first week of a wish phase, as on Sunday", () => {
    const allOpen = Date.UTC(2026, 0, 1)
    expect(keys(farmToday(totals, { weekday: 0, allOpen }))).toEqual(
      keys(farmToday(totals, { weekday: 6 })),
    )
  })
})

describe("domainDay", () => {
  // The banner table grows with each game version, so the phase is picked from it.
  const opened = wishes.banners.filter(b => b.type === 301).at(-1)?.from
  if (opened === undefined) throw new Error("the table lacks wishes")
  const until = gameDayStart(gameDay(opened, CHINA) + 7, CHINA)

  it("opens every domain from a wish phase's opening to the reset seven game days on", () => {
    expect(domainDay(opened, CHINA).allOpen).toBe(until)
    expect(domainDay(until - 1, CHINA).allOpen).toBe(until)
    expect(domainDay(until, CHINA).allOpen).toBeUndefined()
    expect(domainDay(opened - 1, CHINA).allOpen).not.toBe(until)
  })

  it("counts tomorrow as open when a phase opens after tomorrow's reset", () => {
    // A version's first phase opens at 06:00, after the 04:00 reset.
    const update = wishes.banners.filter(b => b.type === 301 && b.phase === 1).at(-1)?.from
    if (update === undefined) throw new Error("the table lacks first phases")
    const eve = gameDayStart(gameDay(update, CHINA) - 1, CHINA) + 8 * 3_600_000
    expect(tomorrowDay(eve, CHINA).allOpen).toBe(gameDayStart(gameDay(update, CHINA) + 7, CHINA))
    // On the window's last day, tomorrow is a plain weekday again.
    expect(tomorrowDay(until - 3_600_000, CHINA).allOpen).toBeUndefined()
  })
})

describe("upgrade rows", () => {
  const ayaka = (level: number, ascension: number) => ({
    key: "KamisatoAyaka",
    level,
    ascension,
    constellation: 0,
    talent: { auto: 1, skill: 6, burst: 6 },
  })
  const goal = (skill = 0): CharacterGoal => ({
    id: "a",
    kind: "character",
    key: "KamisatoAyaka",
    to: { stage: { level: 90, phase: 6 }, talents: { auto: 0, skill, burst: 0 } },
    order: ["skill", "burst", "auto"],
  })
  const rows = (goals: Goal[], at: Account, bag: Map<string, number>) =>
    upgradeRows(planCards({ goals, focus: "important" }, at, plannerBag(bag)))

  it("name an ascension and what must be combined for it", () => {
    const bag = new Map([
      ["ShivadaJadeGemstone", 3],
      ["ShivadaJadeChunk", 9],
      ["FamedHandguard", 24],
      ["PerpetualHeart", 20],
      ["SakuraBloom", 60],
      ["Mora", 10_000_000],
    ])
    const [row] = rows([goal()], account([ayaka(80, 5)]), bag)
    expect(row?.card.goal.id).toBe("a")
    expect(row?.targets).toEqual([
      { kind: "ascend", from: { level: 80, phase: 5 }, to: { level: 80, phase: 6 } },
    ])
    expect(row?.recipes).toEqual([
      { kind: "combine", inputs: [["ShivadaJadeChunk", 9]], output: ["ShivadaJadeGemstone", 3] },
    ])
  })

  it("name levelling to the cap, nothing to combine", () => {
    const bag = new Map([
      ["HerosWit", 400],
      ["Mora", 10_000_000],
    ])
    const [row] = rows([goal()], account([ayaka(80, 6)]), bag)
    expect(row?.targets).toEqual([
      { kind: "level", from: { level: 80, phase: 6 }, to: { level: 90, phase: 6 } },
    ])
    expect(row?.recipes).toEqual([])
  })

  it("name a talent as far as it goes, combined only past what the bag holds for it", () => {
    const bag = new Map([
      ["PhilosophiesOfElegance", 1],
      ["GuideToElegance", 9],
      ["BloodjadeBranch", 2],
      ["FamedHandguard", 10],
      ["Mora", 10_000_000],
    ])
    const [row] = rows([goal(8)], account([ayaka(90, 6)]), bag)
    expect(row?.targets).toEqual([{ kind: "talent", talent: "skill", from: 6, to: 7 }])
    expect(row?.recipes).toEqual([
      { kind: "combine", inputs: [["GuideToElegance", 9]], output: ["PhilosophiesOfElegance", 3] },
    ])
    const [direct] = rows(
      [goal(8)],
      account([ayaka(90, 6)]),
      new Map([...bag, ["PhilosophiesOfElegance", 4]]),
    )
    expect(direct?.recipes).toEqual([])
  })

  it("name the level and then the talents, combined for all of them", () => {
    const bag = new Map([
      ["HerosWit", 400],
      ["PhilosophiesOfElegance", 1],
      ["GuideToElegance", 9],
      ["BloodjadeBranch", 2],
      ["FamedHandguard", 10],
      ["Mora", 10_000_000],
    ])
    const [row] = rows([goal(8)], account([ayaka(80, 6)]), bag)
    expect(row?.targets).toEqual([
      { kind: "level", from: { level: 80, phase: 6 }, to: { level: 90, phase: 6 } },
      { kind: "talent", talent: "skill", from: 6, to: 7 },
    ])
    expect(row?.recipes).toEqual([
      { kind: "combine", inputs: [["GuideToElegance", 9]], output: ["PhilosophiesOfElegance", 3] },
    ])
  })

  it("name what must be converted for a step, past what combining makes", () => {
    const bag = new Map([
      ["ShivadaJadeGemstone", 2],
      ["ShivadaJadeChunk", 3],
      ["AgnidusAgateGemstone", 5],
      ["FamedHandguard", 24],
      ["PerpetualHeart", 20],
      ["SakuraBloom", 60],
      ["Mora", 10_000_000],
      ["DustOfAzoth", 100],
    ])
    const plan = { goals: [goal()], focus: "important" as const, convert: ["gem" as const] }
    const [row] = upgradeRows(planCards(plan, account([ayaka(80, 5)]), plannerBag(bag)))
    expect(row?.targets).toMatchObject([{ kind: "ascend", to: { level: 80, phase: 6 } }])
    const [combined, converted] = row?.recipes ?? []
    expect(combined).toEqual({
      kind: "combine",
      inputs: [["ShivadaJadeChunk", 3]],
      output: ["ShivadaJadeGemstone", 1],
    })
    expect(converted).toMatchObject({
      kind: "convert",
      inputs: [
        ["AgnidusAgateGemstone", 3],
        ["DustOfAzoth", expect.any(Number)],
      ],
      output: ["ShivadaJadeGemstone", 3],
    })
  })

  it("take each goal's first step in card order, five at most, none off or done", () => {
    const sword = (id: string, over: Partial<WeaponGoal> = {}): WeaponGoal => ({
      id,
      kind: "weapon",
      key: "FavoniusSword",
      to: { level: 20, phase: 0 },
      ...over,
    })
    const goals = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(id =>
      sword(id, id === "2" ? { off: true } : id === "4" ? { to: { level: 1, phase: 0 } } : {}),
    )
    const bag = new Map([
      ["MysticEnhancementOre", 100],
      ["Mora", 10_000_000],
    ])
    const list = rows(goals, account([]), bag)
    expect(list.map(row => row.card.goal.id)).toEqual(["1", "3", "5", "6", "7"])
    expect(list[0]?.targets).toEqual([
      { kind: "level", from: { level: 1, phase: 0 }, to: { level: 20, phase: 0 } },
    ])
  })
})
