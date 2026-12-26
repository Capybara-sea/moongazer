// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Account } from "@/domain/account"
import type { Character, Weapon } from "@/domain/good"
import { materialData } from "@/domain/names"
import {
  type CharacterGoal,
  type CustomGoal,
  type CustomWeaponGoal,
  EMPTY_PLAN,
  type Goal,
  MORA_EXP_GROUP,
  orderGroups,
  type Plan,
  planCards,
  type WeaponGoal,
} from "@/domain/plan"
import {
  moveGoal,
  moveGoals,
  moveShownGoal,
  moveSummaryGroup,
  removeDone,
  removeGoals,
  replaceCustom,
  replaceCustomWeapon,
  setGoalsOff,
} from "@/domain/planEdits"
import { START, type Stage, weaponNeed } from "@/domain/planner"
import { parsePlan } from "@/domain/savedPlan"

const TOP: Stage = { level: 90, phase: 6 }

function account(characters: Character[] = [], weapons: Weapon[] = []): Account {
  return { characters, weapons, artifacts: [], materials: new Map(), characterInfo: new Map() }
}

const sword = (id: string, over: Partial<WeaponGoal> = {}): WeaponGoal => ({
  id,
  kind: "weapon",
  key: "MistsplitterReforged",
  to: TOP,
  ...over,
})
const character = (id: string, key: string, level: number, phase: number): CharacterGoal => ({
  id,
  kind: "character",
  key,
  to: { stage: { level, phase }, talents: { auto: 0, skill: 0, burst: 0 } },
})
const plan = (goals: Goal[]): Plan => ({ ...EMPTY_PLAN, goals })

describe("several goals", () => {
  const before = plan(["a", "b", "c", "d", "e"].map(id => sword(id)))
  const ids = (after: Plan) => after.goals.map(goal => goal.id).join("")

  it("move first or last in the order they had", () => {
    expect(ids(moveGoals(before, new Set(["d", "b"]), "first"))).toBe("bdace")
    expect(ids(moveGoals(before, new Set(["d", "b"]), "last"))).toBe("acebd")
    expect(ids(moveGoals(before, new Set(), "first"))).toBe("abcde")
  })

  it("switch off and back on together, the others as they are", () => {
    const off = setGoalsOff(before, new Set(["a", "c"]), true)
    expect(off.goals.map(goal => goal.off === true)).toEqual([true, false, true, false, false])
    const on = setGoalsOff(off, new Set(["a", "b"]), false)
    expect(on.goals.map(goal => goal.off === true)).toEqual([false, false, true, false, false])
  })

  it("are deleted together", () => {
    expect(ids(removeGoals(before, new Set(["a", "d", "x"])))).toBe("bce")
  })
})

describe("the completed goals", () => {
  const before = plan([
    sword("a"),
    character("b", "HuTao", 80, 6),
    character("c", "RaidenShogun", 80, 6),
    character("d", "Furina", 90, 6),
  ])
  const raised = (key: string): Character => ({
    key,
    level: 80,
    ascension: 6,
    constellation: 0,
    talent: { auto: 1, skill: 1, burst: 1 },
  })
  const cards = planCards(
    before,
    account(["HuTao", "RaidenShogun", "Furina"].map(raised)),
    new Map(),
  )
  const ids = (after: Plan) => after.goals.map(goal => goal.id).join("")

  it("are deleted alone", () => {
    expect(ids(removeDone(before, cards, new Set(["a", "b", "c", "d"])))).toBe("ad")
    expect(ids(removeDone(before, cards, new Set(["a", "c"])))).toBe("abd")
  })
})

describe("goals switched off", () => {
  // Just what one sword takes from 1 to 90.
  const bag = weaponNeed("MistsplitterReforged", 5, START.stage, TOP)
  const cards = (goals: Goal[]) => planCards({ goals, focus: "ready" }, account(), bag)

  it("take nothing, so the cards after them share the bag as if they were not there", () => {
    const [first, second] = cards([sword("a", { off: true }), sword("b")])
    const [alone] = cards([sword("b")])
    expect(first).toMatchObject({ off: true, lines: [], done: false, steps: [] })
    expect(second?.off).toBe(false)
    expect(second?.lines).toEqual(alone?.lines)
    expect(second?.lines.every(l => l.have === l.need)).toBe(true)
    expect(second?.steps).toEqual([{ kind: "level", to: TOP }])
    const [, behind] = cards([sword("a"), sword("b")])
    expect(behind?.lines.every(l => l.have === 0)).toBe(true)
  })

  it("still say what they would cost, but are never done and raise nothing", () => {
    const at90: Weapon = {
      key: "MistsplitterReforged",
      level: 90,
      ascension: 6,
      refinement: 1,
      location: "",
      lock: false,
      guid: "1",
    }
    const owned = account([], [at90])
    const reached = sword("a", { guid: "1" })
    expect(planCards({ goals: [reached], focus: "ready" }, owned, bag)[0]?.done).toBe(true)
    const [off] = planCards({ goals: [{ ...reached, off: true }], focus: "ready" }, owned, bag)
    expect(off).toMatchObject({ done: false, steps: [] })
    const [ready] = cards([sword("a", { off: true })])
    expect(ready?.need.get("GoldenBranchOfADistantSea")).toBe(6)
    expect(ready?.steps).toEqual([])
  })

  it("do not raise the level the Traveler's elements share for the cards after them", () => {
    const traveler: Character = {
      key: "TravelerAnemo",
      level: 70,
      ascension: 5,
      constellation: 0,
      talent: { auto: 1, skill: 1, burst: 1 },
    }
    const goals = [
      { ...character("a", "TravelerAnemo", 90, 6), off: true },
      character("g", "TravelerGeo", 90, 6),
    ]
    const [, geo] = planCards({ goals, focus: "ready" }, account([traveler]), new Map())
    expect(geo?.need.get("BrilliantDiamondGemstone")).toBe(6)
  })
})

describe("moving goals", () => {
  const goals = [sword("a"), sword("b"), sword("c")]
  const ids = (moved: Plan) => moved.goals.map(g => g.id).join("")

  it("drops a goal where it is dragged to", () => {
    expect(ids(moveGoal(plan(goals), 0, 2))).toBe("bca")
    expect(ids(moveGoal(plan(goals), 2, 0))).toBe("cab")
    expect(ids(moveGoal(plan(goals), 1, 2))).toBe("acb")
    expect(ids(moveGoal(plan(goals), 1, 0))).toBe("bac")
  })

  it("leaves the plan as it was in place or out of range", () => {
    const before = plan(goals)
    for (const [from, to] of [
      [1, 1],
      [-1, 0],
      [3, 0],
      [0, -1],
      [0, 3],
    ] as const) {
      expect(moveGoal(before, from, to)).toBe(before)
    }
    expect(ids(before)).toBe("abc")
  })

  it("among those shown goes right by the one there, the ones not shown staying in order", () => {
    // x and y, between the others, are not shown.
    const before = plan(["a", "x", "b", "y", "c", "d"].map(id => sword(id)))
    const move = (from: number, to: number) =>
      ids(moveShownGoal(before, ["a", "b", "c", "d"], from, to))
    expect(move(0, 1)).toBe("xbaycd")
    expect(move(0, 3)).toBe("xbycda")
    expect(move(3, 0)).toBe("daxbyc")
    expect(move(2, 1)).toBe("axcbyd")
    expect(moveShownGoal(before, ["a", "b", "c", "d"], 0, 4)).toBe(before)
    expect(moveShownGoal(before, ["a", "b", "c", "d"], 0, -1)).toBe(before)
  })
})

describe("switching goals off", () => {
  it("marks only that goal, and leaves nothing behind when it is back on", () => {
    const before = plan([sword("a"), sword("b")])
    const off = setGoalsOff(before, new Set(["b"]), true)
    expect(off.goals.map(g => g.off)).toEqual([undefined, true])
    expect(before.goals[1]?.off).toBeUndefined()
    const on = setGoalsOff(off, new Set(["b"]), false)
    expect(JSON.parse(JSON.stringify(on))).toEqual(JSON.parse(JSON.stringify(before)))
    expect(setGoalsOff(before, new Set(["x"]), true).goals).toEqual(before.goals)
  })
})

describe("saved goals", () => {
  const custom: CustomGoal = {
    id: "c",
    kind: "custom",
    name: "Newcomer",
    rarity: 5,
    slots: {},
    to: { stage: TOP, talents: { auto: 0, skill: 9, burst: 9 } },
  }
  const customWeapon: CustomWeaponGoal = {
    id: "w",
    kind: "customWeapon",
    name: "Newblade",
    rarity: 4,
    slots: {},
    to: TOP,
  }
  const every: Goal[] = [character("a", "KamisatoAyaka", 90, 6), sword("s"), custom, customWeapon]

  it("keep being off for every kind, and only when saved as true", () => {
    const saved = every.flatMap(g => [
      { ...g, off: true },
      { ...g, id: `${g.id}2`, off: "true" },
    ])
    expect(parsePlan({ goals: saved }).goals.map(g => g.off)).toEqual([
      true,
      undefined,
      true,
      undefined,
      true,
      undefined,
      true,
      undefined,
    ])
  })

  it("from before goals could be off or boosted read back and save as they were", () => {
    const old = JSON.parse(JSON.stringify({ goals: every, focus: "ready", defaults: {} }))
    const read = parsePlan(old)
    expect(read.goals.every(g => g.off === undefined)).toBe(true)
    expect(JSON.parse(JSON.stringify(read.goals))).toEqual(old.goals)
  })

  it("keep being off and boosted when a custom one turns into the released one", () => {
    const off = plan([{ ...custom, off: true }])
    expect(replaceCustom(off, "c", "KamisatoAyaka").goals[0]).toMatchObject({
      kind: "character",
      off: true,
    })
    const boosted = plan([{ ...customWeapon, type: "sword", off: true, expBoost: true }])
    const [turned] = replaceCustomWeapon(boosted, "w", { key: "TheAlleyFlash" }, account()).goals
    expect(turned).toMatchObject({ kind: "weapon", off: true, expBoost: true })
    expect(turned && "type" in turned).toBe(false)
  })
})

describe("moving summary groups", () => {
  it("saves the groups shown in their new order", () => {
    expect(moveSummaryGroup(EMPTY_PLAN, ["a", "b", "c"], 2, 0).summaryOrder).toEqual([
      "c",
      "a",
      "b",
    ])
    expect(moveSummaryGroup(EMPTY_PLAN, ["a", "b", "c"], 0, 1).summaryOrder).toEqual([
      "b",
      "a",
      "c",
    ])
  })

  it("keeps groups moved before and not shown now where they were among them", () => {
    const before: Plan = { ...EMPTY_PLAN, summaryOrder: ["x", "a", "b"] }
    const moved = moveSummaryGroup(before, ["a", "b", "c"], 2, 0)
    expect(moved.summaryOrder).toEqual(["x", "c", "a", "b"])
    expect(orderGroups(["a", "b", "c", "x"], moved.summaryOrder)).toEqual(["x", "c", "a", "b"])
  })

  it("keeps a group not shown now after the one it came after", () => {
    const before: Plan = { ...EMPTY_PLAN, summaryOrder: ["a", "b", "x"] }
    const moved = moveSummaryGroup(before, ["a", "b", "c"], 2, 0)
    expect(moved.summaryOrder).toEqual(["c", "a", "b", "x"])
    expect(orderGroups(["a", "b", "c", "x"], moved.summaryOrder)).toEqual(["c", "a", "b", "x"])
    const apart: Plan = { ...EMPTY_PLAN, summaryOrder: ["a", "x", "y", "b"] }
    expect(moveSummaryGroup(apart, ["a", "b"], 0, 1).summaryOrder).toEqual(["b", "a", "x", "y"])
  })

  it("leaves the plan as it was in place or out of range", () => {
    const before: Plan = { ...EMPTY_PLAN, summaryOrder: ["b", "a"] }
    for (const [from, to] of [
      [1, 1],
      [-1, 0],
      [2, 0],
      [0, -1],
      [0, 2],
    ] as const) {
      expect(moveSummaryGroup(before, ["a", "b"], from, to)).toBe(before)
    }
  })

  it("read back once each, groups the data does not have left out", () => {
    const type = materialData("PhilosophiesOfElegance").type ?? ""
    const SPECIALTY = "specialty"
    const saved = [type, MORA_EXP_GROUP, 3, "nonsense", type, "unknown", SPECIALTY]
    expect(parsePlan({ goals: [], summaryOrder: saved }).summaryOrder).toEqual([
      type,
      MORA_EXP_GROUP,
      SPECIALTY,
    ])
    expect(parsePlan({ goals: [] }).summaryOrder).toBeUndefined()
    expect(parsePlan({ goals: [], summaryOrder: MORA_EXP_GROUP }).summaryOrder).toBeUndefined()
    expect(parsePlan({ goals: [], summaryOrder: ["nonsense"] }).summaryOrder).toBeUndefined()
  })

  it("read back the specialties as one group, not by region", () => {
    const region = materialData("Cecilia").type ?? ""
    expect(parsePlan({ goals: [], summaryOrder: [region, "specialty"] }).summaryOrder).toEqual([
      "specialty",
    ])
  })
})
