// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { builds } from "@/domain/gameBuilds"
import type { Artifact, Substat } from "@/domain/good"
import { exactSubstats } from "@/domain/rolls"
import { type Preferences, SUBSTATS, type Weights } from "./profiles"

export const OFF_SET = 0.95
const STEPS: Record<string, number> = {
  hp: 29.875,
  hp_: 0.583,
  atk: 1.945,
  atk_: 0.583,
  def: 2.315,
  def_: 0.729,
  critRate_: 0.389,
  critDMG_: 0.777,
  eleMas: 2.331,
  enerRech_: 0.648,
}

export function points(raw: number) {
  return (raw * 6.6) / 850
}

/** Ysin scores each substat in integer tenths of a maximum roll. */
function rawScore(stats: Substat[], weights: Weights) {
  let score = 0
  for (const stat of stats) {
    const step = STEPS[stat.key]
    if (step) score += Math.round(stat.value / step) * (weights[stat.key] ?? 0)
  }
  return score
}
export function pieceScore(piece: Artifact, weights: Weights) {
  return points(rawScore(exactSubstats(piece), weights))
}

/** Ysin applies the third and fourth weight adjustment once to the full build. */
export function totalScore(pieces: readonly Artifact[], weights: Weights) {
  const totals = new Map<string, number>()
  for (const piece of pieces) {
    for (const { key, value } of exactSubstats(piece))
      totals.set(key, (totals.get(key) ?? 0) + value)
  }
  const sorted = Object.values(weights).sort((a, b) => b - a)
  const adjustment = 62.2 - ((6 * (sorted[2] ?? 0) + 4 * (sorted[3] ?? 0)) * 6.6) / 100
  return (
    points(
      rawScore(
        Array.from(totals, ([key, value]) => ({ key, value })),
        weights,
      ),
    ) + adjustment
  )
}

export function setFactor(piece: Artifact, profile: Preferences) {
  return profile.sets.length && !profile.sets.includes(piece.setKey) ? OFF_SET : 1
}

export function rankedScore(piece: Artifact, profile: Preferences) {
  return setFactor(piece, profile) * pieceScore(piece, profile.weights)
}

const frequency: Weights = { hp: 150, def: 150, atk: 150, critRate_: 75, critDMG_: 75 }
const tiers: Record<string, number[]> = builds.substatRolls["5"]

export function initialTier({ key, value }: Substat) {
  return (tiers[key] ?? []).findIndex(
    tier => Math.abs(tier - value) <= (key.endsWith("_") ? 0.06 : 0.6),
  )
}

/** A three-line drop can reveal its fourth line before +4. Without that detail,
 * integrate over the remaining legal lines using Ysin's drop weights. */
function fourth(piece: Artifact) {
  const known = piece.unactivatedSubstats[0]
  const keys = SUBSTATS.filter(
    key => key !== piece.mainStatKey && !piece.substats.some(s => s.key === key),
  )
  const options = keys.filter(key => !known || known.key === key)
  const total = options.reduce((sum, key) => sum + (frequency[key] ?? 100), 0)
  return options.map(key => {
    const tier = known && known.value > 0 ? initialTier(known) : -1
    return {
      key,
      prob: (frequency[key] ?? 100) / total,
      steps: tier < 0 ? [7, 8, 9, 10] : [7 + tier],
    }
  })
}

export type Forecast = { expected: number; best: number; chance: number; gain: number }

// The upper end of forecast needs only the strongest possible fourth line
// and the highest legal roll, even when its probability is very small.
export function ceiling(piece: Artifact, weights: Weights) {
  const missing = piece.substats.length === 3 && piece.level < 4
  if (piece.rarity !== 5 || (!missing && piece.substats.length !== 4)) return
  const rolls = 5 - Math.floor(piece.level / 4) - Number(missing)
  const current = rawScore(exactSubstats(piece), weights)
  const strongest = Math.max(...piece.substats.map(s => weights[s.key] ?? 0))
  if (!missing) return points(current + rolls * 10 * strongest)
  const options = fourth(piece)
  if (!options.length) return
  return points(
    current +
      Math.max(
        ...options.map(({ key, steps }) => {
          const weight = weights[key] ?? 0
          return weight * Math.max(...steps) + rolls * 10 * Math.max(weight, strongest)
        }),
      ),
  )
}

/** The same mean as forecast, without enumerating a distribution for every
 * character and piece in the bag. */
export function expectedScore(piece: Artifact, weights: Weights) {
  const current = rawScore(exactSubstats(piece), weights)
  if (piece.rarity !== 5 || piece.level >= 20) return points(current)
  const sum = piece.substats.reduce((total, stat) => total + (weights[stat.key] ?? 0), 0)
  const rolls = 5 - Math.floor(piece.level / 4)
  if (piece.substats.length === 4) return points(current + (rolls * 8.5 * sum) / 4)
  if (piece.substats.length !== 3 || piece.level >= 4) return points(current)
  let extra = 0
  for (const { key, prob, steps } of fourth(piece)) {
    const weight = weights[key] ?? 0
    const mean = steps.reduce((s, t) => s + t, 0) / steps.length
    extra += prob * (mean * weight + 8.5 * (sum + weight))
  }
  return points(current + extra)
}

function advance(dist: Map<number, number>, weights: number[], steps: number[]) {
  const next = new Map<number, number>()
  for (const [score, p] of dist) {
    for (const weight of weights) {
      for (const step of steps) {
        const after = score + weight * step
        next.set(after, (next.get(after) ?? 0) + p / (weights.length * steps.length))
      }
    }
  }
  return next
}

function summarize(dist: Map<number, number>, target: number, offset = 0): Forecast {
  let expected = 0
  let best = 0
  let chance = 0
  let gain = 0
  for (const [raw, probability] of dist) {
    const score = points(raw + offset)
    expected += score * probability
    best = Math.max(best, score)
    if (score > target + 1e-8) {
      chance += probability
      gain += probability * (score - target)
    }
  }
  return { expected, best, chance: Math.min(1, chance), gain }
}

// For four active lines all 16 branches share one distribution of later rolls.
// A three-line start first activates a new line, possibly already known.
export function nextRolls(piece: Artifact, weights: Weights, target: number) {
  const level = Math.floor(piece.level / 4) + 1
  const missing = piece.substats.length === 3 && level === 1
  if (piece.rarity !== 5 || level > 5 || (!missing && piece.substats.length !== 4)) return
  const current = rawScore(exactSubstats(piece), weights)
  const keys = piece.substats.map(s => s.key)
  const results: { keys: string; raw: number; result: Forecast }[] = []
  for (const option of missing ? fourth(piece) : [undefined]) {
    const pool = option ? [...keys, option.key] : keys
    const lines = pool.map(key => weights[key] ?? 0)
    let dist = new Map([[0, 1]])
    for (let i = level; i < 5; i++) dist = advance(dist, lines, [7, 8, 9, 10])
    for (const key of option ? [option.key] : keys) {
      for (const step of option?.steps ?? [7, 8, 9, 10]) {
        const raw = current + step * (weights[key] ?? 0)
        results.push({ keys: pool.join("/"), raw, result: summarize(dist, target, raw) })
      }
    }
  }
  const signature = JSON.stringify(weights)
  return {
    count: results.length,
    find(next: Artifact, active: Weights, base: number) {
      if (
        next.rarity !== 5 ||
        Math.floor(next.level / 4) !== level ||
        target !== base ||
        next.guid !== piece.guid ||
        next.setKey !== piece.setKey ||
        next.slotKey !== piece.slotKey ||
        next.mainStatKey !== piece.mainStatKey ||
        JSON.stringify(active) !== signature
      )
        return
      // Rounded display values can differ from the actual rolls. Only use a
      // hit with the exact weighted score and the same four active lines.
      const raw = rawScore(exactSubstats(next), active)
      const names = next.substats.map(s => s.key).join("/")
      return results.find(r => r.raw === raw && r.keys === names)?.result
    },
  }
}

export type NextRolls = ReturnType<typeof nextRolls>

export function forecast(piece: Artifact, weights: Weights, target: number): Forecast | undefined {
  if (piece.rarity !== 5 || piece.level < 0 || piece.level > 20) return
  const missing = piece.substats.length === 3 && piece.level < 4
  if (!missing && piece.substats.length !== 4) return
  const remain = 5 - Math.floor(piece.level / 4) - (missing ? 1 : 0)
  const current = rawScore(exactSubstats(piece), weights)
  const lines = piece.substats.map(s => weights[s.key] ?? 0)
  const options = missing ? fourth(piece) : [{ key: "", prob: 1, steps: [0] }]
  if (!options.length) return
  let expected = 0
  let best = 0
  let chance = 0
  let gain = 0
  for (const { key, prob, steps } of options) {
    const weight = weights[key] ?? 0
    const pool = missing ? [...lines, weight] : lines
    let dist = advance(new Map([[current, prob]]), [weight], steps)
    for (let i = 0; i < remain; i++) dist = advance(dist, pool, [7, 8, 9, 10])
    const result = summarize(dist, target)
    expected += result.expected
    best = Math.max(best, result.best)
    chance += result.chance
    gain += result.gain
  }
  return { expected, best, chance: Math.min(1, chance), gain }
}
