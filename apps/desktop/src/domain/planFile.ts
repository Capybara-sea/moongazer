// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * Plan files, which carry a plan's goals from one account to another: what
 * one holds, reading one back, and fitting its goals into a plan. A file has
 * nothing of the account it came from but who wields each weapon.
 */

import type { Account } from "@/domain/account"
import type { Weapon } from "@/domain/good"
import { findWeapon, type Goal, type Plan, type WeaponGoal, weaponPick } from "@/domain/plan"
import { parseGoal, parsePlan } from "@/domain/savedPlan"
import { isRecord } from "@/lib/backend/shared"

const FORMAT = "moongazer-plan"
const VERSION = 1

type Settings = Pick<Plan, "focus" | "defaults" | "convert">
export type PlanFile = {
  /** With new ids; a weapon has its wielder in the file's account, not yet matched to this one's. */
  goals: Goal[]
  /** Goals left out: of an unknown kind, or not in the data. */
  skipped: number
  settings?: Settings
}
/** Not readable, not a plan file, or of a version this does not know yet. */
export type PlanFileProblem = "damaged" | "notPlan" | "newer"

/** The plan as a file's text. `app` is Moongazer's version. */
export function planFileText(plan: Plan, account: Account, app: string, at: Date) {
  const { focus, defaults, convert = [] } = plan
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      app,
      exportedAt: at.toISOString(),
      settings: { focus, defaults, convert },
      goals: plan.goals.map(goal => {
        // stringify leaves out what is undefined.
        if (goal.kind !== "weapon") return { ...goal, id: undefined }
        const wielder = wielderOf(account, goal)
        return { ...goal, id: undefined, guid: undefined, copy: undefined, wielder }
      }),
    },
    null,
    2,
  )
}

export function readPlanText(text: string): PlanFile | PlanFileProblem {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    // Not JSON, such as a file cut short.
    return "damaged"
  }
  if (!isRecord(value) || value.format !== FORMAT) return "notPlan"
  if (typeof value.version !== "number") return "damaged"
  if (value.version > VERSION) return "newer"
  if (!Array.isArray(value.goals)) return "damaged"
  const goals: Goal[] = []
  const characters = new Set<string>()
  for (const item of value.goals) {
    const goal = isRecord(item)
      ? parseGoal({ ...item, id: crypto.randomUUID(), guid: undefined, copy: undefined })
      : undefined
    // A plan has one goal per character.
    if (!goal || (goal.kind === "character" && characters.has(goal.key))) continue
    if (goal.kind === "character") characters.add(goal.key)
    goals.push(goal)
  }
  const { focus, defaults, convert } = parsePlan(value.settings)
  const settings = isRecord(value.settings) ? { focus, defaults, convert } : undefined
  return { goals, skipped: value.goals.length - goals.length, settings }
}

/** What the player picks before importing: each is off to start with. */
export type ImportOptions = {
  /** Gives the goals planned already the file's targets. */
  overwrite: boolean
  settings: boolean
}

/** A file's goal for this account, and the goal already in the plan that it is the same as. */
type Match = { goal: Goal; planned?: string }

/** Who wields a goal's weapon now, "" for no one; undefined when it is not owned. */
function wielderOf(account: Account, goal: WeaponGoal) {
  return findWeapon(account, goal)?.location ?? goal.wielder
}

/**
 * Fits a file's goals to the account and its plan. A character, or a custom
 * goal of the same name, is the one planned. A weapon is the one planned with
 * the same wielder, else the account's own with that wielder; failing both,
 * the highest-level copy not planned, and with none left one not owned. Each
 * planned goal and each copy is taken once, the same wielders first.
 */
export function matchGoals(plan: Plan, account: Account, goals: readonly Goal[]): Match[] {
  const taken = new Set<string>()
  const used = new Set<Weapon>()
  for (const goal of plan.goals) {
    const own = goal.kind === "weapon" && findWeapon(account, goal)
    if (own) used.add(own)
  }
  const planned = (same: (goal: Goal) => boolean) => {
    const id = plan.goals.find(goal => !taken.has(goal.id) && same(goal))?.id
    if (id !== undefined) taken.add(id)
    return id
  }
  const own = (goal: WeaponGoal, weapon: Weapon): Match => {
    used.add(weapon)
    return { goal: { ...goal, ...weaponPick(account, weapon) } }
  }
  const plannedWith = (goal: WeaponGoal, wielder: string | undefined) =>
    planned(g => g.kind === "weapon" && g.key === goal.key && wielderOf(account, g) === wielder)
  const free = (goal: WeaponGoal) => account.weapons.filter(w => w.key === goal.key && !used.has(w))

  const exact = goals.map((goal): Match | undefined => {
    if (goal.kind === "character") {
      return { goal, planned: planned(g => g.kind === "character" && g.key === goal.key) }
    }
    if (goal.kind !== "weapon") {
      return { goal, planned: planned(g => g.kind === goal.kind && g.name === goal.name) }
    }
    const id = plannedWith(goal, goal.wielder)
    if (id !== undefined) return { goal, planned: id }
    const held = goal.wielder ? free(goal).find(w => w.location === goal.wielder) : undefined
    return held && own(goal, held)
  })
  return goals.map((goal, i): Match => {
    const match = exact[i]
    if (match || goal.kind !== "weapon") return match ?? { goal }
    const [best] = free(goal).toSorted((a, b) => b.level - a.level || b.ascension - a.ascension)
    if (best) return own(goal, best)
    return { goal: { ...goal, wielder: undefined }, planned: plannedWith(goal, undefined) }
  })
}

/** A planned goal with the targets of a file's for the same thing; which weapon it is stays. */
function retarget(goal: Goal, from: Goal | undefined): Goal {
  if (!from) return goal
  if (goal.kind !== "weapon" || from.kind !== "weapon") return { ...from, id: goal.id }
  const { id, guid, wielder, copy } = goal
  return { ...from, id, guid, wielder, copy }
}

/**
 * The plan with a file's goals: new ones after its own in the file's order,
 * those planned already as they are, or with the file's targets when
 * `overwrite`; and with `settings`, the file's settings.
 */
export function importPlan(
  plan: Plan,
  account: Account,
  file: PlanFile,
  { overwrite, settings }: ImportOptions,
): Plan {
  const matches = matchGoals(plan, account, file.goals)
  const targets = new Map(overwrite ? matches.map(m => [m.planned, m.goal]) : [])
  const added = matches.flatMap(m => (m.planned === undefined ? [m.goal] : []))
  return {
    ...plan,
    ...(settings ? file.settings : undefined),
    goals: [...plan.goals.map(goal => retarget(goal, targets.get(goal.id))), ...added],
  }
}
