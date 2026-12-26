// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type Rolls, slots } from "./discDrops"
import { DEFAULT_DISC_LAMBDAS } from "./discPlanning"
import { type DiscPlan, discPlans } from "./discPlans"
import { discMains } from "./discScore"

export type AgentSettings = { lambda: number; damage: number; kMin?: number }
export type DiscSettings = { agents: Record<string, AgentSettings>; draws: Record<string, number> }
export const defaultSettings: DiscSettings = { agents: {}, draws: {} }
export const defaultDraws = 2000
export function settingsFor(settings: DiscSettings, id: string): AgentSettings {
  return settings.agents[id] ?? { lambda: DEFAULT_DISC_LAMBDAS[id] ?? 0, damage: 1.85 }
}

export type Policy = DiscPlan &
  AgentSettings & {
    allowed: Record<string, string[]>
    penalty: Record<string, number>
    draws: Record<string, number>
    critBudget?: number
    scale: number
  }

// The set adjustment is in effective rolls per disc relative to Inferno Metal.
// It affects replacement value and rarity only, never the displayed substat score.
const starPair: Record<string, number> = {
  "32200": 0,
  "31000": 0.21,
  "34200": 0.7,
  "31500": 0.7,
  "32700": 0.7,
  "31100": 0.86,
}

// With Miyabi's weights, 8% CRIT Rate gives 8 / 2.4 rolls. The 10% ATK
// pairs give 10 / 3 * 0.85, a difference of 0.5 rolls across both pieces.
const miyabiPair: Record<string, number> = {
  "31000": 0,
  "32500": 0,
  "32800": 0.25,
  "31400": 0.25,
}

export function policyFor(plan: DiscPlan, settings: DiscSettings, attendant = false): Policy {
  const star = plan.agent === "1601"
  const norma = plan.agent === "1571"
  const prefs = settingsFor(settings, plan.agent)
  const penalty = star ? starPair : plan.agent === "1091" ? miyabiPair : undefined
  const two = penalty
    ? Object.keys(penalty).sort((a, b) => (penalty[a] ?? 0) - (penalty[b] ?? 0))
    : plan.two
  const draws = Object.fromEntries(
    [plan.four, ...two].map(s => [s, settings.draws[s] ?? defaultDraws]),
  )
  const allowed: Record<string, string[]> = {}
  for (const slot of slots) {
    const options = discMains[slot] ?? []
    allowed[slot] = Number(slot) <= 3 ? options : options.filter(main => plan.mains.includes(main))
  }
  if (star || norma) {
    allowed["4"] = ["crit_"]
    allowed["5"] = ["fire_dmg_"]
    allowed["6"] = [star ? "def_" : "enerRegen_"]
  }
  return {
    ...plan,
    ...prefs,
    two,
    allowed,
    draws,
    weights: norma
      ? { crit_: 1, crit_dmg_: 0.1, atk_: 0.085, atk: 0.035, pen: 0.03 }
      : plan.weights,
    penalty: penalty ?? {},
    critBudget: star ? 128 - 75.3 : norma ? 100 - (attendant ? 67.4 : 43.4) : undefined,
    scale: prefs.damage * prefs.lambda,
  }
}

export function activePolicies(settings: DiscSettings, attendant = false) {
  return discPlans.map(p => policyFor(p, settings, attendant)).filter(p => p.scale > 0)
}

export function eligible(plan: Policy, set: string, slot: string, main: string) {
  return (set === plan.four || plan.two.includes(set)) && !!plan.allowed[slot]?.includes(main)
}

// Integer thousandths of a standard roll keep ties exact when comparing lines.
export type Points = { crit: number; other: number }
export function points(plan: Policy, rolls: Rolls): Points {
  let crit = 0,
    other = 0
  for (const stat in rolls) {
    const v = Math.round((plan.weights[stat] ?? 0) * 1000) * (rolls[stat] ?? 0)
    if (stat === "crit_" || (stat === "crit_dmg_" && plan.agent !== "1571")) crit += v
    else other += v
  }
  return { crit, other }
}

export function budget(plan: Policy, pair: string) {
  if (plan.critBudget === undefined) return Infinity
  const bonus = pair === "31000" ? 8 : pair === "32700" ? 5.6 : 0
  return Math.round(((plan.critBudget - bonus) * 1000) / 2.4)
}

export function pairAdjustment(plan: Policy, pair: string) {
  // Norma's Shockstar plan has no CRIT bonus. The other plan gains eight
  // percentage points up to her cap. Sunbringer's comparison includes it.
  if (plan.agent === "1571" && pair === "31000") return Math.round((8 * 1000) / 2.4)
  return -Math.round((plan.penalty[pair] ?? 0) * 2000)
}
