// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { GameGear } from "@/lib/backend/games"
import { type DiscPlan, discPlans } from "./discPlans"

// One roll in display units, B through S. Flat stats do not scale linearly.
const critRateStep: [number, number, number] = [0.8, 1.6, 2.4]
const steps: Record<string, [number, number, number]> = {
  hp: [39, 79, 112],
  hp_: [1, 2, 3],
  atk: [7, 15, 19],
  atk_: [1, 2, 3],
  def: [5, 10, 15],
  def_: [1.6, 3.2, 4.8],
  crit_: critRateStep,
  crit_dmg_: [1.6, 3.2, 4.8],
  pen: [3, 6, 9],
  anomProf: [3, 6, 9],
}
const pool = Object.keys(steps)
export const subWeights: Readonly<Record<string, number>> = {
  hp: 100,
  atk: 90,
  def: 100,
  hp_: 100,
  atk_: 90,
  def_: 100,
  crit_: 80,
  crit_dmg_: 80,
  pen: 80,
  anomProf: 80,
}
const variable = ["hp_", "atk_", "def_"]
export const discMains: Record<string, string[]> = {
  "1": ["hp"],
  "2": ["atk"],
  "3": ["def"],
  "4": [...variable, "crit_", "crit_dmg_", "anomProf"],
  "5": [
    ...variable,
    "pen_",
    "physical_dmg_",
    "fire_dmg_",
    "ice_dmg_",
    "electric_dmg_",
    "ether_dmg_",
    "wind_dmg_",
  ],
  "6": [...variable, "impact_", "enerRegen_", "anomMas_"],
}

export function discStatKey(key: string) {
  if (key === "crit_rate_") return "crit_"
  if (key === "pen_ratio_") return "pen_"
  return key
}

export function discValues(disc: GameGear) {
  const rank = ["B", "A", "S"].indexOf(disc.rarity)
  return disc.stats.map(sub => {
    const key = discStatKey(sub.key)
    const step = disc.mainValue === null ? steps[key]?.[rank] : 1
    return { key, value: step ? Math.round(sub.value * step * 100) / 100 : Number.NaN }
  })
}

export function normalize(disc: GameGear) {
  const rank = ["B", "A", "S"].indexOf(disc.rarity) + 2
  const cap = 3 * (rank + 1)
  const main = discStatKey(disc.main)
  if (
    rank < 2 ||
    !Number.isInteger(disc.level) ||
    disc.level < 0 ||
    disc.level > cap ||
    !Object.hasOwn(discMains, disc.slot) ||
    !discMains[disc.slot]?.includes(main) ||
    !disc.set ||
    disc.stats.length > 4
  )
    return
  const stats = new Map<string, number>()
  let total = 0
  for (const sub of disc.stats) {
    const key = discStatKey(sub.key)
    if (!Object.hasOwn(steps, key) || key === main || stats.has(key)) return
    // Captures and ZOOD count rolls including the first. Scans and snapshots use values.
    const step = disc.mainValue === null ? 1 : steps[key]?.[rank - 2]
    if (!step) return
    const rolls = Math.round(sub.value / step)
    if (!Number.isFinite(rolls) || rolls < 1 || Math.abs(rolls * step - sub.value) > 0.001) return
    total += rolls
    stats.set(key, rolls)
  }
  const used = Math.floor(disc.level / 3)
  const initial = total - used
  if (initial < rank - 1 || initial > rank || stats.size !== Math.min(4, total)) return
  const missing = 4 - stats.size
  const boosts = cap / 3 - used - missing
  const available = pool.filter(key => key !== main && !stats.has(key))
  const critPerRoll = critRateStep[rank - 2]
  if (!critPerRoll) return
  // Every Agent sees the same upgrade distribution. A present stat has one
  // chance in four per upgrade, regardless of how often it already rolled.
  const currentByStat = Object.fromEntries(stats)
  const expectedByStat: Record<string, number> = {}
  for (const [key, rolls] of stats) expectedByStat[key] = rolls + boosts / 4
  if (missing) {
    const sum = available.reduce((s, k) => s + (subWeights[k] ?? 0), 0)
    for (const key of available) {
      const chance = rank === 4 ? (subWeights[key] ?? 0) / sum : missing / available.length
      expectedByStat[key] = chance * (1 + boosts / 4)
    }
  }
  const projected = Object.entries(expectedByStat)
  return { disc, rank, main, currentByStat, expectedByStat, projected, critPerRoll }
}

type Disc = NonNullable<ReturnType<typeof normalize>>
export type DiscProjection = {
  agent: string
  score: number
  equivalentCrit: number
  expected: number
  currentByStat: Readonly<Record<string, number>>
  expectedByStat: Readonly<Record<string, number>>
}

// Half steps can land just below the midpoint when weights are added in a
// different order. Cutoffs and sorting use the same values the player sees.
function rounded(value: number, scale: number) {
  return Math.round(value * scale + 1e-8) / scale
}

function rate(
  { critPerRoll, currentByStat, expectedByStat, projected }: Disc,
  plan: DiscPlan,
): DiscProjection {
  let expected = 0
  for (const [key, count] of projected) expected += (plan.weights[key] ?? 0) * count
  // Convert weighted rolls to percentage points before rounding either display value.
  const equivalentCrit = expected * critPerRoll
  return {
    agent: plan.agent,
    score: rounded(2 * equivalentCrit, 100),
    equivalentCrit: rounded(equivalentCrit, 100),
    expected,
    currentByStat,
    expectedByStat,
  }
}

export function cappedWeightedValue(
  current: Readonly<Record<string, number>>,
  expected: Readonly<Record<string, number>>,
  weights: Readonly<Record<string, number>>,
  caps: Readonly<Record<string, number>>,
) {
  const keys = new Set([...Object.keys(current), ...Object.keys(expected), ...Object.keys(caps)])
  let value = 0
  for (const key of keys) {
    const cap = caps[key]
    const before = current[key] ?? 0
    const after = expected[key] ?? before
    const effective =
      cap === undefined ? after - before : Math.max(0, Math.min(after, cap) - Math.min(before, cap))
    value += (weights[key] ?? 0) * effective
  }
  return value
}

/** Rates one disc for one plan without applying the full-roster discard rules. */
export function rateDisc(disc: GameGear, plan: DiscPlan): DiscProjection | undefined {
  const normalized = normalize(disc)
  return normalized && rate(normalized, plan)
}

export type DiscRating = {
  best: DiscProjection
  selected?: DiscProjection
  maxRolls: number
  replacements: number
  verdict: "keep" | "protected" | "low" | "review"
}

function protectedDisc(disc: GameGear) {
  return disc.locked || disc.owner !== null || disc.ownerUnknown || disc.level > 0
}

function group({ disc, main }: Disc) {
  return [disc.set, disc.slot, main].join("/")
}

// A local grade is independent of the account-level dismantling decision.
export function scoreDiscs(
  gear: GameGear[],
  agent?: string,
  plans: readonly DiscPlan[] = discPlans,
): (DiscRating | undefined)[] {
  const spares = new Map<string, Disc[]>()
  const discs = gear.map(normalize)
  for (const piece of discs) {
    if (piece?.rank !== 4 || piece.disc.owner !== null || piece.disc.ownerUnknown) continue
    const id = group(piece)
    const items = spares.get(id) ?? []
    items.push(piece)
    spares.set(id, items)
  }
  return discs.map(piece => {
    if (!piece) return undefined
    let best: DiscProjection | undefined
    let selected: DiscProjection | undefined
    let winner: DiscPlan | undefined
    let maxRolls = 0
    for (const plan of plans) {
      const candidate = rate(piece, plan)
      maxRolls = Math.max(maxRolls, candidate.expected)
      if (plan.agent === agent) selected = candidate
      if (
        !best ||
        candidate.score > best.score ||
        (candidate.score === best.score && candidate.expected > best.expected)
      ) {
        best = candidate
        winner = plan
      }
    }
    if (!best || !winner) return undefined
    maxRolls = rounded(maxRolls, 100)
    let verdict: DiscRating["verdict"] = protectedDisc(piece.disc) ? "protected" : "keep"
    let replacements = 0
    if (verdict === "keep" && maxRolls < 3) {
      // A substitute must itself be above the cutoff so it stays in the bag.
      for (const other of spares.get(group(piece)) ?? []) {
        const alternative = rounded(rate(other, winner).expected, 100)
        if (alternative >= 3 && rounded(alternative - maxRolls, 100) >= 0.7) replacements++
      }
      verdict = replacements >= 2 ? "low" : "review"
    }
    return { best, selected, maxRolls, replacements, verdict }
  })
}
