// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The planner's goals as saved for an account, and each goal worked out
 * against the account: where it stands, what is left to raise, which of it
 * the bag covers, and what can be raised next. savedPlan.ts reads them back.
 */

import type { Account } from "@/domain/account"
import { talentLevels } from "@/domain/builds"
import { type ConvertKind, convertedBy, convertShort } from "@/domain/convert"
import { type CustomSlots, customNeed, familyOptions, unknownSlot } from "@/domain/customCharacter"
import {
  type CustomWeaponRarity,
  type CustomWeaponSlots,
  customWeaponNeed,
  weaponFamilyOptions,
} from "@/domain/customWeapon"
import type { WeaponType } from "@/domain/elements"
import type { Weapon } from "@/domain/good"
import { lookup, materialData, weaponData } from "@/domain/names"
import { DEFAULTS, type Defaults } from "@/domain/planDefaults"
import {
  allocate,
  type CharacterState,
  type CombineStep,
  type Conversion,
  characterCaps,
  characterNeed,
  combineSteps,
  combiningMora,
  compareStages,
  covers,
  defaultOrder,
  isExp,
  type Line,
  lowerTier,
  type Need,
  START,
  type Stage,
  type StageStep,
  type Step,
  stageStep,
  TALENTS,
  type Talent,
  talentCap,
  weaponCaps,
  weaponNeed,
} from "@/domain/planner"

/** What every goal has; one switched off keeps its place and takes nothing from the bag. */
type GoalBase = { id: string; off?: boolean }
export type CharacterGoal = GoalBase & {
  kind: "character"
  key: string
  /** A talent at 0 is not part of the goal. */
  to: CharacterState
  /** Set when the player reordered the talents; the default order otherwise. */
  order?: Talent[]
}
/**
 * An owned weapon is told apart by the game's id, or in files without ids by its wielder. One
 * not owned has neither, till claimWeapons finds it a copy.
 */
export type WeaponGoal = GoalBase & {
  kind: "weapon"
  key: string
  guid?: string
  wielder?: string
  /** Which of the copies with that wielder, in the account's order. */
  copy?: number
  to: Stage
  /** Set while an event gives this weapon's ore 1.5 times the EXP, as the player says. */
  expBoost?: boolean
}
/** A character not out yet, raised from level 1 and talents 1. */
export type CustomGoal = GoalBase & {
  kind: "custom"
  name: string
  /** Shown only: 4- and 5-star characters cost alike. */
  rarity: 4 | 5
  slots: CustomSlots
  to: CharacterState
  /** Set when the player ordered the talents; there is no default to show till then. */
  order?: Talent[]
}
/** A weapon not out yet, raised from level 1. */
export type CustomWeaponGoal = GoalBase & {
  kind: "customWeapon"
  name: string
  rarity: CustomWeaponRarity
  /** Left out till the player knows it; it decides which passive halves the ascension Mora. */
  type?: WeaponType
  slots: CustomWeaponSlots
  to: Stage
  expBoost?: boolean
}
export type Goal = CharacterGoal | WeaponGoal | CustomGoal | CustomWeaponGoal
/** Raise the most important talent first, or any talent the bag covers. */
export type TalentFocus = "important" | "ready"
export const FOCUSES = ["important", "ready"] as const
/** What the resin estimate can leave out. */
export const RESIN_OPTIONS = ["mora", "exp", "worldBoss", "domain"] as const
export type ResinOption = (typeof RESIN_OPTIONS)[number]
export type Plan = {
  goals: Goal[]
  focus: TalentFocus
  defaults: Defaults
  /** The summary's groups (summaryGroup ids) the player has moved, in their order. */
  summaryOrder?: string[]
  /** The conversions the player allows the plan to count on; none when left out. */
  convert?: ConvertKind[]
  /** What the player leaves out of the resin estimate; nothing when left out. */
  resinSkips?: ResinOption[]
}
export const EMPTY_PLAN: Plan = { goals: [], focus: "important", defaults: DEFAULTS }

/** A weapon's goal, released or not, which is a level goal alone. */
export function isWeaponGoal(goal: Goal): goal is WeaponGoal | CustomWeaponGoal {
  return goal.kind === "weapon" || goal.kind === "customWeapon"
}

/**
 * Characters whose passive, there from the start, halves the Mora for
 * ascending weapons of some types; owning one is enough.
 */
const MORA_PASSIVES = [
  { key: "RaidenShogun", types: ["sword", "polearm"] },
  { key: "Wanderer", types: ["bow", "catalyst"] },
] as const
export type MoraDiscount = (typeof MORA_PASSIVES)[number]["key"]

/** Where a goal's item stands in the account; a custom one is not out yet. */
export type Standing = "owned" | "unowned" | "otherElement" | "missing" | "custom"

export type Card = {
  goal: Goal
  standing: Standing
  from: CharacterState
  caps: readonly number[]
  need: Need
  /** The materials the level goal needs; the rest are for talents. */
  stageKeys: ReadonlySet<string>
  /** Of the Mora needed, what the level goal's ascensions and EXP take. */
  stageMora: number
  /** Who wields an owned weapon: a character key, "Traveler" or "". */
  wielder?: string
  /** Whose passive halves this weapon's ascension Mora, when the account has them. */
  moraDiscount?: MoraDiscount
  /** The levels constellations add to each talent; all 0 when it has none or is not owned. */
  bonus: Record<Talent, number>
  /** Switched off: no lines, never done, no steps. */
  off: boolean
  lines: Line[]
  done: boolean
  /**
   * What can be raised now with what the card gets, all of it together, the level first; empty
   * when nothing can.
   */
  steps: Step[]
}

/** A weapon as a goal names it: an owned one by its ids, an unowned one by its key alone. */
export type WeaponPick = Pick<WeaponGoal, "key" | "guid" | "wielder" | "copy">

/** The owned weapon a goal is for: by id, or in files without ids by name, wielder and copy. */
export function findWeapon(account: Account, goal: WeaponPick): Weapon | undefined {
  if (goal.guid && account.weapons.some(w => w.guid)) {
    return account.weapons.find(w => w.guid === goal.guid)
  }
  if (goal.wielder === undefined) return undefined
  const copies = account.weapons.filter(w => w.key === goal.key && w.location === goal.wielder)
  return copies[goal.copy ?? 0]
}

/**
 * An owned weapon as a goal names it. The wielder and copy find it in files
 * without ids, such as imports.
 */
export function weaponPick(account: Account, weapon: Weapon): WeaponPick {
  const { key, guid, location } = weapon
  const copies = account.weapons.filter(w => w.key === key && w.location === location)
  return { key, guid, wielder: location, copy: copies.indexOf(weapon) }
}

/** The account's weapons that goals are for. */
export function plannedWeapons(goals: readonly Goal[], account: Account): Set<Weapon> {
  return new Set(goals.flatMap(g => (g.kind === "weapon" && findWeapon(account, g)) || []))
}

/** The account's copies of a weapon not in `used`, the highest level first. */
export function freeCopies(account: Account, key: string, used: ReadonlySet<Weapon>): Weapon[] {
  return account.weapons
    .filter(w => w.key === key && !used.has(w))
    .toSorted((a, b) => b.level - a.level || b.ascension - a.ascension)
}

const isUnclaimed = (goal: Goal): goal is WeaponGoal =>
  goal.kind === "weapon" && goal.guid === undefined && goal.wielder === undefined

/**
 * The goals with each made for a weapon not owned given a copy the account has
 * by now: one no other goal is for, the highest level first.
 */
export function claimWeapons(goals: Goal[], account: Account): Goal[] {
  if (!goals.some(isUnclaimed)) return goals
  const used = plannedWeapons(goals, account)
  return goals.map(goal => {
    const [weapon] = isUnclaimed(goal) ? freeCopies(account, goal.key, used) : []
    if (!weapon) return goal
    used.add(weapon)
    return { ...goal, ...weaponPick(account, weapon) }
  })
}

/**
 * The plan with those copies to save, so each goal stays on its own; the same
 * plan when there are none. Copies without the game's id are left out: once
 * one changes hands it could not be found again.
 */
export function withClaims(plan: Plan, account: Account): Plan {
  const claimed = claimWeapons(plan.goals, account)
  const goals = plan.goals.map((goal, i) => {
    const claim = claimed[i]
    return claim?.kind === "weapon" && claim.guid ? claim : goal
  })
  return goals.some((goal, i) => goal !== plan.goals[i]) ? { ...plan, goals } : plan
}

/** Whether a weapon goal is for `pick`: the same owned weapon, or the same unowned one. */
export function weaponPlanned(plan: Plan, account: Account, pick: WeaponPick) {
  const goals = claimWeapons(plan.goals, account).filter(goal => goal.kind === "weapon")
  if (pick.guid === undefined && pick.wielder === undefined) {
    return goals.some(g => g.key === pick.key && !g.guid && g.wielder === undefined)
  }
  const own = findWeapon(account, pick)
  return own !== undefined && goals.some(g => findWeapon(account, g) === own)
}

function stageOf(item: { level: number; ascension: number }): Stage {
  return { level: item.level, phase: item.ascension }
}

/**
 * Where a character is now, and how it stands in the account. Exports hold
 * only the Traveler's current element's talents, so the other elements start
 * at talents 1 with the level all elements share.
 */
export function characterFrom(account: Account, key: string): [CharacterState, Standing] {
  const own = account.characters.find(c => c.key === key)
  if (own) return [{ stage: stageOf(own), talents: { ...own.talent } }, "owned"]
  const traveler = key.startsWith("Traveler")
    ? account.characters.find(c => c.key.startsWith("Traveler"))
    : undefined
  return traveler ? [{ ...START, stage: stageOf(traveler) }, "otherElement"] : [START, "unowned"]
}

/**
 * The +3 constellations 3 and 5 give an owned character's talents; goals for
 * plans store and cost the base levels. The Traveler's other elements have
 * none, as exports hold only the current element's constellations.
 */
function talentBonus(account: Account, goal: Goal): Record<Talent, number> {
  const own = goal.kind === "character" && account.characters.find(c => c.key === goal.key)
  const levels = own ? talentLevels(own) : undefined
  const bonus = (talent: Talent) => (levels ? levels[talent].total - levels[talent].base : 0)
  return { auto: bonus("auto"), skill: bonus("skill"), burst: bonus("burst") }
}

function weaponFrom(account: Account, goal: WeaponGoal): [Stage, Standing, string?] {
  const own = findWeapon(account, goal)
  if (own) return [stageOf(own), "owned", own.location]
  const owned = goal.guid !== undefined || goal.wielder !== undefined
  return [START.stage, owned ? "missing" : "unowned"]
}

/** Where a goal's item is now; a weapon's talents stay at START's. */
function startOf(account: Account, goal: Goal): [CharacterState, Standing, string?] {
  if (goal.kind === "custom" || goal.kind === "customWeapon") return [START, "custom"]
  if (goal.kind === "character") return characterFrom(account, goal.key)
  const [stage, standing, wielder] = weaponFrom(account, goal)
  return [{ ...START, stage }, standing, wielder]
}

function targetOf(goal: Goal, from: CharacterState): CharacterState {
  return isWeaponGoal(goal) ? { ...from, stage: goal.to } : goal.to
}

function capsOf(goal: Goal) {
  if (goal.kind === "weapon") return weaponCaps(rarityOf(goal.key))
  return goal.kind === "customWeapon" ? weaponCaps(goal.rarity) : characterCaps()
}

function moraDiscountOf(goal: Goal, account: Account): MoraDiscount | undefined {
  const type =
    goal.kind === "weapon"
      ? weaponData(goal.key).type
      : goal.kind === "customWeapon"
        ? goal.type
        : undefined
  const passive = MORA_PASSIVES.find(p => p.types.some(t => t === type))
  return passive && account.characters.some(c => c.key === passive.key) ? passive.key : undefined
}

/** What raising a goal's item from `from` to `to` costs. */
function needOf(goal: Goal, from: CharacterState, to: CharacterState, discount?: MoraDiscount) {
  if (isWeaponGoal(goal)) {
    const terms = { halfMora: discount !== undefined, expBoost: goal.expBoost }
    if (goal.kind === "weapon") {
      return weaponNeed(goal.key, rarityOf(goal.key), from.stage, to.stage, terms)
    }
    return customWeaponNeed(goal.rarity, goal.slots, from.stage, to.stage, terms)
  }
  if (goal.kind === "custom") return customNeed(goal.slots, from, to)
  return characterNeed(goal.key, from, to)
}

/** The player's order of talents, else the game's; a custom character's has none to fall back on. */
export function talentOrder(goal: CharacterGoal | CustomGoal): Talent[] {
  return goal.order ?? (goal.kind === "custom" ? [...TALENTS] : defaultOrder(goal.key))
}

/** What taking `steps` in turn costs from where the card's item is now. */
export function stepCost(
  card: Pick<Card, "goal" | "from" | "moraDiscount">,
  ...steps: Step[]
): Need {
  const { goal, from, moraDiscount } = card
  const to: CharacterState = { stage: from.stage, talents: { ...from.talents } }
  for (const step of steps) {
    if (step.kind === "talent") to.talents[step.talent] = step.to
    else to.stage = step.to
  }
  return needOf(goal, from, to, moraDiscount)
}

/**
 * The furthest the level goal gets, levelling to each cap and ascending in turn, that the card's
 * materials cover all together; an ascension alone when the level stays.
 */
function stageReach(card: Omit<Card, "steps">, to: Stage): StageStep | undefined {
  const { from, caps, lines } = card
  let reach: Stage | undefined
  for (let step = stageStep(from.stage, to, caps); step; step = stageStep(step.to, to, caps)) {
    if (!covers(lines, stepCost(card, step))) break
    reach = step.to
  }
  return reach && { kind: reach.level === from.stage.level ? "ascend" : "level", to: reach }
}

/**
 * The highest level up to `limit` that `talent` gets after `before`, the card's materials covering
 * all of it.
 */
function talentReach(
  card: Omit<Card, "steps">,
  before: readonly Step[],
  talent: Talent,
  limit: number,
): Step | undefined {
  let reach: number | undefined
  for (let level = card.from.talents[talent] + 1; level <= limit; level++) {
    if (!covers(card.lines, stepCost(card, ...before, { kind: "talent", talent, to: level }))) break
    reach = level
  }
  return reach === undefined ? undefined : { kind: "talent", talent, to: reach }
}

/**
 * What the card can raise now, all of it together: the level as far as it goes, then the talents
 * as far as the ascensions by then allow, in order of importance; the most important one alone
 * when `focus` says so. `base` is where the card's costs count from: past `from` when a card
 * before raises the level.
 */
function nextSteps(card: Omit<Card, "steps">, base: Stage, focus: TalentFocus): Step[] {
  const { goal, from } = card
  const to = targetOf(goal, from).stage
  const stage = compareStages(from.stage, base) < 0 ? undefined : stageReach(card, to)
  const steps: Step[] = stage ? [stage] : []
  if (isWeaponGoal(goal)) return steps
  const cap = talentCap((stage?.to ?? from.stage).phase)
  const open = talentOrder(goal).filter(t => from.talents[t] < goal.to.talents[t])
  for (const talent of focus === "important" ? open.slice(0, 1) : open) {
    const step = talentReach(card, steps, talent, Math.min(goal.to.talents[talent], cap))
    if (step) steps.push(step)
  }
  return steps
}

/**
 * Every goal worked out against the account, the bag shared among them in
 * order, goals switched off left out, then what is still short made up by
 * the conversions the plan allows. Every element of the Traveler shares one
 * level, which a card counts only past what the Traveler cards before it
 * raise it to.
 */
export function planCards(
  plan: Pick<Plan, "goals" | "focus" | "convert">,
  account: Account,
  bag: ReadonlyMap<string, number>,
) {
  let traveler: Stage | undefined
  const partial = claimWeapons(plan.goals, account).map(goal => {
    const [from, standing, wielder] = startOf(account, goal)
    const to = targetOf(goal, from)
    const caps = capsOf(goal)
    const off = goal.off === true
    const shared = goal.kind === "character" && goal.key.startsWith("Traveler")
    const base =
      shared && traveler && compareStages(traveler, from.stage) > 0
        ? { ...from, stage: traveler }
        : from
    if (shared && !off && compareStages(to.stage, base.stage) > 0) traveler = to.stage
    const moraDiscount = moraDiscountOf(goal, account)
    const stageOnly = needOf(goal, base, { ...base, stage: to.stage }, moraDiscount)
    const need = needOf(goal, base, to, moraDiscount)
    const stageKeys = new Set(stageOnly.keys())
    const stageMora = stageOnly.get("Mora") ?? 0
    const bonus = talentBonus(account, goal)
    const card = {
      ...{ goal, standing, from, caps, need, stageKeys, stageMora },
      ...{ wielder, moraDiscount, bonus, off },
    }
    return { card, base: base.stage, reached: compareStages(from.stage, to.stage) >= 0 }
  })
  // An empty need takes nothing, so the cards after one switched off share the bag without it.
  const allLines = convertShort(
    allocate(
      partial.map(({ card }) => (card.off ? new Map() : card.need)),
      bag,
    ),
    bag,
    plan.convert ?? [],
  )
  return partial.map(({ card, base, reached }, i): Card => {
    const lines = allLines[i] ?? []
    // What converting a level goal's material costs goes with that goal's materials.
    const stageKeys = new Set(card.stageKeys)
    for (const { key, converted } of lines) {
      if (converted && stageKeys.has(key)) stageKeys.add(converted.cost)
    }
    const done = !card.off && reached && card.need.size === 0
    const worked = { ...card, stageKeys, lines, done }
    const steps = worked.done || card.off ? [] : nextSteps(worked, base, plan.focus)
    return { ...worked, steps }
  })
}

/**
 * A card's Mora line split in two: what the level goal takes (its own costs and
 * combining its materials) and what the talents take, the level goal paid first.
 * Either is left out when it needs none.
 */
export function splitMora(card: Pick<Card, "lines" | "stageKeys" | "stageMora">) {
  const mora = card.lines.find(l => l.key === "Mora")
  if (!mora) return { ascension: undefined, talents: undefined }
  const combined = card.lines
    .filter(l => card.stageKeys.has(l.key))
    .reduce((sum, l) => sum + combiningMora(l), 0)
  const need = Math.min(mora.need, card.stageMora + combined)
  const have = Math.min(mora.have, need)
  const part = (need: number, have: number): Line | undefined =>
    need > 0 ? { ...mora, need, have, made: 0, used: new Map() } : undefined
  return { ascension: part(need, have), talents: part(mora.need - need, mora.have - have) }
}

export function goalName(goal: Goal) {
  if (goal.kind === "custom" || goal.kind === "customWeapon") return goal.name
  return lookup(goal.kind === "weapon" ? "weapons" : "characters", goal.key).name
}

/**
 * A material over every card: what they need, what they get, of that what combining and
 * converting made, what of the bag combining and converting others used (`spentElsewhere`), and
 * the goals that need it. `steps` and `conversion` are how combining and converting made it,
 * every card's added up; left out when they made none.
 */
export type MaterialTotal = {
  key: string
  need: number
  have: number
  made: number
  converted: number
  spentElsewhere: number
  goals: Goal[]
  steps?: CombineStep[]
  conversion?: Conversion
}

/** `steps` with `more` added, the lowest tier first; every step of one material is in one chain. */
function addSteps(key: string, steps: readonly CombineStep[], more: readonly CombineStep[]) {
  const byTarget = new Map(steps.map(step => [step.to, { ...step }]))
  for (const step of more) {
    const same = byTarget.get(step.to)
    if (same) {
      same.count += step.count
      same.made += step.made
    } else byTarget.set(step.to, { ...step })
  }
  const chain: CombineStep[] = []
  for (let item: string | undefined = key; item !== undefined; item = lowerTier(item)) {
    const step = byTarget.get(item)
    if (step) chain.push(step)
  }
  return chain.reverse()
}

/** Two conversions of one material as one; it is always paid in the same item. */
function addConversion(conversion: Conversion | undefined, more: Conversion): Conversion {
  if (!conversion) return { ...more, from: new Map(more.from) }
  const from = new Map(conversion.from)
  for (const [key, count] of more.from) from.set(key, (from.get(key) ?? 0) + count)
  return {
    count: conversion.count + more.count,
    from,
    cost: conversion.cost,
    paid: conversion.paid + more.paid,
  }
}

/**
 * Every card's materials added up, each with the names of the goals that need
 * it in card order. Goals switched off have no lines, so they are left out.
 */
export function materialTotals(cards: readonly Card[]): Map<string, MaterialTotal> {
  const totals = new Map<string, MaterialTotal>()
  for (const card of cards) {
    for (const line of card.lines) {
      const total = totals.get(line.key) ?? {
        key: line.key,
        need: 0,
        have: 0,
        made: 0,
        converted: 0,
        spentElsewhere: 0,
        goals: [],
      }
      total.need += line.need
      total.have += line.have
      total.made += line.made
      total.converted += line.converted?.count ?? 0
      total.goals.push(card.goal)
      const steps = combineSteps(line)
      if (steps.length > 0) total.steps = addSteps(line.key, total.steps ?? [], steps)
      if (line.converted) total.conversion = addConversion(total.conversion, line.converted)
      totals.set(line.key, total)
    }
  }
  for (const card of cards) {
    for (const { used, converted } of card.lines) {
      for (const [key, count] of [...used, ...(converted?.from ?? [])]) {
        const total = totals.get(key)
        if (total) total.spentElsewhere += count
      }
    }
  }
  return totals
}

/** The summary's own groups; the others are the game's material types. */
export const MORA_EXP_GROUP = "moraExp"
export const SPECIALTY_GROUP = "specialty"
export const WORLD_BOSS_GROUP = "worldBoss"
export const WEEKLY_BOSS_GROUP = "weeklyBoss"

// World and weekly bosses' drops share one type in the game.
const WORLD_BOSS = new Set(familyOptions("boss").flat())
const WEEKLY_BOSS = new Set(familyOptions("weekly").flat())

/**
 * A known material standing for one of a custom goal's that is not known
 * yet: the slot's first family's at the same tier, of the same type and
 * rarity.
 */
export function knownLike(key: string) {
  const unknown = unknownSlot(key)
  if (!unknown) return key
  const families =
    unknown.of === "weapon" ? weaponFamilyOptions(unknown.slot) : familyOptions(unknown.slot)
  return families[0]?.[unknown.tier] ?? families[0]?.at(-1) ?? key
}

/**
 * The summary group a material goes in: Mora with EXP, every region's
 * specialties together, world and weekly bosses' drops apart, the rest by the
 * game's material type, those not known yet with the known ones of their
 * slot, what conversions are paid in with what they convert. A type goes by
 * its name, the one id names.json keeps for it.
 */
export function summaryGroup(key: string) {
  const known = convertedBy(key) ?? knownLike(key)
  if (known === "Mora" || isExp(known)) return MORA_EXP_GROUP
  if (WORLD_BOSS.has(known)) return WORLD_BOSS_GROUP
  if (WEEKLY_BOSS.has(known)) return WEEKLY_BOSS_GROUP
  const data = materialData(known)
  if (data.tab === "specialty") return SPECIALTY_GROUP
  return data.typeId ?? ""
}

/**
 * The summary's groups, `ids` in their default order, as the player ordered
 * them in `saved`; those never moved keep their default place.
 */
export function orderGroups(ids: readonly string[], saved: readonly string[] = []) {
  const moved = saved.filter(id => ids.includes(id))
  let next = 0
  return ids.map(id => (saved.includes(id) ? (moved[next++] ?? id) : id))
}

/** Every weapon the planner has data for is in names.json, which gives its rarity. */
function rarityOf(key: string) {
  return weaponData(key).rarity ?? 5
}
