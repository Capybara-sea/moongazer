// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Account } from "@/domain/account"
import type { Weapon } from "@/domain/good"
import { EMPTY_PLAN, findWeapon, type Goal, type Plan, type WeaponGoal } from "@/domain/plan"
import { DEFAULTS } from "@/domain/planDefaults"
import {
  importPlan,
  matchGoals,
  type PlanFile,
  planFileText,
  readPlanText,
} from "@/domain/planFile"

const TOP = { level: 90, phase: 6 }
const LOW = { level: 20, phase: 0 }
const KEEP = { overwrite: false, settings: false }
const HOMA = "StaffOfHoma"
const AT = new Date(Date.UTC(2026, 0, 2))

const weapon = (level: number, location = "", guid?: string): Weapon => ({
  key: HOMA,
  level,
  ascension: 0,
  refinement: 1,
  location,
  lock: false,
  guid,
})
const account = (weapons: Weapon[] = []): Account => ({
  characters: [],
  weapons,
  artifacts: [],
  materials: new Map([["Mora", 987654321]]),
  characterInfo: new Map(),
})
const character = (id: string, key: string, to = TOP): Goal => ({
  id,
  kind: "character",
  key,
  to: { stage: to, talents: { auto: 1, skill: 10, burst: 10 } },
})
const homa = (id: string, over: Partial<WeaponGoal> = {}): WeaponGoal => ({
  id,
  kind: "weapon",
  key: HOMA,
  to: TOP,
  ...over,
})
const plan = (goals: Goal[]): Plan => ({ ...EMPTY_PLAN, goals })

/** One of every kind, with everything a goal can have. */
const FULL: Plan = {
  focus: "ready",
  defaults: { ...DEFAULTS, weapon: { level: 80, phase: 5 } },
  summaryOrder: ["moraExp"],
  convert: ["gem"],
  resinSkips: ["exp"],
  goals: [
    { ...character("a", "HuTao"), off: true, order: ["burst", "skill", "auto"] } as Goal,
    homa("b", { guid: "777000777", wielder: "HuTao", copy: 0, expBoost: true }),
    {
      id: "c",
      kind: "custom",
      name: "Someone",
      rarity: 4,
      slots: {},
      to: { stage: TOP, talents: { auto: 0, skill: 9, burst: 9 } },
    },
    {
      id: "d",
      kind: "customWeapon",
      name: "Something",
      rarity: 5,
      type: "bow",
      slots: {},
      to: LOW,
      expBoost: true,
    },
  ],
}

function read(text: string): PlanFile {
  const file = readPlanText(text)
  if (typeof file === "string") throw new Error(file)
  return file
}
const bare = (goals: readonly Goal[]) => goals.map(goal => ({ ...goal, id: "" }))
const fileOf = (goals: Goal[], from = account()) =>
  read(planFileText(plan(goals), from, "0.0.0", AT))

describe("a plan file", () => {
  const own = account([weapon(50, "HuTao", "777000777")])
  const text = planFileText(FULL, own, "1.2.3", AT)

  it("has nothing of the account but who wields each weapon", () => {
    const file = JSON.parse(text)
    expect(Object.keys(file).sort()).toEqual(
      ["app", "exportedAt", "format", "goals", "settings", "version"].sort(),
    )
    expect(file).toMatchObject({
      format: "moongazer-plan",
      version: 1,
      app: "1.2.3",
      exportedAt: "2026-01-02T00:00:00.000Z",
    })
    expect(Object.keys(file.settings).sort()).toEqual([
      ...["convert", "defaults", "focus", "resinSkips"],
    ])
    const allowed = ["expBoost", "key", "kind", "name", "off", "order", "rarity", "slots", "to"]
    const keys = new Set<string>(file.goals.flatMap((goal: object) => Object.keys(goal)))
    expect([...keys].sort()).toEqual([...allowed, "type", "wielder"].sort())
    expect(text).not.toContain("777000777")
    expect(text).not.toContain("987654321")
  })

  it("names the wielder a weapon has now", () => {
    const moved = account([weapon(50, "Yelan", "777000777")])
    expect(JSON.parse(planFileText(FULL, moved, "", AT)).goals[1].wielder).toBe("Yelan")
  })

  it("reads back as the same goals and settings", () => {
    const result = importPlan(EMPTY_PLAN, own, read(text), { overwrite: false, settings: true })
    expect(bare(result.goals)).toEqual(bare(FULL.goals))
    expect(result).toMatchObject({ focus: "ready", defaults: FULL.defaults, convert: ["gem"] })
    expect(result.resinSkips).toEqual(["exp"])
    expect(result.summaryOrder).toBeUndefined()
    const ids = result.goals.map(goal => goal.id)
    expect(new Set([...ids, ...FULL.goals.map(g => g.id)]).size).toBe(8)
  })

  it("changes nothing in the plan it came from", () => {
    const overwritten = importPlan(FULL, own, read(text), { overwrite: true, settings: true })
    expect(overwritten).toEqual(FULL)
    expect(importPlan(FULL, own, read(text), KEEP)).toEqual(FULL)
  })

  it("that is damaged, of something else or newer says which", () => {
    const change = (over: object) => JSON.stringify({ ...JSON.parse(text), ...over })
    expect(readPlanText(text.slice(0, 200))).toBe("damaged")
    expect(readPlanText("")).toBe("damaged")
    expect(readPlanText("[]")).toBe("notPlan")
    expect(readPlanText("null")).toBe("notPlan")
    expect(readPlanText(change({ format: "GOOD" }))).toBe("notPlan")
    expect(readPlanText(change({ version: 2 }))).toBe("newer")
    expect(readPlanText(change({ version: "1" }))).toBe("damaged")
    expect(readPlanText(change({ goals: {} }))).toBe("damaged")
  })

  it("skips goals it does not know, and a character's second", () => {
    const file = read(
      JSON.stringify({
        format: "moongazer-plan",
        version: 1,
        goals: [
          character("a", "HuTao"),
          character("b", "NoSuchCharacter"),
          { kind: "artifact", key: "HuTao" },
          null,
          { ...homa("c"), to: { level: 900, phase: 6 } },
          character("d", "HuTao", LOW),
          homa("e"),
        ],
      }),
    )
    expect(bare(file.goals)).toEqual(bare([character("", "HuTao"), homa("")]))
    expect(file.skipped).toBe(5)
    expect(file.settings).toBeUndefined()
  })
})

describe("importing goals", () => {
  it("keeps the ones planned and adds the rest after them, in the file's order", () => {
    const before = plan([character("a", "Yelan", LOW), character("b", "HuTao", LOW)])
    const file = fileOf([character("", "Ganyu"), character("", "HuTao"), character("", "Venti")])
    const after = importPlan(before, account(), file, KEEP)
    expect(after.goals.slice(0, 2)).toEqual(before.goals)
    expect(after.goals.slice(2).map(g => g.kind === "character" && g.key)).toEqual([
      "Ganyu",
      "Venti",
    ])
    expect(after.focus).toBe(before.focus)
  })

  it("gives the ones planned the file's targets when asked, in their places", () => {
    const own = account([weapon(50, "HuTao", "g1")])
    const pick = { guid: "g1", wielder: "HuTao", copy: 0 }
    const before = plan([homa("w", { ...pick, to: LOW }), character("b", "HuTao", LOW)])
    const file = fileOf([character("", "HuTao"), homa("", { wielder: "HuTao", expBoost: true })])
    const after = importPlan(before, own, file, { overwrite: true, settings: false })
    expect(after.goals).toEqual([homa("w", { ...pick, expBoost: true }), character("b", "HuTao")])
  })
})

describe("a file's weapon", () => {
  /** The level of the copy each goal is for, "unowned" or "planned". */
  const matched = (before: Goal[], weapons: Weapon[], goals: Goal[]) => {
    const own = account(weapons)
    return matchGoals(plan(before), own, fileOf(goals).goals).map(({ goal, planned }) => {
      if (planned !== undefined) return planned
      if (goal.kind !== "weapon") throw new Error("not a weapon")
      return findWeapon(own, goal)?.level ?? (goal.wielder === undefined ? "unowned" : "missing")
    })
  }

  it("is the account's with the same wielder, whatever the levels", () => {
    const own = [weapon(90), weapon(40, "HuTao"), weapon(80, "Yelan")]
    expect(matched([], own, [homa("", { wielder: "HuTao" })])).toEqual([40])
  })

  it("else the highest-level copy not planned, each taken once", () => {
    const own = [weapon(20), weapon(70, "Yelan"), weapon(50), weapon(90, "Ganyu", undefined)]
    const before = [homa("p", { wielder: "Ganyu", copy: 0 })]
    const file = [1, 2, 3, 4].map(() => homa("", { wielder: "HuTao" }))
    expect(matched(before, own, file)).toEqual([70, 50, 20, "unowned"])
  })

  it("does not take a copy that a later goal has the wielder of", () => {
    const own = [weapon(90, "HuTao"), weapon(20)]
    const file = [homa("", { wielder: "Yelan" }), homa("", { wielder: "HuTao" })]
    expect(matched([], own, file)).toEqual([20, 90])
  })

  it("is the planned one with the same wielder, or with none, or not owned", () => {
    const own = [weapon(90, "HuTao"), weapon(50)]
    const before = [
      homa("held", { wielder: "HuTao", copy: 0 }),
      homa("bare", { wielder: "", copy: 0 }),
      homa("wished"),
    ]
    const file = [homa("", { wielder: "" }), homa(""), homa("", { wielder: "HuTao" })]
    expect(matched(before, own, file)).toEqual(["bare", "wished", "held"])
  })

  it("does not take the copy a goal made before it was owned is for now", () => {
    const own = [weapon(90, "HuTao"), weapon(50)]
    const before = [homa("wished")]
    expect(matched(before, own, [homa("", { wielder: "HuTao" })])).toEqual(["wished"])
    expect(matched(before, own, [homa("", { wielder: "Yelan" })])).toEqual([50])
  })
})
