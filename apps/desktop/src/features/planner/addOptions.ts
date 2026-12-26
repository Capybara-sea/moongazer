// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import type { Element, WeaponType } from "@/domain/elements"
import { type Favorites, favoriteRank } from "@/domain/loadouts/roster"
import { characterData, lookup, weaponData } from "@/domain/names"
import {
  type CharacterGoal,
  type CustomGoal,
  type CustomWeaponGoal,
  characterFrom,
  type Goal,
  type Plan,
  type WeaponGoal,
  weaponPick,
  weaponPlanned,
} from "@/domain/plan"
import { characterTarget, type Defaults, weaponTarget } from "@/domain/planDefaults"
import {
  characterCaps,
  defaultOrder,
  plannableKeys,
  START,
  TALENTS,
  weaponCaps,
} from "@/domain/planner"
import { lang, text } from "@/i18n"

const t = text.planner

/** A goal before it gets its id. */
export type NewGoal =
  | Omit<CharacterGoal, "id">
  | Omit<WeaponGoal, "id">
  | Omit<CustomGoal, "id">
  | Omit<CustomWeaponGoal, "id">

/** A character or weapon to pick, with what it is filtered by. */
export type Option = {
  id: string
  name: string
  icon?: string
  rarity?: number
  element?: Element
  weapon?: WeaponType
  /** The level now, which owned ones are sorted by. */
  level?: number
  /** Owned and at the highest level. */
  maxed?: boolean
  note: string
  /** The whole note, for hover, where `note` leaves some out. */
  detail?: string
  /** For characters, the second note: an owned one's talents, or empty. */
  talents?: string
  /** An owned weapon's wielder: a character key, "Traveler" or "". */
  wielder?: string
  owned: boolean
  planned: boolean
  goal: () => NewGoal
}

/** One pick per filter, none for all; `unmaxed` leaves out the maxed ones, `equipped` the unworn. */
export type Filters = {
  element: Element | null
  rarity: number | null
  weapon: WeaponType | null
  unmaxed: boolean
  equipped: boolean
}
export const NO_FILTERS: Filters = {
  element: null,
  rarity: null,
  weapon: null,
  unmaxed: false,
  equipped: false,
}

/** The rarities each list can be filtered by. */
export const RARITIES = { character: [5, 4], weapon: [5, 4, 3, 2, 1] } as const

/** A character or weapon not out yet, aimed at the defaults as a released one would be. */
export function customGoal(kind: "character" | "weapon", defaults: Defaults): NewGoal {
  if (kind === "weapon") {
    const rarity = 5
    const to = weaponTarget(defaults, START.stage, weaponCaps(rarity))
    return { kind: "customWeapon", name: t.customName.weapon, rarity, slots: {}, to }
  }
  const to = characterTarget(defaults, START, TALENTS, characterCaps())
  return { kind: "custom", name: t.customName.character, rarity: 5, slots: {}, to }
}

/** A new weapon goal with its EXP boosted when `on`; other goals as they are. */
export function withExpBoost(goal: NewGoal, on: boolean): NewGoal {
  return on && (goal.kind === "weapon" || goal.kind === "customWeapon")
    ? { ...goal, expBoost: true }
    : goal
}

const byRarityThenName = (a: Option, b: Option) =>
  (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name, lang)

/** Owned ones first, the highest level first; then by rarity and name. */
const byOwnedThenLevel = (a: Option, b: Option) =>
  Number(b.owned) - Number(a.owned) || (b.level ?? 0) - (a.level ?? 0) || byRarityThenName(a, b)

export function characterOptions(account: Account, plan: Plan, favorites?: Favorites): Option[] {
  return plannableKeys("character")
    .map((key): Option => {
      const data = characterData(key)
      const [from, standing] = characterFrom(account, key)
      return {
        id: key,
        name: data.name,
        icon: data.icon,
        rarity: data.rarity,
        element: data.element,
        weapon: data.weapon,
        level: from.stage.level,
        maxed: standing !== "unowned" && from.stage.level >= (characterCaps().at(-1) ?? 90),
        note:
          standing === "owned"
            ? `Lv.${from.stage.level}`
            : standing === "otherElement"
              ? t.tags.otherElement
              : t.unowned,
        talents:
          standing === "owned"
            ? t.tags.talentLine(from.talents.auto, from.talents.skill, from.talents.burst)
            : "",
        owned: standing !== "unowned",
        planned: plan.goals.some(g => g.kind === "character" && g.key === key),
        goal: () => ({
          kind: "character",
          key,
          to: characterTarget(plan.defaults, from, defaultOrder(key), characterCaps()),
        }),
      }
    })
    .toSorted(
      (a, b) =>
        favoriteRank(a.id, favorites) - favoriteRank(b.id, favorites) || byOwnedThenLevel(a, b),
    )
}

export function weaponOptions(account: Account, plan: Plan): Option[] {
  const plannable = new Set(plannableKeys("weapon"))
  const owned = account.weapons
    .filter(w => plannable.has(w.key))
    .map((w, i): Option => {
      const data = weaponData(w.key)
      const pick = weaponPick(account, w)
      const holder =
        w.location === "" ? t.unequipped : t.wielder(lookup("characters", w.location).name)
      const from = { level: w.level, phase: w.ascension }
      const note = `Lv.${w.level} · ${text.characters.refinement(w.refinement)}`
      return {
        // By the game's id, so a pick stays on its weapon when auto sync brings a new list.
        id: `own-${w.guid ?? i}`,
        name: data.name,
        icon: data.icon,
        rarity: data.rarity,
        weapon: data.type,
        level: w.level,
        maxed: w.level >= (weaponCaps(data.rarity ?? 5).at(-1) ?? 90),
        note,
        detail: `${note} · ${holder}`,
        wielder: w.location,
        owned: true,
        planned: weaponPlanned(plan, account, pick),
        goal: () => ({
          kind: "weapon",
          ...pick,
          to: weaponTarget(plan.defaults, from, weaponCaps(data.rarity ?? 5)),
        }),
      }
    })
    .toSorted(byOwnedThenLevel)
  const ownedKeys = new Set(account.weapons.map(w => w.key))
  const rest = [...plannable]
    .filter(key => !ownedKeys.has(key))
    .map((key): Option => {
      const data = weaponData(key)
      return {
        id: key,
        name: data.name,
        icon: data.icon,
        rarity: data.rarity,
        weapon: data.type,
        note: t.unowned,
        owned: false,
        planned: weaponPlanned(plan, account, { key }),
        goal: () => ({
          kind: "weapon",
          key,
          to: weaponTarget(plan.defaults, START.stage, weaponCaps(data.rarity ?? 5)),
        }),
      }
    })
    .toSorted(byRarityThenName)
  return [...owned, ...rest]
}

/** The goal for the weapon a character wields, unless it is planned already or there is none. */
export function wieldedWeapon(account: Account, plan: Plan, characterKey: string) {
  const wielder = wielderKey(characterKey)
  return weaponOptions(account, plan)
    .find(o => o.owned && o.wielder === wielder && !o.planned)
    ?.goal()
}

/**
 * The goals for characters or weapons picked together, in that order, each
 * character's weapon after it when `withWeapon`, and weapons' EXP boosted
 * when `boost`.
 */
export function batchGoals(
  account: Account,
  plan: Plan,
  picked: readonly Option[],
  { withWeapon, boost }: { withWeapon: boolean; boost: boolean },
): Goal[] {
  const goals: Goal[] = []
  for (const option of picked) {
    const goal = withExpBoost(option.goal(), boost)
    goals.push({ ...goal, id: crypto.randomUUID() })
    if (!withWeapon || goal.kind !== "character") continue
    // With those added so far, as the Traveler's elements share one weapon.
    const added = { ...plan, goals: [...plan.goals, ...goals] }
    const weapon = wieldedWeapon(account, added, goal.key)
    if (weapon) goals.push({ ...weapon, id: crypto.randomUUID() })
  }
  return goals
}

/** The options not planned yet that the search and the filters leave. */
export function shownOptions(options: readonly Option[], query: string, filters: Filters) {
  const words = query.trim().toLowerCase()
  return options.filter(
    o =>
      !o.planned &&
      (words === "" || o.name.toLowerCase().includes(words)) &&
      (filters.element === null || o.element === filters.element) &&
      (filters.rarity === null || o.rarity === filters.rarity) &&
      (filters.weapon === null || o.weapon === filters.weapon) &&
      !(filters.unmaxed && o.maxed) &&
      !(filters.equipped && !o.wielder),
  )
}
